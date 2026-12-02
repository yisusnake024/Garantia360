import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  companies,
  notifications,
  productCategories,
  serviceCenters,
  stores,
  users,
} from '../../../src/db/schema.ts';
import type {
  AdminAuditQuery,
  CreateCategoryInput,
  UpdateCategoryInput,
  UpdateCompanyStatusInput,
} from '../../../shared/schemas/admin.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';

interface AuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

export async function listAllCompaniesForAdmin() {
  const companyRows = await db
    .select()
    .from(companies)
    .orderBy(desc(companies.createdAt));

  const [storeCounts, centerCounts, userCounts] = await Promise.all([
    db
      .select({
        companyId: stores.companyId,
        count: sql<number>`count(*)::int`,
      })
      .from(stores)
      .groupBy(stores.companyId),
    db
      .select({
        companyId: serviceCenters.companyId,
        count: sql<number>`count(*)::int`,
      })
      .from(serviceCenters)
      .groupBy(serviceCenters.companyId),
    db
      .select({
        companyId: users.companyId,
        count: sql<number>`count(*)::int`,
      })
      .from(users)
      .groupBy(users.companyId),
  ]);

  const storeMap = new Map(storeCounts.map((r) => [r.companyId, r.count]));
  const centerMap = new Map(centerCounts.map((r) => [r.companyId, r.count]));
  const userMap = new Map(userCounts.map((r) => [r.companyId, r.count]));

  return companyRows.map((c) => ({
    ...c,
    storesCount: storeMap.get(c.id) ?? 0,
    serviceCentersCount: centerMap.get(c.id) ?? 0,
    usersCount: userMap.get(c.id) ?? 0,
  }));
}

export async function updateCompanyStatusByAdmin(params: {
  principal: AuthenticatedPrincipal;
  companyId: number;
  input: UpdateCompanyStatusInput;
  meta: AuditMeta;
}) {
  const { principal, companyId, input, meta } = params;

  const [existing] = await db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'COMPANY_NOT_FOUND', 'La empresa no existe.');
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(companies)
      .set({
        status: input.status,
        isVerified: input.isVerified,
        updatedAt: new Date(),
      })
      .where(eq(companies.id, companyId))
      .returning();

    if (input.isVerified) {
      await tx
        .update(serviceCenters)
        .set({ isAuthorized: true, updatedAt: new Date() })
        .where(eq(serviceCenters.companyId, companyId));
    }

    const companyUsers = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.companyId, companyId));

    if (companyUsers.length > 0) {
      await tx.insert(notifications).values(
        companyUsers.map((u) => ({
          userId: u.id,
          channel: 'IN_APP' as const,
          type: 'AUTORIZACION_EMPRESA' as const,
          title: `Estado empresarial actualizado: ${updated.status}`,
          message: `La empresa ${updated.tradeName} pasó a estado ${updated.status}${
            updated.isVerified ? ' (Verificada)' : ''
          }.`,
          sentAt: new Date(),
        }))
      );
    }

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      companyId,
      action: 'ADMIN_COMPANY_STATUS_UPDATED',
      entityType: 'companies',
      entityId: String(companyId),
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        isVerified: updated.isVerified,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}

export async function listAllCategoriesForAdmin() {
  return db
    .select()
    .from(productCategories)
    .orderBy(asc(productCategories.id));
}

export async function createCategoryByAdmin(params: {
  principal: AuthenticatedPrincipal;
  input: CreateCategoryInput;
  meta: AuditMeta;
}) {
  const { principal, input, meta } = params;

  const existing = await db
    .select({ id: productCategories.id })
    .from(productCategories)
    .where(eq(productCategories.slug, input.slug.toLowerCase()))
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(
      409,
      'CATEGORY_SLUG_EXISTS',
      'Ya existe una categoría con ese slug.'
    );
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(productCategories)
      .values({
        name: input.name.trim(),
        slug: input.slug.toLowerCase(),
        description: input.description?.trim() || null,
        defaultWarrantyMonths: input.defaultWarrantyMonths,
        maintenanceIntervalDays: input.maintenanceIntervalDays ?? null,
        isActive: true,
      })
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      action: 'ADMIN_CATEGORY_CREATED',
      entityType: 'product_categories',
      entityId: String(created.id),
      metadata: { name: created.name, slug: created.slug },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });
}

export async function updateCategoryByAdmin(params: {
  principal: AuthenticatedPrincipal;
  categoryId: number;
  input: UpdateCategoryInput;
  meta: AuditMeta;
}) {
  const { principal, categoryId, input, meta } = params;

  const [existing] = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.id, categoryId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada.');
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(productCategories)
      .set({
        name: input.name?.trim() ?? existing.name,
        description:
          input.description !== undefined
            ? input.description.trim() || null
            : existing.description,
        defaultWarrantyMonths:
          input.defaultWarrantyMonths ?? existing.defaultWarrantyMonths,
        maintenanceIntervalDays:
          input.maintenanceIntervalDays !== undefined
            ? input.maintenanceIntervalDays
            : existing.maintenanceIntervalDays,
        isActive: input.isActive ?? existing.isActive,
      })
      .where(eq(productCategories.id, categoryId))
      .returning();

    await tx.insert(auditLogs).values({
      actorUserId: principal.userId,
      action: 'ADMIN_CATEGORY_UPDATED',
      entityType: 'product_categories',
      entityId: String(categoryId),
      metadata: { isActive: updated.isActive },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });
}

export async function listGlobalAuditLogs(query: AdminAuditQuery) {
  const conditions = [];
  if (query.action && query.action.trim().length > 0) {
    conditions.push(eq(auditLogs.action, query.action.trim()));
  }
  if (query.entityType && query.entityType.trim().length > 0) {
    conditions.push(eq(auditLogs.entityType, query.entityType.trim()));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const [[{ total }], items] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(auditLogs)
      .where(whereClause),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        metadata: auditLogs.metadata,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt,
        actorName: users.fullName,
        actorEmail: users.email,
        companyName: companies.tradeName,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .leftJoin(companies, eq(auditLogs.companyId, companies.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
