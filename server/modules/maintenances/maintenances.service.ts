import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  consumerAuthorizations,
  maintenances,
  notifications,
  productCategories,
  productHistoryEvents,
  products,
  serviceCenters,
  serviceRequests,
  users,
} from '../../../src/db/schema.ts';
import type {
  CreateMaintenanceInput,
  MaintenanceListQuery,
  UpdateMaintenanceInput,
} from '../../../shared/schemas/maintenances.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import { canAccessProduct } from '../products/products.rules.ts';
import {
  canManageMaintenance,
  classifyMaintenanceDueState,
  computeDefaultNextDueDate,
} from './maintenances.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

export async function listMaintenancesForPrincipal(
  principal: AuthenticatedPrincipal,
  query: MaintenanceListQuery
) {
  const emptySummary = {
    totalAll: 0,
    completedCount: 0,
    scheduledCount: 0,
    upcomingDueCount: 0,
    overdueCount: 0,
    totalCostCop: 0,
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
      new Set(authorizedConsumers.map((r) => r.consumerId))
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

    conditions.push(eq(products.sellerCompanyId, principal.companyId));
    conditions.push(inArray(products.ownerId, allowedIds));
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
    const assignedProductIds = Array.from(
      new Set(assigned.map((r) => r.productId))
    );

    const ownCenters = await db
      .select({ id: serviceCenters.id })
      .from(serviceCenters)
      .where(eq(serviceCenters.companyId, principal.companyId));
    const centerIds = ownCenters.map((c) => c.id);

    if (assignedProductIds.length === 0 && centerIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: emptySummary,
      };
    }

    const scFilters = [];
    if (assignedProductIds.length > 0) {
      scFilters.push(inArray(maintenances.productId, assignedProductIds));
    }
    if (centerIds.length > 0) {
      scFilters.push(inArray(maintenances.serviceCenterId, centerIds));
    }
    conditions.push(scFilters.length > 1 ? or(...scFilters)! : scFilters[0]);
  }

  if (query.productId) {
    conditions.push(eq(maintenances.productId, query.productId));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rawRows = await db
    .select({
      id: maintenances.id,
      productId: maintenances.productId,
      recordedById: maintenances.recordedById,
      serviceCenterId: maintenances.serviceCenterId,
      maintenanceType: maintenances.maintenanceType,
      title: maintenances.title,
      description: maintenances.description,
      performedByName: maintenances.performedByName,
      serviceDate: maintenances.serviceDate,
      nextDueDate: maintenances.nextDueDate,
      costCop: maintenances.costCop,
      status: maintenances.status,
      createdAt: maintenances.createdAt,
      productName: products.name,
      productBrand: products.brand,
      productModel: products.model,
      productOwnerId: products.ownerId,
      categoryName: productCategories.name,
      serviceCenterName: serviceCenters.name,
      serviceCenterCompanyId: serviceCenters.companyId,
      recordedByName: users.fullName,
    })
    .from(maintenances)
    .innerJoin(products, eq(maintenances.productId, products.id))
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .innerJoin(users, eq(maintenances.recordedById, users.id))
    .leftJoin(serviceCenters, eq(maintenances.serviceCenterId, serviceCenters.id))
    .where(whereClause)
    .orderBy(desc(maintenances.serviceDate), desc(maintenances.createdAt));

  const now = new Date();
  const enriched = rawRows.map((row) => {
    const dueInfo = classifyMaintenanceDueState({
      status: row.status,
      nextDueDate: row.nextDueDate,
      referenceDate: now,
    });

    const canManage =
      principal.roleCode === 'ADMIN' ||
      (principal.roleCode === 'CONSUMIDOR' &&
        row.productOwnerId === principal.userId) ||
      (principal.roleCode === 'CENTRO_SERVICIO' &&
        (row.recordedById === principal.userId ||
          (principal.companyId !== null &&
            row.serviceCenterCompanyId === principal.companyId)));

    return {
      ...row,
      dueState: dueInfo.dueState,
      daysUntilNextDue: dueInfo.daysUntilNextDue,
      canManage,
    };
  });

  const summary = {
    totalAll: enriched.length,
    completedCount: enriched.filter((m) => m.status === 'COMPLETADO').length,
    scheduledCount: enriched.filter((m) => m.status === 'PROGRAMADO').length,
    upcomingDueCount: enriched.filter((m) => m.dueState === 'PROXIMO').length,
    overdueCount: enriched.filter((m) => m.dueState === 'VENCIDO').length,
    totalCostCop: enriched
      .filter((m) => m.status === 'COMPLETADO')
      .reduce((acc, m) => acc + m.costCop, 0),
  };

  let filtered = enriched;

  if (query.status) {
    filtered = filtered.filter((m) => m.status === query.status);
  }
  if (query.maintenanceType) {
    filtered = filtered.filter(
      (m) => m.maintenanceType === query.maintenanceType
    );
  }
  if (query.dueFilter) {
    filtered = filtered.filter((m) => m.dueState === query.dueFilter);
  }
  if (query.search && query.search.trim().length > 0) {
    const term = query.search.trim().toLowerCase();
    filtered = filtered.filter(
      (m) =>
        m.title.toLowerCase().includes(term) ||
        m.productName.toLowerCase().includes(term) ||
        m.productBrand.toLowerCase().includes(term) ||
        m.performedByName.toLowerCase().includes(term)
    );
  }

  const total = filtered.length;
  const offset = (query.page - 1) * query.pageSize;
  const items = filtered.slice(offset, offset + query.pageSize);

  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    summary,
  };
}

