import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  companies,
  consumerAuthorizations,
  notifications,
  productCategories,
  productDocuments,
  productHistoryEvents,
  products,
  repairs,
  serviceCenters,
  serviceRequestHistory,
  serviceRequests,
  stores,
  users,
  warranties,
} from '../../../src/db/schema.ts';
import type {
  AssignServiceCenterInput,
  CreateOrUpdateRepairInput,
  CreateServiceRequestInput,
  ServiceRequestListQuery,
  TransitionServiceRequestInput,
} from '../../../shared/schemas/service-requests.ts';
import type {
  ProductDocumentType,
  ServiceRequestStatus,
} from '../../../shared/types/domain.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import { canAccessDocument } from '../documents/documents.rules.ts';
import {
  applyRepairExtensionDays,
  computeWarrantyLifecycleStatus,
} from '../warranties/warranties.rules.ts';
import {
  ALLOWED_STATUS_TRANSITIONS,
  calculateRepairDays,
  calculateRepairTotals,
  canTransitionServiceRequest,
  generateRepairCode,
  generateTicketCode,
} from './service-requests.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

const OPEN_STATUSES: ServiceRequestStatus[] = [
  'RADICADA',
  'EN_REVISION',
  'DIAGNOSTICADA',
  'EN_REPARACION',
  'LISTA_PARA_ENTREGA',
];

async function verifyServiceRequestAccess(
  principal: AuthenticatedPrincipal,
  sr: typeof serviceRequests.$inferSelect,
  product: typeof products.$inferSelect
) {
  if (principal.roleCode === 'ADMIN') {
    return {
      isRequester: sr.requesterId === principal.userId,
      isAssignedWorkshop: true,
      isSellerCommerce: true,
      hasActiveCommerceAuth: true,
      hasPrivateDocsAuth: true,
    };
  }

  if (principal.roleCode === 'CONSUMIDOR') {
    const isOwner =
      product.ownerId === principal.userId || sr.requesterId === principal.userId;
    if (!isOwner) {
      throw new AppError(
        403,
        'SERVICE_REQUEST_FORBIDDEN',
        'No tienes autorización para consultar esta solicitud.'
      );
    }
    return {
      isRequester: true,
      isAssignedWorkshop: false,
      isSellerCommerce: false,
      hasActiveCommerceAuth: false,
      hasPrivateDocsAuth: true,
    };
  }

  if (principal.roleCode === 'CENTRO_SERVICIO') {
    const isAssigned =
      principal.companyId !== null &&
      sr.assignedCompanyId === principal.companyId;
    if (!isAssigned) {
      throw new AppError(
        403,
        'SERVICE_REQUEST_FORBIDDEN',
        'Esta solicitud no está asignada a tu centro de servicio.'
      );
    }
    return {
      isRequester: false,
      isAssignedWorkshop: true,
      isSellerCommerce: false,
      hasActiveCommerceAuth: false,
      hasPrivateDocsAuth: false,
    };
  }

  if (principal.roleCode === 'COMERCIO') {
    if (!principal.companyId || product.sellerCompanyId !== principal.companyId) {
      throw new AppError(
        403,
        'SERVICE_REQUEST_FORBIDDEN',
        'Esta solicitud no corresponde a un producto vendido por tu comercio.'
      );
    }
    const auths = await db
      .select({ scope: consumerAuthorizations.scope })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.consumerId, product.ownerId),
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      );

    if (auths.length === 0) {
      throw new AppError(
        403,
        'SERVICE_REQUEST_FORBIDDEN',
        'El consumidor no mantiene una autorización activa para tu comercio.'
      );
    }

    return {
      isRequester: false,
      isAssignedWorkshop: false,
      isSellerCommerce: true,
      hasActiveCommerceAuth: true,
      hasPrivateDocsAuth: auths.some((a) => a.scope === 'DOCUMENTOS_PRIVADOS'),
    };
  }

  throw new AppError(403, 'SERVICE_REQUEST_FORBIDDEN', 'Acceso denegado.');
}

