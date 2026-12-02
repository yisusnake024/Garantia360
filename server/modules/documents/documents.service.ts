import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  consumerAuthorizations,
  productDocuments,
  productHistoryEvents,
  products,
  repairs,
  serviceRequests,
  users,
} from '../../../src/db/schema.ts';
import type {
  DocumentListQuery,
  DocumentUploadMetaInput,
} from '../../../shared/schemas/documents.ts';
import type { ProductDocumentType } from '../../../shared/types/domain.ts';
import { privateStorage } from '../../lib/storage.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import {
  canAccessDocument,
  canUploadDocument,
  validateFileSignature,
} from './documents.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

async function getProductAuthorizationContext(
  principal: AuthenticatedPrincipal,
  productId: number,
  productOwnerId: number
) {
  let hasPrivateDocsAuth = false;
  let hasWarrantyConsultAuth = false;
  let hasActiveCommerceAuth = false;
  let hasAssignedServiceRequest = false;

  if (principal.companyId) {
    const auths = await db
      .select({ scope: consumerAuthorizations.scope })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.consumerId, productOwnerId),
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      );

    for (const row of auths) {
      if (row.scope === 'DOCUMENTOS_PRIVADOS') {
        hasPrivateDocsAuth = true;
        hasActiveCommerceAuth = true;
      }
      if (row.scope === 'CONSULTA_GARANTIA' || row.scope === 'REGISTRO_VENTA') {
        hasWarrantyConsultAuth = true;
        hasActiveCommerceAuth = true;
      }
    }

    const assignedTickets = await db
      .select({ id: serviceRequests.id })
      .from(serviceRequests)
      .where(
        and(
          eq(serviceRequests.productId, productId),
          eq(serviceRequests.assignedCompanyId, principal.companyId)
        )
      )
      .limit(1);

    hasAssignedServiceRequest = assignedTickets.length > 0;
  }

  return {
    hasPrivateDocsAuth,
    hasWarrantyConsultAuth,
    hasActiveCommerceAuth,
    hasAssignedServiceRequest,
  };
}

