import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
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
  roles,
  serviceRequests,
  stores,
  users,
  warranties,
} from '../../../src/db/schema.ts';
import type {
  CreateCommerceSaleProductInput,
  CreateConsumerProductInput,
  ProductListQuery,
  UpdateProductInput,
} from '../../../shared/schemas/products.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import {
  addMonthsToDate,
  canAccessProduct,
  normalizeSerialNumber,
} from './products.rules.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

export async function listProductsForPrincipal(
  principal: AuthenticatedPrincipal,
  query: ProductListQuery
) {
  const conditions = [];

  if (principal.roleCode === 'CONSUMIDOR') {
    conditions.push(eq(products.ownerId, principal.userId));
  } else if (principal.roleCode === 'COMERCIO') {
    if (!principal.companyId) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    conditions.push(eq(products.sellerCompanyId, principal.companyId));
    // Solo mostrar productos cuyos consumidores mantienen autorización activa con el comercio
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
    conditions.push(inArray(products.id, productIds));
  }

  if (query.categoryId) {
    conditions.push(eq(products.categoryId, query.categoryId));
  }
  if (query.status) {
    conditions.push(eq(products.status, query.status));
  }
  if (query.search && query.search.trim().length > 0) {
    const term = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(products.name, term),
        ilike(products.brand, term),
        ilike(products.model, term),
        ilike(products.serialNumber, term),
        ilike(products.invoiceNumber, term)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(products)
    .where(whereClause);

  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      brand: products.brand,
      model: products.model,
      serialNumber: products.serialNumber,
      invoiceNumber: products.invoiceNumber,
      purchaseDate: products.purchaseDate,
      purchasePriceCop: products.purchasePriceCop,
      status: products.status,
      createdAt: products.createdAt,
      categoryId: productCategories.id,
      categoryName: productCategories.name,
      storeName: stores.name,
      sellerCompanyName: companies.tradeName,
    })
    .from(products)
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .leftJoin(stores, eq(products.storeId, stores.id))
    .leftJoin(companies, eq(products.sellerCompanyId, companies.id))
    .where(whereClause)
    .orderBy(desc(products.createdAt))
    .limit(query.pageSize)
    .offset(offset);

  return {
    items: rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getProductDetailForPrincipal(
  principal: AuthenticatedPrincipal,
  productId: number
) {
  const [productRow] = await db
    .select({
      product: products,
      category: productCategories,
      store: stores,
      sellerCompany: companies,
      owner: {
        id: users.id,
        fullName: users.fullName,
        city: users.city,
        department: users.department,
      },
    })
    .from(products)
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .innerJoin(users, eq(products.ownerId, users.id))
    .leftJoin(stores, eq(products.storeId, stores.id))
    .leftJoin(companies, eq(products.sellerCompanyId, companies.id))
    .where(eq(products.id, productId))
    .limit(1);

  if (!productRow) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto solicitado no existe.');
  }

  let hasActiveCommerceAuthorization = false;
  if (principal.roleCode === 'COMERCIO' && principal.companyId) {
    const authRows = await db
      .select({ id: consumerAuthorizations.id })
      .from(consumerAuthorizations)
      .where(
        and(
          eq(consumerAuthorizations.consumerId, productRow.product.ownerId),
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

  const allowed = canAccessProduct({
    roleCode: principal.roleCode,
    userId: principal.userId,
    companyId: principal.companyId,
    productOwnerId: productRow.product.ownerId,
    productSellerCompanyId: productRow.product.sellerCompanyId,
    hasActiveCommerceAuthorization,
    hasAssignedServiceRequest,
  });

  if (!allowed) {
    throw new AppError(
      403,
      'PRODUCT_FORBIDDEN',
      'No tienes autorización para consultar este producto.'
    );
  }

  const [productWarranties, historyEvents, docsCount] = await Promise.all([
    db
      .select()
      .from(warranties)
      .where(eq(warranties.productId, productId))
      .orderBy(desc(warranties.effectiveEndDate)),
    db
      .select({
        id: productHistoryEvents.id,
        eventType: productHistoryEvents.eventType,
        title: productHistoryEvents.title,
        summary: productHistoryEvents.summary,
        occurredAt: productHistoryEvents.occurredAt,
        actorName: users.fullName,
      })
      .from(productHistoryEvents)
      .innerJoin(users, eq(productHistoryEvents.actorUserId, users.id))
      .where(eq(productHistoryEvents.productId, productId))
      .orderBy(desc(productHistoryEvents.occurredAt)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(productDocuments)
      .where(eq(productDocuments.productId, productId)),
  ]);

  return {
    product: productRow.product,
    category: productRow.category,
    store: productRow.store,
    sellerCompany: productRow.sellerCompany
      ? {
          id: productRow.sellerCompany.id,
          tradeName: productRow.sellerCompany.tradeName,
          nit: productRow.sellerCompany.nit,
        }
      : null,
    owner: productRow.owner,
    warranties: productWarranties,
    historyEvents,
    documentsCount: docsCount[0]?.count ?? 0,
  };
}

export async function createConsumerProduct(params: {
  principal: AuthenticatedPrincipal;
  input: CreateConsumerProductInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;

  const [category] = await db
    .select()
    .from(productCategories)
    .where(
      and(
        eq(productCategories.id, input.categoryId),
        eq(productCategories.isActive, true)
      )
    )
    .limit(1);

  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría de producto inválida.');
  }

  let sellerCompanyId: number | null = null;
  let storeId: number | null = null;
  let providerName = input.brand;

  if (input.storeId) {
    const [store] = await db
      .select({
        id: stores.id,
        companyId: stores.companyId,
        name: stores.name,
        companyTradeName: companies.tradeName,
      })
      .from(stores)
      .innerJoin(companies, eq(stores.companyId, companies.id))
      .where(
        and(
          eq(stores.id, input.storeId),
          eq(stores.isActive, true),
          eq(companies.status, 'ACTIVA')
        )
      )
      .limit(1);

    if (!store) {
      throw new AppError(404, 'STORE_NOT_FOUND', 'La tienda seleccionada no existe.');
    }
    storeId = store.id;
    sellerCompanyId = store.companyId;
    providerName = store.companyTradeName;
  }

  const normalizedSerial = normalizeSerialNumber(input.serialNumber);
  if (normalizedSerial) {
    const duplicate = await db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.ownerId, principal.userId),
          eq(products.brand, input.brand.trim()),
          eq(products.serialNumber, normalizedSerial)
        )
      )
      .limit(1);

    if (duplicate.length > 0) {
      throw new AppError(
        409,
        'DUPLICATE_PRODUCT_SERIAL',
        'Ya tienes registrado un producto de esa marca con el mismo número de serie.'
      );
    }
  }

  const purchaseDate = new Date(input.purchaseDate);

  return db.transaction(async (tx) => {
    const [createdProduct] = await tx
      .insert(products)
      .values({
        ownerId: principal.userId,
        categoryId: category.id,
        storeId,
        sellerCompanyId,
        registeredByUserId: principal.userId,
        name: input.name,
        brand: input.brand,
        model: input.model,
        serialNumber: normalizedSerial,
        sku: input.sku?.trim() || null,
        invoiceNumber: input.invoiceNumber?.trim() || null,
        purchaseDate,
        purchasePriceCop: input.purchasePriceCop,
        status: 'ACTIVO',
        notes: input.notes?.trim() || null,
      })
      .returning();

    if (input.createLegalWarranty) {
      const months = input.warrantyMonths ?? category.defaultWarrantyMonths;
      const endDate = addMonthsToDate(purchaseDate, months);
      const now = new Date();
      const status = endDate < now ? 'VENCIDA' : 'VIGENTE';

      const [createdWarranty] = await tx
        .insert(warranties)
        .values({
          productId: createdProduct.id,
          issuerCompanyId: sellerCompanyId,
          warrantyType: 'LEGAL',
          providerName,
          startDate: purchaseDate,
          originalEndDate: endDate,
          extendedDaysByRepair: 0,
          effectiveEndDate: endDate,
          status,
          coverageTerms: `Garantía legal de ${months} meses por idoneidad, calidad y seguridad del producto (Ley 1480 de 2011).`,
        })
        .returning();

      await tx.insert(productHistoryEvents).values({
        productId: createdProduct.id,
        actorUserId: principal.userId,
        eventType: 'GARANTIA_ACTIVADA',
        title: 'Garantía base registrada',
        summary: `Cobertura ${createdWarranty.warrantyType} por ${months} meses con ${providerName}.`,
        referenceType: 'warranties',
        referenceId: createdWarranty.id,
        occurredAt: purchaseDate,
      });
    }

    await tx.insert(productHistoryEvents).values({
      productId: createdProduct.id,
      actorUserId: principal.userId,
      eventType: 'REGISTRO',
      title: 'Producto registrado por consumidor',
      summary: `${createdProduct.name} (${createdProduct.brand} ${createdProduct.model}) ingresado al portafolio.`,
      referenceType: 'products',
      referenceId: createdProduct.id,
    });

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: sellerCompanyId,
      action: 'PRODUCT_CREATED_CONSUMER',
      entityType: 'products',
      entityId: String(createdProduct.id),
      metadata: {
        brand: createdProduct.brand,
        categoryId: category.id,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return createdProduct;
  });
}

export async function createCommerceSaleProduct(params: {
  principal: AuthenticatedPrincipal;
  input: CreateCommerceSaleProductInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;
  if (!principal.companyId) {
    throw new AppError(403, 'COMPANY_REQUIRED', 'Debes pertenecer a un comercio.');
  }

  const [store] = await db
    .select({
      id: stores.id,
      name: stores.name,
      companyId: stores.companyId,
      companyTradeName: companies.tradeName,
    })
    .from(stores)
    .innerJoin(companies, eq(stores.companyId, companies.id))
    .where(
      and(
        eq(stores.id, input.storeId),
        eq(stores.companyId, principal.companyId),
        eq(stores.isActive, true)
      )
    )
    .limit(1);

  if (!store) {
    throw new AppError(
      403,
      'STORE_FORBIDDEN',
      'La sede seleccionada no pertenece a tu empresa o no está activa.'
    );
  }

  const [category] = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.id, input.categoryId))
    .limit(1);

  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría inválida.');
  }

  const identifier = input.consumerIdentifier.trim();
  const [consumer] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleCode: roles.code,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(
      or(eq(users.email, identifier), eq(users.documentNumber, identifier))!
    )
    .limit(1);

  if (!consumer || consumer.roleCode !== 'CONSUMIDOR') {
    throw new AppError(
      404,
      'CONSUMER_NOT_FOUND',
      'No se encontró un consumidor registrado con ese correo o documento.'
    );
  }

  const activeAuth = await db
    .select({ id: consumerAuthorizations.id })
    .from(consumerAuthorizations)
    .where(
      and(
        eq(consumerAuthorizations.consumerId, consumer.id),
        eq(consumerAuthorizations.companyId, principal.companyId),
        eq(consumerAuthorizations.status, 'ACTIVA'),
        inArray(consumerAuthorizations.scope, ['REGISTRO_VENTA', 'CONSULTA_GARANTIA'])
      )
    )
    .limit(1);

  if (activeAuth.length === 0) {
    throw new AppError(
      403,
      'CONSUMER_AUTHORIZATION_REQUIRED',
      'El consumidor aún no ha autorizado a tu comercio para registrar ventas a su nombre (Ley 1581 de 2012).'
    );
  }

  const normalizedSerial = normalizeSerialNumber(input.serialNumber);
  const purchaseDate = new Date(input.purchaseDate);

  return db.transaction(async (tx) => {
    const [createdProduct] = await tx
      .insert(products)
      .values({
        ownerId: consumer.id,
        categoryId: category.id,
        storeId: store.id,
        sellerCompanyId: principal.companyId!,
        registeredByUserId: principal.userId,
        name: input.name,
        brand: input.brand,
        model: input.model,
        serialNumber: normalizedSerial,
        sku: input.sku?.trim() || null,
        invoiceNumber: input.invoiceNumber.trim(),
        purchaseDate,
        purchasePriceCop: input.purchasePriceCop,
        status: 'ACTIVO',
        notes: input.notes?.trim() || null,
      })
      .returning();

    const endDate = addMonthsToDate(purchaseDate, input.warrantyMonths);
    const status = endDate < new Date() ? 'VENCIDA' : 'VIGENTE';

    const [createdWarranty] = await tx
      .insert(warranties)
      .values({
        productId: createdProduct.id,
        issuerCompanyId: principal.companyId!,
        warrantyType: 'LEGAL',
        providerName: store.companyTradeName,
        startDate: purchaseDate,
        originalEndDate: endDate,
        extendedDaysByRepair: 0,
        effectiveEndDate: endDate,
        status,
        coverageTerms: `Garantía emitida por ${store.companyTradeName} (${store.name}) por ${input.warrantyMonths} meses.`,
      })
      .returning();

    await tx.insert(productHistoryEvents).values([
      {
        productId: createdProduct.id,
        actorUserId: principal.userId,
        eventType: 'REGISTRO',
        title: `Venta registrada por ${store.companyTradeName}`,
        summary: `Factura ${createdProduct.invoiceNumber} emitida en sede ${store.name}.`,
        referenceType: 'products',
        referenceId: createdProduct.id,
        occurredAt: purchaseDate,
      },
      {
        productId: createdProduct.id,
        actorUserId: principal.userId,
        eventType: 'GARANTIA_ACTIVADA',
        title: 'Garantía comercial activada',
        summary: `Vigencia de ${input.warrantyMonths} meses asociada al producto.`,
        referenceType: 'warranties',
        referenceId: createdWarranty.id,
        occurredAt: purchaseDate,
      },
    ]);

    await tx.insert(notifications).values({
      userId: consumer.id,
      productId: createdProduct.id,
      channel: 'IN_APP',
      type: 'SISTEMA',
      title: `Nuevo producto registrado por ${store.companyTradeName}`,
      message: `${createdProduct.name} (${createdProduct.brand} ${createdProduct.model}) fue asociado a tu cuenta con factura ${createdProduct.invoiceNumber}.`,
      sentAt: new Date(),
    });

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'PRODUCT_SALE_REGISTERED_COMMERCE',
      entityType: 'products',
      entityId: String(createdProduct.id),
      metadata: {
        consumerId: consumer.id,
        storeId: store.id,
        invoiceNumber: createdProduct.invoiceNumber,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return createdProduct;
  });
}

export async function updateProductForPrincipal(params: {
  principal: AuthenticatedPrincipal;
  productId: number;
  input: UpdateProductInput;
  meta: AuditMeta;
}) {
  const { principal, productId, input, meta } = params;

  const [existing] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe.');
  }

  if (principal.roleCode !== 'ADMIN' && existing.ownerId !== principal.userId) {
    throw new AppError(
      403,
      'PRODUCT_UPDATE_FORBIDDEN',
      'Solo el propietario del producto puede modificar esta ficha.'
    );
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(products)
      .set({
        name: input.name,
        brand: input.brand,
        model: input.model,
        serialNumber: normalizeSerialNumber(input.serialNumber),
        sku: input.sku?.trim() || null,
        invoiceNumber: input.invoiceNumber?.trim() || null,
        status: input.status ?? existing.status,
        notes: input.notes?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(products.id, productId))
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'PRODUCT_UPDATED',
      entityType: 'products',
      entityId: String(productId),
      metadata: { status: updated.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}
