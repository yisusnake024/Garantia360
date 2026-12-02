import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  companies,
  consumerAuthorizations,
  products,
  serviceCenters,
  stores,
} from '../../../src/db/schema.ts';
import type {
  CreateConsumerAuthorizationInput,
  CreateStoreInput,
} from '../../../shared/schemas/products.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';

export async function listPublicCompanyDirectory() {
  const activeCompanies = await db
    .select({
      id: companies.id,
      nit: companies.nit,
      tradeName: companies.tradeName,
      businessName: companies.businessName,
      companyType: companies.companyType,
      department: companies.department,
      city: companies.city,
      isVerified: companies.isVerified,
    })
    .from(companies)
    .where(eq(companies.status, 'ACTIVA'))
    .orderBy(asc(companies.tradeName));

  const activeStores = await db
    .select({
      id: stores.id,
      companyId: stores.companyId,
      code: stores.code,
      name: stores.name,
      city: stores.city,
      department: stores.department,
    })
    .from(stores)
    .where(eq(stores.isActive, true))
    .orderBy(asc(stores.name));

  const activeCenters = await db
    .select({
      id: serviceCenters.id,
      companyId: serviceCenters.companyId,
      code: serviceCenters.code,
      name: serviceCenters.name,
      city: serviceCenters.city,
      department: serviceCenters.department,
      supportedBrands: serviceCenters.supportedBrands,
      isAuthorized: serviceCenters.isAuthorized,
    })
    .from(serviceCenters)
    .where(eq(serviceCenters.isActive, true))
    .orderBy(asc(serviceCenters.name));

  return activeCompanies.map((company) => ({
    ...company,
    stores: activeStores.filter((s) => s.companyId === company.id),
    serviceCenters: activeCenters.filter((c) => c.companyId === company.id),
  }));
}

export async function listCompanyStores(companyId: number) {
  return db
    .select()
    .from(stores)
    .where(eq(stores.companyId, companyId))
    .orderBy(asc(stores.id));
}

export async function createCompanyStore(params: {
  principal: AuthenticatedPrincipal;
  input: CreateStoreInput;
  meta: { ipAddress?: string; userAgent?: string };
}) {
  const { principal, input, meta } = params;
  if (!principal.companyId) {
    throw new AppError(403, 'COMPANY_REQUIRED', 'No tienes una empresa asociada.');
  }

  const normalizedCode = input.code.toUpperCase();

  const existing = await db
    .select({ id: stores.id })
    .from(stores)
    .where(
      and(eq(stores.companyId, principal.companyId), eq(stores.code, normalizedCode))
    )
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(
      409,
      'STORE_CODE_EXISTS',
      'Ya existe una sede con ese código en tu empresa.'
    );
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(stores)
      .values({
        companyId: principal.companyId!,
        code: normalizedCode,
        name: input.name,
        department: input.department,
        city: input.city,
        address: input.address,
        phone: input.phone || null,
        email: input.email || null,
        isActive: true,
      })
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: principal.companyId,
      action: 'STORE_CREATED',
      entityType: 'stores',
      entityId: String(created.id),
      metadata: { code: created.code, city: created.city },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });
}

export async function listAuthorizationsForPrincipal(principal: AuthenticatedPrincipal) {
  if (principal.roleCode === 'CONSUMIDOR') {
    return db
      .select({
        id: consumerAuthorizations.id,
        scope: consumerAuthorizations.scope,
        status: consumerAuthorizations.status,
        grantedAt: consumerAuthorizations.grantedAt,
        revokedAt: consumerAuthorizations.revokedAt,
        companyId: companies.id,
        companyName: companies.tradeName,
        companyNit: companies.nit,
        productId: products.id,
        productName: products.name,
      })
      .from(consumerAuthorizations)
      .innerJoin(companies, eq(consumerAuthorizations.companyId, companies.id))
      .leftJoin(products, eq(consumerAuthorizations.productId, products.id))
      .where(eq(consumerAuthorizations.consumerId, principal.userId))
      .orderBy(desc(consumerAuthorizations.grantedAt));
  }

  if (principal.roleCode === 'COMERCIO' && principal.companyId) {
    return db
      .select({
        id: consumerAuthorizations.id,
        scope: consumerAuthorizations.scope,
        status: consumerAuthorizations.status,
        grantedAt: consumerAuthorizations.grantedAt,
        revokedAt: consumerAuthorizations.revokedAt,
        consumerId: consumerAuthorizations.consumerId,
        productId: products.id,
        productName: products.name,
      })
      .from(consumerAuthorizations)
      .leftJoin(products, eq(consumerAuthorizations.productId, products.id))
      .where(eq(consumerAuthorizations.companyId, principal.companyId))
      .orderBy(desc(consumerAuthorizations.grantedAt));
  }

  return [];
}

export async function grantConsumerAuthorization(params: {
  principal: AuthenticatedPrincipal;
  input: CreateConsumerAuthorizationInput;
  meta: { ipAddress?: string; userAgent?: string };
}) {
  const { principal, input, meta } = params;

  const [company] = await db
    .select({ id: companies.id, status: companies.status, tradeName: companies.tradeName })
    .from(companies)
    .where(eq(companies.id, input.companyId))
    .limit(1);

  if (!company || company.status !== 'ACTIVA') {
    throw new AppError(
      404,
      'COMPANY_NOT_FOUND',
      'La empresa seleccionada no existe o no está activa.'
    );
  }

  if (input.productId) {
    const [product] = await db
      .select({ id: products.id, ownerId: products.ownerId })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);

    if (!product || product.ownerId !== principal.userId) {
      throw new AppError(
        403,
        'PRODUCT_NOT_OWNED',
        'Solo puedes autorizar acceso sobre productos de tu propiedad.'
      );
    }
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(consumerAuthorizations)
      .values({
        consumerId: principal.userId,
        companyId: input.companyId,
        productId: input.productId ?? null,
        scope: input.scope,
        status: 'ACTIVA',
      })
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: input.companyId,
      action: 'CONSUMER_AUTHORIZATION_GRANTED',
      entityType: 'consumer_authorizations',
      entityId: String(created.id),
      metadata: { scope: input.scope, productId: input.productId ?? null },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });
}

export async function revokeConsumerAuthorization(params: {
  principal: AuthenticatedPrincipal;
  authorizationId: number;
  meta: { ipAddress?: string; userAgent?: string };
}) {
  const { principal, authorizationId, meta } = params;

  const [existing] = await db
    .select()
    .from(consumerAuthorizations)
    .where(eq(consumerAuthorizations.id, authorizationId))
    .limit(1);

  if (!existing || existing.consumerId !== principal.userId) {
    throw new AppError(
      404,
      'AUTHORIZATION_NOT_FOUND',
      'Autorización no encontrada o sin permisos para revocarla.'
    );
  }

  if (existing.status === 'REVOCADA') {
    return existing;
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(consumerAuthorizations)
      .set({
        status: 'REVOCADA',
        revokedAt: new Date(),
      })
      .where(eq(consumerAuthorizations.id, authorizationId))
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId: existing.companyId,
      action: 'CONSUMER_AUTHORIZATION_REVOKED',
      entityType: 'consumer_authorizations',
      entityId: String(updated.id),
      metadata: { scope: existing.scope },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}