export async function listDocumentsForPrincipal(
  principal: AuthenticatedPrincipal,
  query: DocumentListQuery
) {
  const conditions = [];

  if (principal.roleCode === 'CONSUMIDOR') {
    conditions.push(eq(products.ownerId, principal.userId));
  } else if (principal.roleCode === 'COMERCIO') {
    if (!principal.companyId) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    conditions.push(eq(products.sellerCompanyId, principal.companyId));
    const authConsumers = await db
      .select({
        consumerId: consumerAuthorizations.consumerId,
        scope: consumerAuthorizations.scope,
      })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.companyId, principal.companyId),
          eq(consumerAuthorizations.status, 'ACTIVA')
        )
      );

    const allowedIds = Array.from(new Set(authConsumers.map((r) => r.consumerId)));
    if (allowedIds.length === 0) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    conditions.push(inArray(products.ownerId, allowedIds));
  } else if (principal.roleCode === 'CENTRO_SERVICIO') {
    if (!principal.companyId) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    const assigned = await db
      .select({ productId: serviceRequests.productId })
      .from(serviceRequests)
      .where(eq(serviceRequests.assignedCompanyId, principal.companyId));

    const productIds = Array.from(new Set(assigned.map((r) => r.productId)));
    if (productIds.length === 0) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    conditions.push(inArray(productDocuments.productId, productIds));
  }

  if (query.productId) {
    conditions.push(eq(productDocuments.productId, query.productId));
  }
  if (query.documentType) {
    conditions.push(eq(productDocuments.documentType, query.documentType));
  }
  if (query.search && query.search.trim().length > 0) {
    conditions.push(ilike(productDocuments.fileName, `%${query.search.trim()}%`));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const rows = await db
    .select({
      id: productDocuments.id,
      productId: productDocuments.productId,
      productName: products.name,
      productBrand: products.brand,
      productOwnerId: products.ownerId,
      productSellerCompanyId: products.sellerCompanyId,
      uploadedById: productDocuments.uploadedById,
      uploadedByName: users.fullName,
      documentType: productDocuments.documentType,
      fileName: productDocuments.fileName,
      mimeType: productDocuments.mimeType,
      sizeBytes: productDocuments.sizeBytes,
      storageProvider: productDocuments.storageProvider,
      createdAt: productDocuments.createdAt,
    })
    .from(productDocuments)
    .innerJoin(products, eq(productDocuments.productId, products.id))
    .innerJoin(users, eq(productDocuments.uploadedById, users.id))
    .where(whereClause)
    .orderBy(desc(productDocuments.createdAt));

  // Filtrado fino en memoria por tipo de documento y autorización privada (Ley 1581)
  const filteredRows = [];
  for (const row of rows) {
    if (
      principal.roleCode === 'CONSUMIDOR' ||
      principal.roleCode === 'ADMIN'
    ) {
      filteredRows.push(row);
      continue;
    }
    const ctx = await getProductAuthorizationContext(
      principal,
      row.productId,
      row.productOwnerId
    );
    const allowed = canAccessDocument({
      roleCode: principal.roleCode,
      userId: principal.userId,
      companyId: principal.companyId,
      productOwnerId: row.productOwnerId,
      productSellerCompanyId: row.productSellerCompanyId,
      uploadedById: row.uploadedById,
      documentType: row.documentType as ProductDocumentType,
      hasPrivateDocsAuth: ctx.hasPrivateDocsAuth,
      hasWarrantyConsultAuth: ctx.hasWarrantyConsultAuth,
      hasAssignedServiceRequest: ctx.hasAssignedServiceRequest,
    });
    if (allowed) {
      filteredRows.push(row);
    }
  }

  const total = filteredRows.length;
  const paged = filteredRows.slice(offset, offset + query.pageSize).map((item) => ({
    id: item.id,
    productId: item.productId,
    productName: item.productName,
    productBrand: item.productBrand,
    documentType: item.documentType,
    fileName: item.fileName,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes,
    storageProvider: item.storageProvider,
    uploadedByName: item.uploadedByName,
    canDelete:
      principal.roleCode === 'ADMIN' ||
      item.productOwnerId === principal.userId ||
      item.uploadedById === principal.userId,
    createdAt: item.createdAt,
  }));

  return {
    items: paged,
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function uploadProductDocument(params: {
  principal: AuthenticatedPrincipal;
  metaInput: DocumentUploadMetaInput;
  file: { originalname: string; mimetype: string; buffer: Buffer };
  auditMeta: AuditMeta;
}) {
  const { principal, metaInput, file, auditMeta } = params;

  const signatureCheck = validateFileSignature({
    mimeType: file.mimetype,
    buffer: file.buffer,
  });
  if (!signatureCheck.ok) {
    throw new AppError(400, 'INVALID_FILE_SIGNATURE', signatureCheck.reason);
  }

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, metaInput.productId))
    .limit(1);

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto especificado no existe.');
  }

  const authCtx = await getProductAuthorizationContext(
    principal,
    product.id,
    product.ownerId
  );

  const allowed = canUploadDocument({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: product.ownerId,
    productSellerCompanyId: product.sellerCompanyId,
    documentType: metaInput.documentType,
    hasActiveCommerceAuth: authCtx.hasActiveCommerceAuth,
    hasAssignedServiceRequest: authCtx.hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'DOCUMENT_UPLOAD_FORBIDDEN',
      'No tienes autorización para adjuntar este tipo de documento al producto.'
    );
  }

  if (metaInput.serviceRequestId) {
    const [sr] = await db
      .select({ id: serviceRequests.id, productId: serviceRequests.productId })
      .from(serviceRequests)
      .where(
        and(
          eq(serviceRequests.id, metaInput.serviceRequestId),
          eq(serviceRequests.productId, product.id)
        )
      )
      .limit(1);

    if (!sr) {
      throw new AppError(
        400,
        'INVALID_SERVICE_REQUEST_REF',
        'La solicitud técnica indicada no corresponde a este producto.'
      );
    }
  }

  if (metaInput.repairId) {
    const [repairRow] = await db
      .select({
        id: repairs.id,
        serviceRequestId: repairs.serviceRequestId,
        productId: serviceRequests.productId,
      })
      .from(repairs)
      .innerJoin(serviceRequests, eq(repairs.serviceRequestId, serviceRequests.id))
      .where(
        and(
          eq(repairs.id, metaInput.repairId),
          eq(serviceRequests.productId, product.id)
        )
      )
      .limit(1);

    if (
      !repairRow ||
      (metaInput.serviceRequestId &&
        repairRow.serviceRequestId !== metaInput.serviceRequestId)
    ) {
      throw new AppError(
        400,
        'INVALID_REPAIR_REF',
        'La reparación indicada no corresponde a este producto o solicitud.'
      );
    }
  }

  const stored = await privateStorage.putPrivateObject({
    folder: `products/${product.id}`,
    originalFileName: file.originalname,
    mimeType: file.mimetype,
    buffer: file.buffer,
  });

  try {
    return await db.transaction(async (tx) => {
      const [doc] = await tx
        .insert(productDocuments)
        .values({
          productId: product.id,
          serviceRequestId: metaInput.serviceRequestId ?? null,
          repairId: metaInput.repairId ?? null,
          uploadedById: principal.userId,
          documentType: metaInput.documentType,
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: stored.sizeBytes,
          storageProvider: stored.provider,
          storageKey: stored.storageKey,
          checksumSha256: stored.checksumSha256,
          isPrivate: true,
        })
        .returning();

      await tx.insert(productHistoryEvents).values({
        productId: product.id,
        actorUserId: principal.userId,
        eventType: 'DOCUMENTO_ADJUNTADO',
        title: `Documento adjuntado (${metaInput.documentType.replace(/_/g, ' ')})`,
        summary: `Archivo privado ${file.originalname} registrado de forma segura.`,
        referenceType: 'product_documents',
        referenceId: doc.id,
      });

      await tx.insert(auditLogs).values({
        actorUserId: principal.userId,
        companyId: principal.companyId,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'product_documents',
        entityId: String(doc.id),
        metadata: {
          productId: product.id,
          documentType: metaInput.documentType,
          sizeBytes: stored.sizeBytes,
          storageProvider: stored.provider,
        },
        ipAddress: auditMeta.ipAddress,
        userAgent: auditMeta.userAgent,
      });

      return doc;
    });
  } catch (dbErr) {
    await privateStorage.deletePrivateObject(stored.storageKey).catch(() => undefined);
    throw dbErr;
  }
}