export async function listServiceRequestsForPrincipal(
  principal: AuthenticatedPrincipal,
  query: ServiceRequestListQuery
) {
  const emptySummary = {
    totalAll: 0,
    openCount: 0,
    inRepairCount: 0,
    readyCount: 0,
    closedCount: 0,
  };

  const conditions = [];

  if (principal.roleCode === 'CONSUMIDOR') {
    conditions.push(eq(products.ownerId, principal.userId));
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
    conditions.push(eq(serviceRequests.assignedCompanyId, principal.companyId));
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

    const authConsumers = await db
      .select({ consumerId: consumerAuthorizations.consumerId })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      );

    const allowedIds = Array.from(new Set(authConsumers.map((r) => r.consumerId)));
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
  }

  if (query.productId) {
    conditions.push(eq(serviceRequests.productId, query.productId));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rawRows = await db
    .select({
      id: serviceRequests.id,
      ticketCode: serviceRequests.ticketCode,
      productId: serviceRequests.productId,
      warrantyId: serviceRequests.warrantyId,
      serviceCenterId: serviceRequests.serviceCenterId,
      requestType: serviceRequests.requestType,
      priority: serviceRequests.priority,
      status: serviceRequests.status,
      issueTitle: serviceRequests.issueTitle,
      requestedAt: serviceRequests.requestedAt,
      receivedAt: serviceRequests.receivedAt,
      closedAt: serviceRequests.closedAt,
      productName: products.name,
      productBrand: products.brand,
      productModel: products.model,
      categoryName: productCategories.name,
      requesterName: users.fullName,
      serviceCenterName: serviceCenters.name,
      assignedCompanyName: companies.tradeName,
    })
    .from(serviceRequests)
    .innerJoin(products, eq(serviceRequests.productId, products.id))
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .innerJoin(users, eq(serviceRequests.requesterId, users.id))
    .leftJoin(serviceCenters, eq(serviceRequests.serviceCenterId, serviceCenters.id))
    .leftJoin(companies, eq(serviceRequests.assignedCompanyId, companies.id))
    .where(whereClause)
    .orderBy(desc(serviceRequests.requestedAt));

  const summary = {
    totalAll: rawRows.length,
    openCount: rawRows.filter((r) =>
      ['RADICADA', 'EN_REVISION', 'DIAGNOSTICADA'].includes(r.status)
    ).length,
    inRepairCount: rawRows.filter((r) => r.status === 'EN_REPARACION').length,
    readyCount: rawRows.filter((r) => r.status === 'LISTA_PARA_ENTREGA').length,
    closedCount: rawRows.filter((r) =>
      ['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(r.status)
    ).length,
  };

  let filtered = rawRows;
  if (query.status) {
    filtered = filtered.filter((r) => r.status === query.status);
  }
  if (query.requestType) {
    filtered = filtered.filter((r) => r.requestType === query.requestType);
  }
  if (query.priority) {
    filtered = filtered.filter((r) => r.priority === query.priority);
  }
  if (query.search && query.search.trim().length > 0) {
    const term = query.search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.ticketCode.toLowerCase().includes(term) ||
        r.issueTitle.toLowerCase().includes(term) ||
        r.productName.toLowerCase().includes(term) ||
        r.productBrand.toLowerCase().includes(term)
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

export async function getServiceRequestDetailForPrincipal(
  principal: AuthenticatedPrincipal,
  serviceRequestId: number
) {
  const [row] = await db
    .select({
      sr: serviceRequests,
      product: products,
      category: productCategories,
      warranty: warranties,
      store: stores,
      serviceCenter: serviceCenters,
      assignedCompany: companies,
      requester: {
        id: users.id,
        fullName: users.fullName,
        city: users.city,
        department: users.department,
      },
    })
    .from(serviceRequests)
    .innerJoin(products, eq(serviceRequests.productId, products.id))
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .innerJoin(users, eq(serviceRequests.requesterId, users.id))
    .leftJoin(warranties, eq(serviceRequests.warrantyId, warranties.id))
    .leftJoin(stores, eq(serviceRequests.storeId, stores.id))
    .leftJoin(serviceCenters, eq(serviceRequests.serviceCenterId, serviceCenters.id))
    .leftJoin(companies, eq(serviceRequests.assignedCompanyId, companies.id))
    .where(eq(serviceRequests.id, serviceRequestId))
    .limit(1);

  if (!row) {
    throw new AppError(
      404,
      'SERVICE_REQUEST_NOT_FOUND',
      'La solicitud de servicio técnico no existe.'
    );
  }

  const access = await verifyServiceRequestAccess(
    principal,
    row.sr,
    row.product
  );

  const [historyRows, repairRows, docRows] = await Promise.all([
    db
      .select({
        id: serviceRequestHistory.id,
        fromStatus: serviceRequestHistory.fromStatus,
        toStatus: serviceRequestHistory.toStatus,
        note: serviceRequestHistory.note,
        isPublicToConsumer: serviceRequestHistory.isPublicToConsumer,
        createdAt: serviceRequestHistory.createdAt,
        changedByName: users.fullName,
      })
      .from(serviceRequestHistory)
      .innerJoin(users, eq(serviceRequestHistory.changedById, users.id))
      .where(eq(serviceRequestHistory.serviceRequestId, serviceRequestId))
      .orderBy(desc(serviceRequestHistory.createdAt)),
    db
      .select({
        id: repairs.id,
        repairCode: repairs.repairCode,
        diagnosis: repairs.diagnosis,
        workPerformed: repairs.workPerformed,
        partsReplaced: repairs.partsReplaced,
        isCoveredByWarranty: repairs.isCoveredByWarranty,
        warrantyDecisionReason: repairs.warrantyDecisionReason,
        laborCostCop: repairs.laborCostCop,
        partsCostCop: repairs.partsCostCop,
        totalCostCop: repairs.totalCostCop,
        startedAt: repairs.startedAt,
        completedAt: repairs.completedAt,
        technicianName: users.fullName,
        serviceCenterName: serviceCenters.name,
      })
      .from(repairs)
      .innerJoin(users, eq(repairs.technicianUserId, users.id))
      .innerJoin(serviceCenters, eq(repairs.serviceCenterId, serviceCenters.id))
      .where(eq(repairs.serviceRequestId, serviceRequestId))
      .orderBy(desc(repairs.createdAt)),
    db
      .select({
        id: productDocuments.id,
        documentType: productDocuments.documentType,
        fileName: productDocuments.fileName,
        mimeType: productDocuments.mimeType,
        sizeBytes: productDocuments.sizeBytes,
        uploadedById: productDocuments.uploadedById,
        uploadedByName: users.fullName,
        createdAt: productDocuments.createdAt,
      })
      .from(productDocuments)
      .innerJoin(users, eq(productDocuments.uploadedById, users.id))
      .where(eq(productDocuments.serviceRequestId, serviceRequestId))
      .orderBy(desc(productDocuments.createdAt)),
  ]);

  const visibleHistory =
    principal.roleCode === 'CONSUMIDOR'
      ? historyRows.filter((h) => h.isPublicToConsumer)
      : historyRows;

  const visibleDocuments = docRows.filter((d) =>
    canAccessDocument({
      roleCode: principal.roleCode,
      userId: principal.userId,
      companyId: principal.companyId,
      productOwnerId: row.product.ownerId,
      productSellerCompanyId: row.product.sellerCompanyId,
      uploadedById: d.uploadedById,
      documentType: d.documentType as ProductDocumentType,
      hasPrivateDocsAuth: access.hasPrivateDocsAuth,
      hasWarrantyConsultAuth: access.hasActiveCommerceAuth,
      hasAssignedServiceRequest: access.isAssignedWorkshop,
    })
  );

  const availableTransitions = ALLOWED_STATUS_TRANSITIONS[row.sr.status].filter(
    (toStatus) =>
      canTransitionServiceRequest({
        roleCode: principal.roleCode,
        fromStatus: row.sr.status,
        toStatus,
        isRequester: access.isRequester,
        isAssignedWorkshop: access.isAssignedWorkshop,
        isSellerCommerce: access.isSellerCommerce,
      }).allowed
  );

  return {
    serviceRequest: row.sr,
    product: {
      id: row.product.id,
      name: row.product.name,
      brand: row.product.brand,
      model: row.product.model,
      serialNumber: row.product.serialNumber,
      status: row.product.status,
      categoryName: row.category.name,
    },
    warranty: row.warranty,
    store: row.store,
    serviceCenter: row.serviceCenter,
    assignedCompany: row.assignedCompany
      ? {
          id: row.assignedCompany.id,
          tradeName: row.assignedCompany.tradeName,
          nit: row.assignedCompany.nit,
        }
      : null,
    requester: row.requester,
    history: visibleHistory,
    repairs: repairRows,
    documents: visibleDocuments,
    permissions: {
      availableTransitions,
      canAssignCenter:
        (principal.roleCode === 'CONSUMIDOR' && access.isRequester) ||
        (principal.roleCode === 'COMERCIO' && access.isSellerCommerce) ||
        principal.roleCode === 'ADMIN',
      canRecordRepair:
        (principal.roleCode === 'CENTRO_SERVICIO' &&
          access.isAssignedWorkshop) ||
        principal.roleCode === 'ADMIN',
      canUploadEvidence:
        (principal.roleCode === 'CONSUMIDOR' && access.isRequester) ||
        (principal.roleCode === 'CENTRO_SERVICIO' &&
          access.isAssignedWorkshop) ||
        principal.roleCode === 'ADMIN',
    },
  };
}

export async function createServiceRequestForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  input: CreateServiceRequestInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe.');
  }

  if (
    principal.roleCode !== 'ADMIN' &&
    product.ownerId !== principal.userId
  ) {
    throw new AppError(
      403,
      'PRODUCT_FORBIDDEN',
      'Solo el propietario del producto puede radicar una solicitud de servicio.'
    );
  }

  let validatedWarranty: typeof warranties.$inferSelect | null = null;
  if (input.warrantyId) {
    const [w] = await db
      .select()
      .from(warranties)
      .where(
        and(
          eq(warranties.id, input.warrantyId),
          eq(warranties.productId, product.id)
        )
      )
      .limit(1);

    if (!w) {
      throw new AppError(
        404,
        'WARRANTY_NOT_FOUND',
        'La garantía seleccionada no corresponde a este producto.'
      );
    }

    const currentStatus = computeWarrantyLifecycleStatus({
      storedStatus: w.status,
      effectiveEndDate: w.effectiveEndDate,
    });
    if (
      input.requestType === 'GARANTIA' &&
      (currentStatus === 'ANULADA' || currentStatus === 'VENCIDA')
    ) {
      throw new AppError(
        409,
        'WARRANTY_NOT_ELIGIBLE',
        'La garantía seleccionada está vencida o anulada; radica como diagnóstico o reparación paga.'
      );
    }
    validatedWarranty = w;
  }

  let serviceCenterId: number | null = null;
  let assignedCompanyId: number | null = product.sellerCompanyId ?? null;

  if (input.serviceCenterId) {
    const [center] = await db
      .select({
        id: serviceCenters.id,
        companyId: serviceCenters.companyId,
      })
      .from(serviceCenters)
      .innerJoin(companies, eq(serviceCenters.companyId, companies.id))
      .where(
        and(
          eq(serviceCenters.id, input.serviceCenterId),
          eq(serviceCenters.isActive, true),
          eq(companies.status, 'ACTIVA')
        )
      )
      .limit(1);

    if (!center) {
      throw new AppError(
        404,
        'SERVICE_CENTER_NOT_FOUND',
        'El centro de servicio seleccionado no está activo o verificado.'
      );
    }
    serviceCenterId = center.id;
    assignedCompanyId = center.companyId;
  }

  const ticketCode = generateTicketCode();

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(serviceRequests)
      .values({
        ticketCode,
        productId: product.id,
        warrantyId: validatedWarranty?.id ?? null,
        requesterId: product.ownerId,
        storeId: product.storeId,
        serviceCenterId,
        assignedCompanyId,
        requestType: input.requestType,
        priority: input.priority,
        status: 'RADICADA',
        issueTitle: input.issueTitle.trim(),
        issueDescription: input.issueDescription.trim(),
      })
      .returning();

    await tx.insert(serviceRequestHistory).values({
      serviceRequestId: created.id,
      fromStatus: null,
      toStatus: 'RADICADA',
      changedById: principal.userId,
      note: `Solicitud radicada (${input.requestType}): ${created.issueTitle}.`,
      isPublicToConsumer: true,
    });

    await tx
      .update(products)
      .set({ status: 'EN_SERVICIO', updatedAt: new Date() })
      .where(eq(products.id, product.id));

    if (validatedWarranty && input.requestType === 'GARANTIA') {
      await tx
        .update(warranties)
        .set({ status: 'SUSPENDIDA_EN_REPARACION', updatedAt: new Date() })
        .where(eq(warranties.id, validatedWarranty.id));
    }

    await tx.insert(productHistoryEvents).values({
      productId: product.id,
      actorUserId: principal.userId,
      eventType: 'SOLICITUD_CREADA',
      title: `Solicitud técnica radicada (${ticketCode})`,
      summary: `${created.issueTitle} · Prioridad ${created.priority}.`,
      referenceType: 'service_requests',
      referenceId: created.id,
    });

    await tx.insert(notifications).values({
      userId: product.ownerId,
      productId: product.id,
      serviceRequestId: created.id,
      channel: 'IN_APP',
      type: 'SOLICITUD_ACTUALIZADA',
      title: `Solicitud ${ticketCode} radicada`,
      message: `Tu solicitud sobre ${product.name} fue creada correctamente en estado RADICADA.`,
      sentAt: new Date(),
    });

    if (assignedCompanyId) {
      const staff = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.companyId, assignedCompanyId), eq(users.isActive, true)));

      if (staff.length > 0) {
        await tx.insert(notifications).values(
          staff.map((u) => ({
            userId: u.id,
            productId: product.id,
            serviceRequestId: created.id,
            channel: 'IN_APP' as const,
            type: 'SOLICITUD_ACTUALIZADA' as const,
            title: `Nueva solicitud asignada: ${ticketCode}`,
            message: `${product.name} (${product.brand}) — ${created.issueTitle}.`,
            sentAt: new Date(),
          }))
        );
      }
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: assignedCompanyId,
      action: 'SERVICE_REQUEST_CREATED',
      entityType: 'service_requests',
      entityId: String(created.id),
      metadata: {
        ticketCode,
        productId: product.id,
        requestType: created.requestType,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });
}

