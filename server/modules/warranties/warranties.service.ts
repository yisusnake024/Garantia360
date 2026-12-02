import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  companies,
  consumerAuthorizations,
  notifications,
  productCategories,
  productHistoryEvents,
  products,
  serviceRequests,
  warranties,
} from '../../../src/db/schema.ts';
import type {
  CreateWarrantyInput,
  ExtendWarrantyRepairInput,
  UpdateWarrantyInput,
  WarrantyListQuery,
} from '../../../shared/schemas/warranties.ts';
import type { WarrantyStatus } from '../../../shared/types/domain.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import { addMonthsToDate, canAccessProduct } from '../products/products.rules.ts';
import {
  applyRepairExtensionDays,
  calculateRemainingDays,
  canAccessWarranty,
  canManageWarranty,
  computeWarrantyLifecycleStatus,
} from './warranties.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

async function getAccessContextForWarranty(
  principal: AuthenticatedPrincipal,
  productOwnerId: number,
  productId: number
) {
  let hasActiveCommerceAuthorization = false;
  if (principal.roleCode === 'COMERCIO' && principal.companyId) {
    const authRows = await db
      .select({ id: consumerAuthorizations.id })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.consumerId, productOwnerId),
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      )
      .limit(1);
    hasActiveCommerceAuthorization = authRows.length > 0;
  }

  let hasAssignedServiceRequest = false;
  if (principal.roleCode === 'CENTRO_SERVICIO' && principal.companyId) {
    const srRows = await db
      .select({ id: serviceRequests.id })
      .from(serviceRequests)
      .where(
        and(
          eq(serviceRequests.productId, productId),
          eq(serviceRequests.assignedCompanyId, principal.companyId)
        )
      )
      .limit(1);
    hasAssignedServiceRequest = srRows.length > 0;
  }

  return { hasActiveCommerceAuthorization, hasAssignedServiceRequest };
}