async function loadAndAuthorizeDocument(
  principal: AuthenticatedPrincipal,
  documentId: number
) {
  const [row] = await db
    .select({
      doc: productDocuments,
      productOwnerId: products.ownerId,
      productSellerCompanyId: products.sellerCompanyId,
    })
    .from(productDocuments)
    .innerJoin(products, eq(productDocuments.productId, products.id))
    .where(eq(productDocuments.id, documentId))
    .limit(1);

  if (!row) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'El documento solicitado no existe.');
  }

  const ctx = await getProductAuthorizationContext(
    principal,
    row.doc.productId,
    row.productOwnerId
  );

  const allowed = canAccessDocument({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: row.productOwnerId,
    productSellerCompanyId: row.productSellerCompanyId,
    uploadedById: row.doc.uploadedById,
    documentType: row.doc.documentType as ProductDocumentType,
    hasPrivateDocsAuth: ctx.hasPrivateDocsAuth,
    hasWarrantyConsultAuth: ctx.hasWarrantyConsultAuth,
    hasAssignedServiceRequest: ctx.hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'DOCUMENT_ACCESS_FORBIDDEN',
      'No tienes autorización para consultar este documento privado.'
    );
  }

  return row;
}

export async function getDocumentAccessUrl(params: {
  principal: AuthenticatedPrincipal;
  documentId: number;
  auditMeta: AuditMeta;
}) {
  const { principal, documentId, auditMeta } = params;
  const { doc } = await loadAndAuthorizeDocument(principal, documentId);

  await db.insert(auditLogs).values({
    actorUserId: principal.userId,
    companyId: principal.companyId,
    action: 'DOCUMENT_ACCESSED',
    entityType: 'product_documents',
    entityId: String(doc.id),
    metadata: { productId: doc.productId, mode: doc.storageProvider },
    ipAddress: auditMeta.ipAddress,
    userAgent: auditMeta.userAgent,
  });

  if (doc.storageProvider === 'GCS') {
    const signedUrl = await privateStorage.getSignedReadUrl(doc.storageKey, 300);
    return {
      mode: 'SIGNED_URL' as const,
      url: signedUrl,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
    };
  }

  return {
    mode: 'DIRECT_API' as const,
    url: `/api/v1/documents/${doc.id}/content`,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
  };
}

export async function readAuthorizedDocumentBuffer(params: {
  principal: AuthenticatedPrincipal;
  documentId: number;
}) {
  const { doc } = await loadAndAuthorizeDocument(params.principal, params.documentId);
  const buffer = await privateStorage.readPrivateObject(doc.storageKey);
  return {
    buffer,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
  };
}

export async function deleteProductDocument(params: {
  principal: AuthenticatedPrincipal;
  documentId: number;
  auditMeta: AuditMeta;
}) {
  const { principal, documentId, auditMeta } = params;

  const [row] = await db
    .select({
      doc: productDocuments,
      productOwnerId: products.ownerId,
    })
    .from(productDocuments)
    .innerJoin(products, eq(productDocuments.productId, products.id))
    .where(eq(productDocuments.id, documentId))
    .limit(1);

  if (!row) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Documento no encontrado.');
  }

  const isAllowed =
    principal.roleCode === 'ADMIN' ||
    row.productOwnerId === principal.userId ||
    row.doc.uploadedById === principal.userId;

  if (!isAllowed) {
    throw new AppError(
      403,
      'DOCUMENT_DELETE_FORBIDDEN',
      'Solo el propietario del producto o quien cargó el archivo puede eliminarlo.'
    );
  }

  await db.transaction(async (tx) => {
    await tx.delete(productDocuments).where(eq(productDocuments.id, documentId));
    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'DOCUMENT_DELETED',
      entityType: 'product_documents',
      entityId: String(documentId),
      metadata: { productId: row.doc.productId, fileName: row.doc.fileName },
      ipAddress: auditMeta.ipAddress,
      userAgent: auditMeta.userAgent,
    });
  });

  await privateStorage.deletePrivateObject(row.doc.storageKey).catch(() => undefined);
  return { deleted: true };
}