export async function createMaintenanceForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  input: CreateMaintenanceInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;

  const [productRow] = await db
    .select({
      product: products,
      category: productCategories,
    })
    .from(products)
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .where(eq(products.id, input.productId))
    .limit(1);

  if (!productRow) {
    throw new AppError(
      404,
      'PRODUCT_NOT_FOUND',
      'El producto seleccionado no existe.'
    );
  }

  let hasAssignedServiceRequest = false;
  if (principal.roleCode === 'CENTRO_SERVICIO' && principal.companyId) {
    const srRows = await db
      .select({ id: serviceRequests.id })
      .from(serviceRequests)
      .where(
        and(
          eq(serviceRequests.productId, productRow.product.id),
          eq(serviceRequests.assignedCompanyId, principal.companyId)
        )
      )
      .limit(1);
    hasAssignedServiceRequest = srRows.length > 0;
  }

  const allowed = canAccessProduct({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: productRow.product.ownerId,
    productSellerCompanyId: productRow.product.sellerCompanyId,
    hasActiveCommerceAuthorization: false,
    hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'MAINTENANCE_CREATE_FORBIDDEN',
      'No tienes autorización para registrar mantenimientos sobre este producto.'
    );
  }

  let serviceCenterId: number | null = null;
  if (input.serviceCenterId) {
    const [center] = await db
      .select({ id: serviceCenters.id })
      .from(serviceCenters)
      .where(
        and(
          eq(serviceCenters.id, input.serviceCenterId),
          eq(serviceCenters.isActive, true)
        )
      )
      .limit(1);
    if (!center) {
      throw new AppError(
        404,
        'SERVICE_CENTER_NOT_FOUND',
        'El centro de servicio seleccionado no existe.'
      );
    }
    serviceCenterId = center.id;
  }

  const serviceDate = new Date(`${input.serviceDate}T00:00:00.000Z`);
  let nextDueDate: Date | null = null;
  if (input.nextDueDate && input.nextDueDate.trim().length > 0) {
    nextDueDate = new Date(`${input.nextDueDate.trim()}T00:00:00.000Z`);
  } else if (
    input.status === 'COMPLETADO' &&
    productRow.category.maintenanceIntervalDays
  ) {
    nextDueDate = computeDefaultNextDueDate({
      serviceDate,
      intervalDays: productRow.category.maintenanceIntervalDays,
    });
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(maintenances)
      .values({
        productId: productRow.product.id,
        recordedById: principal.userId,
        serviceCenterId,
        maintenanceType: input.maintenanceType,
        title: input.title.trim(),
        description: input.description.trim(),
        performedByName: input.performedByName.trim(),
        serviceDate,
        nextDueDate,
        costCop: input.costCop,
        status: input.status,
      })
      .returning();

    if (created.status !== 'CANCELADO') {
      await tx.insert(productHistoryEvents).values({
        productId: productRow.product.id,
        actorUserId: principal.userId,
        eventType: 'MANTENIMIENTO',
        title:
          created.status === 'COMPLETADO'
            ? `Mantenimiento ${created.maintenanceType}: ${created.title}`
            : `Mantenimiento programado: ${created.title}`,
        summary: `Responsable: ${created.performedByName}${
          created.nextDueDate
            ? ` · Próximo: ${created.nextDueDate.toISOString().slice(0, 10)}`
            : ''
        }.`,
        referenceType: 'maintenances',
        referenceId: created.id,
        occurredAt: serviceDate,
      });
    }

    if (nextDueDate && created.status !== 'CANCELADO') {
      await tx.insert(notifications).values({
        userId: productRow.product.ownerId,
        productId: productRow.product.id,
        channel: 'IN_APP',
        type: 'MANTENIMIENTO_PROXIMO',
        title: `Recordatorio de mantenimiento: ${productRow.product.name}`,
        message: `Se programó el próximo mantenimiento (${created.title}) para el ${nextDueDate.toISOString().slice(0, 10)}.`,
        scheduledFor: nextDueDate,
        sentAt: new Date(),
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'MAINTENANCE_CREATED',
      entityType: 'maintenances',
      entityId: String(created.id),
      metadata: {
        productId: productRow.product.id,
        maintenanceType: created.maintenanceType,
        status: created.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const dueInfo = classifyMaintenanceDueState({
      status: created.status,
      nextDueDate: created.nextDueDate,
    });

    return {
      ...created,
      dueState: dueInfo.dueState,
      daysUntilNextDue: dueInfo.daysUntilNextDue,
    };
  });
}

export async function updateMaintenanceForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  maintenanceId: number;
  input: UpdateMaintenanceInput;
  meta: AuditMeta;
}) {
  const { principal, maintenanceId, input, meta } = params;

  const [existing] = await db
    .select({
      maintenance: maintenances,
      product: products,
      serviceCenter: serviceCenters,
    })
    .from(maintenances)
    .innerJoin(products, eq(maintenances.productId, products.id))
    .leftJoin(serviceCenters, eq(maintenances.serviceCenterId, serviceCenters.id))
    .where(eq(maintenances.id, maintenanceId))
    .limit(1);

  if (!existing) {
    throw new AppError(
      404,
      'MAINTENANCE_NOT_FOUND',
      'El registro de mantenimiento no existe.'
    );
  }

  let hasAssignedServiceRequest = false;
  if (principal.roleCode === 'CENTRO_SERVICIO' && principal.companyId) {
    const srRows = await db
      .select({ id: serviceRequests.id })
      .from(serviceRequests)
      .where(
        and(
          eq(serviceRequests.productId, existing.product.id),
          eq(serviceRequests.assignedCompanyId, principal.companyId)
        )
      )
      .limit(1);
    hasAssignedServiceRequest = srRows.length > 0;
  }

  const allowed = canManageMaintenance({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: existing.product.ownerId,
    recordedById: existing.maintenance.recordedById,
    serviceCenterCompanyId: existing.serviceCenter?.companyId ?? null,
    hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'MAINTENANCE_UPDATE_FORBIDDEN',
      'No tienes autorización para modificar este mantenimiento.'
    );
  }

  const nextServiceDate = input.serviceDate
    ? new Date(`${input.serviceDate}T00:00:00.000Z`)
    : existing.maintenance.serviceDate;

  const nextDueDate =
    input.nextDueDate !== undefined
      ? input.nextDueDate.trim().length > 0
        ? new Date(`${input.nextDueDate.trim()}T00:00:00.000Z`)
        : null
      : existing.maintenance.nextDueDate;

  const nextStatus = input.status ?? existing.maintenance.status;

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(maintenances)
      .set({
        title: input.title?.trim() ?? existing.maintenance.title,
        description:
          input.description?.trim() ?? existing.maintenance.description,
        performedByName:
          input.performedByName?.trim() ?? existing.maintenance.performedByName,
        serviceDate: nextServiceDate,
        nextDueDate,
        costCop: input.costCop ?? existing.maintenance.costCop,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(maintenances.id, maintenanceId))
      .returning();

    if (
      existing.maintenance.status !== 'COMPLETADO' &&
      updated.status === 'COMPLETADO'
    ) {
      await tx.insert(productHistoryEvents).values({
        productId: existing.product.id,
        actorUserId: principal.userId,
        eventType: 'MANTENIMIENTO',
        title: `Mantenimiento completado: ${updated.title}`,
        summary: `Ejecutado por ${updated.performedByName}.`,
        referenceType: 'maintenances',
        referenceId: updated.id,
        occurredAt: updated.serviceDate,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'MAINTENANCE_UPDATED',
      entityType: 'maintenances',
      entityId: String(maintenanceId),
      metadata: {
        previousStatus: existing.maintenance.status,
        nextStatus: updated.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const dueInfo = classifyMaintenanceDueState({
      status: updated.status,
      nextDueDate: updated.nextDueDate,
    });

    return {
      ...updated,
      dueState: dueInfo.dueState,
      daysUntilNextDue: dueInfo.daysUntilNextDue,
    };
  });
}

export async function deleteMaintenanceForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  maintenanceId: number;
  meta: AuditMeta;
}) {
  const { principal, maintenanceId, meta } = params;

  const [existing] = await db
    .select({
      maintenance: maintenances,
      product: products,
    })
    .from(maintenances)
    .innerJoin(products, eq(maintenances.productId, products.id))
    .where(eq(maintenances.id, maintenanceId))
    .limit(1);

  if (!existing) {
    throw new AppError(
      404,
      'MAINTENANCE_NOT_FOUND',
      'El registro de mantenimiento no existe.'
    );
  }

  if (
    principal.roleCode !== 'ADMIN' &&
    existing.product.ownerId !== principal.userId
  ) {
    throw new AppError(
      403,
      'MAINTENANCE_DELETE_FORBIDDEN',
      'Solo el propietario del producto puede eliminar este mantenimiento.'
    );
  }

  return db.transaction(async (tx) => {
    await tx.delete(maintenances).where(eq(maintenances.id, maintenanceId));

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'MAINTENANCE_DELETED',
      entityType: 'maintenances',
      entityId: String(maintenanceId),
      metadata: {
        productId: existing.product.id,
        title: existing.maintenance.title,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true, id: maintenanceId };
  });
}