export async function listWarrantiesForPrincipal(
  principal: AuthenticatedPrincipal,
  query: WarrantyListQuery
) {
  const emptySummary = {
    totalAll: 0,
    vigenteCount: 0,
    porVencerCount: 0,
    suspendidaCount: 0,
    vencidaCount: 0,
    anuladaCount: 0,
  };

  const conditions = [];

  if (principal.roleCode === 'CONSUMIDOR') {
    conditions.push(eq(products.ownerId, principal.userId));
  } else if (principal.roleCode === 'COMERCIO') {
    if (!principal.companyId) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: emptySummary,
      };
    }

    const authorizedConsumers = await db
      .select({ consumerId: consumerAuthorizations.consumerId })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      );

    const allowedIds = Array.from(
      new Set(authorizedConsumers.map((row) => row.consumerId))
    );
    if (allowedIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: emptySummary,
      };
    }

    conditions.push(inArray(products.ownerId, allowedIds));
    conditions.push(
      or(
        eq(products.sellerCompanyId, principal.companyId),
        eq(warranties.issuerCompanyId, principal.companyId)
      )!
    );
  } else if (principal.roleCode === 'CENTRO_SERVICIO') {
    if (!principal.companyId) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: emptySummary,
      };
    }
    const assigned = await db
      .select({ productId: serviceRequests.productId })
      .from(serviceRequests)
      .where(eq(serviceRequests.assignedCompanyId, principal.companyId));
    const productIds = Array.from(new Set(assigned.map((r) => r.productId)));
    if (productIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: emptySummary,
      };
    }
    conditions.push(inArray(warranties.productId, productIds));
  }

  if (query.productId) {
    conditions.push(eq(warranties.productId, query.productId));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rawRows = await db
    .select({
      id: warranties.id,
      productId: warranties.productId,
      issuerCompanyId: warranties.issuerCompanyId,
      warrantyType: warranties.warrantyType,
      providerName: warranties.providerName,
      certificateNumber: warranties.certificateNumber,
      startDate: warranties.startDate,
      originalEndDate: warranties.originalEndDate,
      extendedDaysByRepair: warranties.extendedDaysByRepair,
      effectiveEndDate: warranties.effectiveEndDate,
      storedStatus: warranties.status,
      coverageTerms: warranties.coverageTerms,
      exclusions: warranties.exclusions,
      createdAt: warranties.createdAt,
      productName: products.name,
      productBrand: products.brand,
      productModel: products.model,
      productSerial: products.serialNumber,
      productOwnerId: products.ownerId,
      categoryName: productCategories.name,
      issuerTradeName: companies.tradeName,
    })
    .from(warranties)
    .innerJoin(products, eq(warranties.productId, products.id))
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .leftJoin(companies, eq(warranties.issuerCompanyId, companies.id))
    .where(whereClause)
    .orderBy(desc(warranties.effectiveEndDate));

  const now = new Date();
  const staleUpdates: Array<{ id: number; status: WarrantyStatus }> = [];

  const enriched = rawRows.map((row) => {
    const computedStatus = computeWarrantyLifecycleStatus({
      storedStatus: row.storedStatus,
      effectiveEndDate: row.effectiveEndDate,
      referenceDate: now,
    });
    const remainingDays = calculateRemainingDays(row.effectiveEndDate, now);

    if (computedStatus !== row.storedStatus) {
      staleUpdates.push({ id: row.id, status: computedStatus });
    }

    return {
      ...row,
      status: computedStatus,
      remainingDays,
    };
  });

  if (staleUpdates.length > 0) {
    await Promise.all(
      staleUpdates.map((item) =>
        db
          .update(warranties)
          .set({ status: item.status, updatedAt: now })
          .where(eq(warranties.id, item.id))
      )
    );
  }

  const summary = {
    totalAll: enriched.length,
    vigenteCount: enriched.filter((w) => w.status === 'VIGENTE').length,
    porVencerCount: enriched.filter((w) => w.status === 'POR_VENCER').length,
    suspendidaCount: enriched.filter(
      (w) => w.status === 'SUSPENDIDA_EN_REPARACION'
    ).length,
    vencidaCount: enriched.filter((w) => w.status === 'VENCIDA').length,
    anuladaCount: enriched.filter((w) => w.status === 'ANULADA').length,
  };

  let filtered = enriched;

  if (query.status) {
    filtered = filtered.filter((w) => w.status === query.status);
  }
  if (query.warrantyType) {
    filtered = filtered.filter((w) => w.warrantyType === query.warrantyType);
  }
  if (query.expiringWithinDays) {
    filtered = filtered.filter(
      (w) =>
        w.status !== 'ANULADA' &&
        w.remainingDays >= 0 &&
        w.remainingDays <= query.expiringWithinDays!
    );
  }
  if (query.search && query.search.trim().length > 0) {
    const term = query.search.trim().toLowerCase();
    filtered = filtered.filter(
      (w) =>
        w.productName.toLowerCase().includes(term) ||
        w.productBrand.toLowerCase().includes(term) ||
        w.productModel.toLowerCase().includes(term) ||
        w.providerName.toLowerCase().includes(term) ||
        (w.certificateNumber &&
          w.certificateNumber.toLowerCase().includes(term)) ||
        (w.productSerial && w.productSerial.toLowerCase().includes(term))
    );
  }

  const total = filtered.length;
  const offset = (query.page - 1) * query.pageSize;
  const pagedItems = filtered.slice(offset, offset + query.pageSize);

  return {
    items: pagedItems,
    total,
    page: query.page,
    pageSize: query.pageSize,
    summary,
  };
}

export async function getWarrantyDetailForPrincipal(
  principal: AuthenticatedPrincipal,
  warrantyId: number
) {
  const [row] = await db
    .select({
      warranty: warranties,
      product: products,
      issuerCompany: companies,
    })
    .from(warranties)
    .innerJoin(products, eq(warranties.productId, products.id))
    .leftJoin(companies, eq(warranties.issuerCompanyId, companies.id))
    .where(eq(warranties.id, warrantyId))
    .limit(1);

  if (!row) {
    throw new AppError(404, 'WARRANTY_NOT_FOUND', 'La garantía solicitada no existe.');
  }

  const ctx = await getAccessContextForWarranty(
    principal,
    row.product.ownerId,
    row.product.id
  );

  const allowed = canAccessWarranty({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: row.product.ownerId,
    productSellerCompanyId: row.product.sellerCompanyId,
    warrantyIssuerCompanyId: row.warranty.issuerCompanyId,
    hasActiveCommerceAuthorization: ctx.hasActiveCommerceAuthorization,
    hasAssignedServiceRequest: ctx.hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'WARRANTY_FORBIDDEN',
      'No tienes autorización para consultar esta garantía.'
    );
  }

  const computedStatus = computeWarrantyLifecycleStatus({
    storedStatus: row.warranty.status,
    effectiveEndDate: row.warranty.effectiveEndDate,
  });

  return {
    warranty: {
      ...row.warranty,
      status: computedStatus,
      remainingDays: calculateRemainingDays(row.warranty.effectiveEndDate),
    },
    product: {
      id: row.product.id,
      name: row.product.name,
      brand: row.product.brand,
      model: row.product.model,
      serialNumber: row.product.serialNumber,
      purchaseDate: row.product.purchaseDate,
    },
    issuerCompany: row.issuerCompany
      ? {
          id: row.issuerCompany.id,
          tradeName: row.issuerCompany.tradeName,
          nit: row.issuerCompany.nit,
        }
      : null,
  };
}