export async function assignServiceCenterToRequest(params: {
  principal: AuthenticatedPrincipal;
  serviceRequestId: number;
  input: AssignServiceCenterInput;
  meta: AuditMeta;
}) {
  const { principal, serviceRequestId, input, meta } = params;

  const [row] = await db
    .select({ sr: serviceRequests, product: products })
    .from(serviceRequests)
    .innerJoin(products, eq(serviceRequests.productId, products.id))
    .where(eq(serviceRequests.id, serviceRequestId))
    .limit(1);

  if (!row) {
    throw new AppError(
      404,
      'SERVICE_REQUEST_NOT_FOUND',
      'La solicitud no existe.'
    );
  }

  const access = await verifyServiceRequestAccess(
    principal,
    row.sr,
    row.product
  );
  if (
    principal.roleCode !== 'ADMIN' &&
    !(principal.roleCode === 'CONSUMIDOR' && access.isRequester) &&
    !(principal.roleCode === 'COMERCIO' && access.isSellerCommerce)
  ) {
    throw new AppError(
      403,
      'ASSIGN_FORBIDDEN',
      'No tienes permisos para reasignar esta solicitud.'
    );
  }

  const [center] = await db
    .select({
      id: serviceCenters.id,
      companyId: serviceCenters.companyId,
      name: serviceCenters.name,
      city: serviceCenters.city,
    })
    .from(serviceCenters)
    .innerJoin(companies, eq(serviceCenters.companyId, companies.id))
    .where(
      and(
        eq(serviceCenters.id, input.serviceCenterId),
        eq(serviceCenters.isActive, true),
        eq(companies.status, 'ACTIVA')
      )
    )
    .limit(1);

  if (!center) {
    throw new AppError(
      404,
      'SERVICE_CENTER_NOT_FOUND',
      'El centro de servicio seleccionado no está activo o verificado.'
    );
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(serviceRequests)
      .set({
        serviceCenterId: center.id,
        assignedCompanyId: center.companyId,
        updatedAt: new Date(),
      })
      .where(eq(serviceRequests.id, serviceRequestId))
      .returning();

    await tx.insert(serviceRequestHistory).values({
      serviceRequestId,
      fromStatus: row.sr.status,
      toStatus: row.sr.status,
      changedById: principal.userId,
      note: `Asignada al centro técnico ${center.name} (${center.city}).`,
      isPublicToConsumer: true,
    });

    const staff = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.companyId, center.companyId), eq(users.isActive, true)));

    if (staff.length > 0) {
      await tx.insert(notifications).values(
        staff.map((u) => ({
          userId: u.id,
          productId: row.product.id,
          serviceRequestId,
          channel: 'IN_APP' as const,
          type: 'SOLICITUD_ACTUALIZADA' as const,
          title: `Solicitud ${row.sr.ticketCode} asignada a ${center.name}`,
          message: `Se asignó el caso de ${row.product.name}: ${row.sr.issueTitle}.`,
          sentAt: new Date(),
        }))
      );
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: center.companyId,
      action: 'SERVICE_REQUEST_ASSIGNED',
      entityType: 'service_requests',
      entityId: String(serviceRequestId),
      metadata: {
        serviceCenterId: center.id,
        assignedCompanyId: center.companyId,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}

export async function transitionServiceRequestStatus(params: {
  principal: AuthenticatedPrincipal;
  serviceRequestId: number;
  input: TransitionServiceRequestInput;
  meta: AuditMeta;
}) {
  const { principal, serviceRequestId, input, meta } = params;

  const [row] = await db
    .select({ sr: serviceRequests, product: products })
    .from(serviceRequests)
    .innerJoin(products, eq(serviceRequests.productId, products.id))
    .where(eq(serviceRequests.id, serviceRequestId))
    .limit(1);

  if (!row) {
    throw new AppError(
      404,
      'SERVICE_REQUEST_NOT_FOUND',
      'La solicitud no existe.'
    );
  }

  const access = await verifyServiceRequestAccess(
    principal,
    row.sr,
    row.product
  );

  const check = canTransitionServiceRequest({
    roleCode: principal.roleCode,
    fromStatus: row.sr.status,
    toStatus: input.toStatus,
    isRequester: access.isRequester,
    isAssignedWorkshop: access.isAssignedWorkshop,
    isSellerCommerce: access.isSellerCommerce,
  });

  if (!check.allowed) {
    throw new AppError(
      403,
      'INVALID_STATUS_TRANSITION',
      check.reason || 'Transición de estado no permitida.'
    );
  }

  const now = new Date();
  const isClosing = ['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(
    input.toStatus
  );
  const isReceiving = ['EN_REVISION', 'DIAGNOSTICADA', 'EN_REPARACION'].includes(
    input.toStatus
  );

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(serviceRequests)
      .set({
        status: input.toStatus,
        receivedAt:
          !row.sr.receivedAt && isReceiving ? now : row.sr.receivedAt,
        closedAt: isClosing ? now : row.sr.closedAt,
        updatedAt: now,
      })
      .where(eq(serviceRequests.id, serviceRequestId))
      .returning();

    await tx.insert(serviceRequestHistory).values({
      serviceRequestId,
      fromStatus: row.sr.status,
      toStatus: input.toStatus,
      changedById: principal.userId,
      note: input.note.trim(),
      isPublicToConsumer: input.isPublicToConsumer,
    });

    if (input.toStatus === 'DIAGNOSTICADA') {
      await tx.insert(productHistoryEvents).values({
        productId: row.product.id,
        actorUserId: principal.userId,
        eventType: 'DIAGNOSTICO',
        title: `Diagnóstico registrado (${row.sr.ticketCode})`,
        summary: input.note.trim(),
        referenceType: 'service_requests',
        referenceId: serviceRequestId,
      });
    }

    if (isClosing) {
      const otherOpen = await tx
        .select({ id: serviceRequests.id })
        .from(serviceRequests)
        .where(
          and(
            eq(serviceRequests.productId, row.product.id),
            ne(serviceRequests.id, serviceRequestId),
            inArray(serviceRequests.status, OPEN_STATUSES)
          )
        )
        .limit(1);

      if (otherOpen.length === 0) {
        await tx
          .update(products)
          .set({ status: 'ACTIVO', updatedAt: now })
          .where(eq(products.id, row.product.id));
      }

      if (
        row.sr.warrantyId &&
        ['RECHAZADA', 'CANCELADA'].includes(input.toStatus)
      ) {
        const [w] = await tx
          .select()
          .from(warranties)
          .where(eq(warranties.id, row.sr.warrantyId))
          .limit(1);
        if (w && w.status === 'SUSPENDIDA_EN_REPARACION') {
          const restoredStatus = computeWarrantyLifecycleStatus({
            storedStatus: 'VIGENTE',
            effectiveEndDate: w.effectiveEndDate,
            referenceDate: now,
          });
          await tx
            .update(warranties)
            .set({ status: restoredStatus, updatedAt: now })
            .where(eq(warranties.id, w.id));
        }
      }
    }

    if (input.isPublicToConsumer) {
      await tx.insert(notifications).values({
        userId: row.product.ownerId,
        productId: row.product.id,
        serviceRequestId,
        channel: 'IN_APP',
        type:
          input.toStatus === 'LISTA_PARA_ENTREGA'
            ? 'REPARACION_LISTA'
            : 'SOLICITUD_ACTUALIZADA',
        title: `Solicitud ${row.sr.ticketCode}: ${input.toStatus.replace(/_/g, ' ')}`,
        message: input.note.trim(),
        sentAt: now,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'SERVICE_REQUEST_STATUS_CHANGED',
      entityType: 'service_requests',
      entityId: String(serviceRequestId),
      metadata: {
        fromStatus: row.sr.status,
        toStatus: input.toStatus,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}

export async function recordOrUpdateRepair(params: {
  principal: AuthenticatedPrincipal;
  serviceRequestId: number;
  input: CreateOrUpdateRepairInput;
  meta: AuditMeta;
}) {
  const { principal, serviceRequestId, input, meta } = params;

  const [row] = await db
    .select({ sr: serviceRequests, product: products })
    .from(serviceRequests)
    .innerJoin(products, eq(serviceRequests.productId, products.id))
    .where(eq(serviceRequests.id, serviceRequestId))
    .limit(1);

  if (!row) {
    throw new AppError(
      404,
      'SERVICE_REQUEST_NOT_FOUND',
      'La solicitud de servicio no existe.'
    );
  }

  const access = await verifyServiceRequestAccess(
    principal,
    row.sr,
    row.product
  );
  if (
    principal.roleCode !== 'ADMIN' &&
    !(principal.roleCode === 'CENTRO_SERVICIO' && access.isAssignedWorkshop)
  ) {
    throw new AppError(
      403,
      'REPAIR_FORBIDDEN',
      'Solo el centro de servicio asignado puede registrar diagnósticos o reparaciones.'
    );
  }

  if (['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(row.sr.status)) {
    throw new AppError(
      409,
      'SERVICE_REQUEST_CLOSED',
      'No es posible registrar reparaciones sobre una solicitud cerrada.'
    );
  }

  let resolvedServiceCenterId = row.sr.serviceCenterId;
  if (!resolvedServiceCenterId && principal.companyId) {
    const [center] = await db
      .select({ id: serviceCenters.id })
      .from(serviceCenters)
      .where(eq(serviceCenters.companyId, principal.companyId))
      .limit(1);
    resolvedServiceCenterId = center?.id ?? null;
  }

  if (!resolvedServiceCenterId) {
    throw new AppError(
      400,
      'SERVICE_CENTER_REQUIRED',
      'La solicitud debe tener una sede de centro de servicio asignada antes de registrar la reparación.'
    );
  }

  const totals = calculateRepairTotals({
    laborCostCop: input.laborCostCop,
    partsReplaced: input.partsReplaced,
    fallbackPartsCostCop: input.partsCostCop,
    isCoveredByWarranty: input.isCoveredByWarranty,
  });

  const now = new Date();
  const [existingRepair] = await db
    .select()
    .from(repairs)
    .where(eq(repairs.serviceRequestId, serviceRequestId))
    .orderBy(desc(repairs.createdAt))
    .limit(1);

  return db.transaction(async (tx) => {
    let savedRepair: typeof repairs.$inferSelect;
    const completedAt = input.markCompleted
      ? existingRepair?.completedAt ?? now
      : null;

    if (existingRepair && !existingRepair.completedAt) {
      const [updated] = await tx
        .update(repairs)
        .set({
          diagnosis: input.diagnosis.trim(),
          workPerformed: input.workPerformed.trim(),
          partsReplaced: input.partsReplaced,
          isCoveredByWarranty: input.isCoveredByWarranty,
          warrantyDecisionReason: input.warrantyDecisionReason?.trim() || null,
          laborCostCop: input.laborCostCop,
          partsCostCop: totals.partsCostCop,
          totalCostCop: totals.totalCostCop,
          completedAt,
          updatedAt: now,
        })
        .where(eq(repairs.id, existingRepair.id))
        .returning();
      savedRepair = updated;
    } else {
      const [created] = await tx
        .insert(repairs)
        .values({
          repairCode: generateRepairCode(now),
          serviceRequestId,
          serviceCenterId: resolvedServiceCenterId!,
          technicianUserId: principal.userId,
          diagnosis: input.diagnosis.trim(),
          workPerformed: input.workPerformed.trim(),
          partsReplaced: input.partsReplaced,
          isCoveredByWarranty: input.isCoveredByWarranty,
          warrantyDecisionReason: input.warrantyDecisionReason?.trim() || null,
          laborCostCop: input.laborCostCop,
          partsCostCop: totals.partsCostCop,
          totalCostCop: totals.totalCostCop,
          startedAt: row.sr.receivedAt ?? now,
          completedAt,
        })
        .returning();
      savedRepair = created;
    }

    const nextRequestStatus: ServiceRequestStatus = input.markCompleted
      ? 'LISTA_PARA_ENTREGA'
      : row.sr.status === 'RADICADA' || row.sr.status === 'EN_REVISION'
        ? 'EN_REPARACION'
        : row.sr.status;

    if (nextRequestStatus !== row.sr.status) {
      await tx
        .update(serviceRequests)
        .set({
          status: nextRequestStatus,
          serviceCenterId: resolvedServiceCenterId,
          receivedAt: row.sr.receivedAt ?? now,
          updatedAt: now,
        })
        .where(eq(serviceRequests.id, serviceRequestId));

      await tx.insert(serviceRequestHistory).values({
        serviceRequestId,
        fromStatus: row.sr.status,
        toStatus: nextRequestStatus,
        changedById: principal.userId,
        note: input.markCompleted
          ? `Reparación ${savedRepair.repairCode} finalizada. Equipo listo para entrega.`
          : `Orden técnica ${savedRepair.repairCode} registrada en taller.`,
        isPublicToConsumer: true,
      });
    }

    if (input.markCompleted) {
      await tx.insert(productHistoryEvents).values({
        productId: row.product.id,
        actorUserId: principal.userId,
        eventType: 'REPARACION_COMPLETADA',
        title: `Reparación completada (${savedRepair.repairCode})`,
        summary: `${savedRepair.diagnosis} · Trabajo: ${savedRepair.workPerformed}`,
        referenceType: 'repairs',
        referenceId: savedRepair.id,
        occurredAt: now,
      });

      if (input.isCoveredByWarranty && row.sr.warrantyId) {
        const [w] = await tx
          .select()
          .from(warranties)
          .where(eq(warranties.id, row.sr.warrantyId))
          .limit(1);

        if (w && w.status !== 'ANULADA') {
          const repairDays = calculateRepairDays(savedRepair.startedAt, now);
          const { newExtendedDays, newEffectiveEndDate } =
            applyRepairExtensionDays({
              originalEndDate: w.originalEndDate,
              currentExtendedDays: w.extendedDaysByRepair,
              extraDays: repairDays,
            });
          const nextWarrantyStatus = computeWarrantyLifecycleStatus({
            storedStatus: 'VIGENTE',
            effectiveEndDate: newEffectiveEndDate,
            referenceDate: now,
          });

          await tx
            .update(warranties)
            .set({
              extendedDaysByRepair: newExtendedDays,
              effectiveEndDate: newEffectiveEndDate,
              status: nextWarrantyStatus,
              updatedAt: now,
            })
            .where(eq(warranties.id, w.id));

          await tx.insert(productHistoryEvents).values({
            productId: row.product.id,
            actorUserId: principal.userId,
            eventType: 'GARANTIA_EXTENDIDA',
            title: `Garantía extendida +${repairDays} días (Ley 1480 Art. 9)`,
            summary: `Por reparación ${savedRepair.repairCode}. Nueva vigencia hasta ${newEffectiveEndDate.toISOString().slice(0, 10)}.`,
            referenceType: 'warranties',
            referenceId: w.id,
            occurredAt: now,
          });
        }
      }

      await tx.insert(notifications).values({
        userId: row.product.ownerId,
        productId: row.product.id,
        serviceRequestId,
        channel: 'IN_APP',
        type: 'REPARACION_LISTA',
        title: `Equipo listo para entrega (${row.sr.ticketCode})`,
        message: `Tu producto ${row.product.name} finalizó reparación (${savedRepair.repairCode}).`,
        sentAt: now,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: input.markCompleted ? 'REPAIR_COMPLETED' : 'REPAIR_SAVED',
      entityType: 'repairs',
      entityId: String(savedRepair.id),
      metadata: {
        repairCode: savedRepair.repairCode,
        serviceRequestId,
        isCoveredByWarranty: savedRepair.isCoveredByWarranty,
        totalCostCop: savedRepair.totalCostCop,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return savedRepair;
  });
}