export async function createWarrantyForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  input: CreateWarrantyInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto seleccionado no existe.');
  }

  const ctx = await getAccessContextForWarranty(
    principal,
    product.ownerId,
    product.id
  );

  const allowedProductAccess = canAccessProduct({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: product.ownerId,
    productSellerCompanyId: product.sellerCompanyId,
    hasActiveCommerceAuthorization: ctx.hasActiveCommerceAuthorization,
    hasAssignedServiceRequest: false,
  });

  if (!allowedProductAccess) {
    throw new AppError(
      403,
      'WARRANTY_CREATE_FORBIDDEN',
      'No tienes autorización para registrar garantías sobre este producto.'
    );
  }

  const startDate = new Date(`${input.startDate}T00:00:00.000Z`);
  const originalEndDate = addMonthsToDate(startDate, input.durationMonths);
  const initialStatus = computeWarrantyLifecycleStatus({
    storedStatus: 'VIGENTE',
    effectiveEndDate: originalEndDate,
  });

  const issuerCompanyId =
    principal.roleCode === 'COMERCIO'
      ? principal.companyId
      : product.sellerCompanyId;

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(warranties)
      .values({
        productId: product.id,
        issuerCompanyId,
        warrantyType: input.warrantyType,
        providerName: input.providerName.trim(),
        certificateNumber: input.certificateNumber?.trim() || null,
        startDate,
        originalEndDate,
        extendedDaysByRepair: 0,
        effectiveEndDate: originalEndDate,
        status: initialStatus,
        coverageTerms: input.coverageTerms.trim(),
        exclusions: input.exclusions?.trim() || null,
      })
      .returning();

    await tx.insert(productHistoryEvents).values({
      productId: product.id,
      actorUserId: principal.userId,
      eventType: 'GARANTIA_ACTIVADA',
      title: `Garantía ${created.warrantyType} registrada`,
      summary: `${created.providerName} · vigencia de ${input.durationMonths} meses hasta ${originalEndDate.toISOString().slice(0, 10)}.`,
      referenceType: 'warranties',
      referenceId: created.id,
      occurredAt: startDate,
    });

    if (principal.roleCode === 'COMERCIO' && product.ownerId !== principal.userId) {
      await tx.insert(notifications).values({
        userId: product.ownerId,
        productId: product.id,
        channel: 'IN_APP',
        type: 'SISTEMA',
        title: `Nueva garantía ${created.warrantyType} registrada`,
        message: `${created.providerName} registró una garantía de ${input.durationMonths} meses para tu producto ${product.name}.`,
        sentAt: new Date(),
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'WARRANTY_CREATED',
      entityType: 'warranties',
      entityId: String(created.id),
      metadata: {
        productId: product.id,
        warrantyType: created.warrantyType,
        durationMonths: input.durationMonths,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...created,
      status: initialStatus,
      remainingDays: calculateRemainingDays(created.effectiveEndDate),
    };
  });
}

export async function updateWarrantyForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  warrantyId: number;
  input: UpdateWarrantyInput;
  meta: AuditMeta;
}) {
  const { principal, warrantyId, input, meta } = params;

  const [existing] = await db
    .select({
      warranty: warranties,
      product: products,
    })
    .from(warranties)
    .innerJoin(products, eq(warranties.productId, products.id))
    .where(eq(warranties.id, warrantyId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'WARRANTY_NOT_FOUND', 'La garantía no existe.');
  }

  const ctx = await getAccessContextForWarranty(
    principal,
    existing.product.ownerId,
    existing.product.id
  );

  const allowed = canManageWarranty({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: existing.product.ownerId,
    productSellerCompanyId: existing.product.sellerCompanyId,
    warrantyIssuerCompanyId: existing.warranty.issuerCompanyId,
    hasActiveCommerceAuthorization: ctx.hasActiveCommerceAuthorization,
    hasAssignedServiceRequest: ctx.hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'WARRANTY_UPDATE_FORBIDDEN',
      'No tienes permisos para modificar esta garantía.'
    );
  }

  if (principal.roleCode === 'CENTRO_SERVICIO' && input.status === 'ANULADA') {
    throw new AppError(
      403,
      'WARRANTY_ANNUL_FORBIDDEN',
      'Un centro de servicio técnico no puede anular la garantía de un consumidor.'
    );
  }

  const requestedStatus = input.status ?? existing.warranty.status;
  const nextStatus = computeWarrantyLifecycleStatus({
    storedStatus: requestedStatus,
    effectiveEndDate: existing.warranty.effectiveEndDate,
  });

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(warranties)
      .set({
        providerName: input.providerName?.trim() ?? existing.warranty.providerName,
        certificateNumber:
          input.certificateNumber !== undefined
            ? input.certificateNumber.trim() || null
            : existing.warranty.certificateNumber,
        coverageTerms:
          input.coverageTerms?.trim() ?? existing.warranty.coverageTerms,
        exclusions:
          input.exclusions !== undefined
            ? input.exclusions.trim() || null
            : existing.warranty.exclusions,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(warranties.id, warrantyId))
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'WARRANTY_UPDATED',
      entityType: 'warranties',
      entityId: String(warrantyId),
      metadata: {
        previousStatus: existing.warranty.status,
        nextStatus,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...updated,
      status: nextStatus,
      remainingDays: calculateRemainingDays(updated.effectiveEndDate),
    };
  });
}

export async function extendWarrantyByRepair(params: {
  principal: AuthenticatedPrincipal;
  warrantyId: number;
  input: ExtendWarrantyRepairInput;
  meta: AuditMeta;
}) {
  const { principal, warrantyId, input, meta } = params;

  const [existing] = await db
    .select({
      warranty: warranties,
      product: products,
    })
    .from(warranties)
    .innerJoin(products, eq(warranties.productId, products.id))
    .where(eq(warranties.id, warrantyId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'WARRANTY_NOT_FOUND', 'La garantía no existe.');
  }

  const ctx = await getAccessContextForWarranty(
    principal,
    existing.product.ownerId,
    existing.product.id
  );

  const allowed = canManageWarranty({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: existing.product.ownerId,
    productSellerCompanyId: existing.product.sellerCompanyId,
    warrantyIssuerCompanyId: existing.warranty.issuerCompanyId,
    hasActiveCommerceAuthorization: ctx.hasActiveCommerceAuthorization,
    hasAssignedServiceRequest: ctx.hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'WARRANTY_EXTEND_FORBIDDEN',
      'No tienes autorización para extender esta garantía.'
    );
  }

  if (existing.warranty.status === 'ANULADA') {
    throw new AppError(
      409,
      'WARRANTY_ANNULLED',
      'No se puede extender por reparación una garantía anulada.'
    );
  }

  const { newExtendedDays, newEffectiveEndDate } = applyRepairExtensionDays({
    originalEndDate: existing.warranty.originalEndDate,
    currentExtendedDays: existing.warranty.extendedDaysByRepair,
    extraDays: input.extraDays,
  });

  const nextStatus = input.resumeWarranty
    ? computeWarrantyLifecycleStatus({
        storedStatus: 'VIGENTE',
        effectiveEndDate: newEffectiveEndDate,
      })
    : 'SUSPENDIDA_EN_REPARACION';

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(warranties)
      .set({
        extendedDaysByRepair: newExtendedDays,
        effectiveEndDate: newEffectiveEndDate,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(warranties.id, warrantyId))
      .returning();

    await tx.insert(productHistoryEvents).values({
      productId: existing.product.id,
      actorUserId: principal.userId,
      eventType: 'GARANTIA_EXTENDIDA',
      title: `Garantía extendida +${input.extraDays} días (Ley 1480 Art. 9)`,
      summary: `${input.reason}. Nueva fecha de vencimiento: ${newEffectiveEndDate.toISOString().slice(0, 10)}.`,
      referenceType: 'warranties',
      referenceId: warrantyId,
    });

    await tx.insert(notifications).values({
      userId: existing.product.ownerId,
      productId: existing.product.id,
      channel: 'IN_APP',
      type: 'SISTEMA',
      title: `Garantía extendida por reparación (+${input.extraDays} días)`,
      message: `La garantía de ${existing.product.name} se amplió hasta el ${newEffectiveEndDate.toISOString().slice(0, 10)} por tiempo en reparación (${input.reason}).`,
      sentAt: new Date(),
    });

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'WARRANTY_EXTENDED_BY_REPAIR',
      entityType: 'warranties',
      entityId: String(warrantyId),
      metadata: {
        extraDays: input.extraDays,
        totalExtendedDays: newExtendedDays,
        newEffectiveEndDate: newEffectiveEndDate.toISOString(),
        reason: input.reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...updated,
      status: nextStatus,
      remainingDays: calculateRemainingDays(updated.effectiveEndDate),
    };
  });
}
