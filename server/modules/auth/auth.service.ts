import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  auditLogs,
  companies,
  roles,
  serviceCenters,
  stores,
  users,
} from '../../../src/db/schema.ts';
import type { OnboardingInput, UpdateProfileInput } from '../../../shared/schemas/auth.ts';
import { normalizeNit } from '../../../shared/schemas/common.ts';
import type { RoleCode } from '../../../shared/types/domain.ts';
import { AppError } from '../../middlewares/error-handler.ts';
import { env } from '../../config/env.ts';
import { canClaimInitialAdmin, parseSupportedBrands } from './auth.rules.ts';

export interface RequestAuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface HydratedUserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  documentType: string;
  documentNumber: string | null;
  phone: string | null;
  department: string | null;
  city: string | null;
  roleCode: RoleCode;
  roleName: string;
  isActive: boolean;
  acceptedDataPolicyAt: string | null;
  company: {
    id: number;
    nit: string;
    businessName: string;
    tradeName: string;
    companyType: string;
    status: string;
    isVerified: boolean;
    city: string;
    department: string;
  } | null;
  stores: Array<{ id: number; code: string; name: string; city: string }>;
  serviceCenters: Array<{ id: number; code: string; name: string; city: string }>;
}

export async function getUserProfileByUid(
  uid: string
): Promise<HydratedUserProfile | null> {
  const rows = await db
    .select({
      user: users,
      role: roles,
      company: companies,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(companies, eq(users.companyId, companies.id))
    .where(eq(users.uid, uid))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  let companyStores: Array<{ id: number; code: string; name: string; city: string }> = [];
  let companyCenters: Array<{ id: number; code: string; name: string; city: string }> = [];

  if (row.company) {
    companyStores = await db
      .select({
        id: stores.id,
        code: stores.code,
        name: stores.name,
        city: stores.city,
      })
      .from(stores)
      .where(eq(stores.companyId, row.company.id));

    companyCenters = await db
      .select({
        id: serviceCenters.id,
        code: serviceCenters.code,
        name: serviceCenters.name,
        city: serviceCenters.city,
      })
      .from(serviceCenters)
      .where(eq(serviceCenters.companyId, row.company.id));
  }

  return {
    id: row.user.id,
    uid: row.user.uid,
    email: row.user.email,
    fullName: row.user.fullName,
    documentType: row.user.documentType,
    documentNumber: row.user.documentNumber,
    phone: row.user.phone,
    department: row.user.department,
    city: row.user.city,
    roleCode: row.role.code as RoleCode,
    roleName: row.role.name,
    isActive: row.user.isActive,
    acceptedDataPolicyAt: row.user.acceptedDataPolicyAt
      ? row.user.acceptedDataPolicyAt.toISOString()
      : null,
    company: row.company
      ? {
          id: row.company.id,
          nit: row.company.nit,
          businessName: row.company.businessName,
          tradeName: row.company.tradeName,
          companyType: row.company.companyType,
          status: row.company.status,
          isVerified: row.company.isVerified,
          city: row.company.city,
          department: row.company.department,
        }
      : null,
    stores: companyStores,
    serviceCenters: companyCenters,
  };
}

export async function checkCanClaimInitialAdmin(userEmail: string): Promise<boolean> {
  const adminCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(roles.code, 'ADMIN'));

  const existingAdminCount = adminCountRows[0]?.count ?? 0;

  return canClaimInitialAdmin({
    existingAdminCount,
    configuredAdminEmail: env.INITIAL_ADMIN_EMAIL,
    userEmail,
  });
}

export async function completeUserOnboarding(params: {
  uid: string;
  email: string;
  input: OnboardingInput;
  meta: RequestAuditMeta;
}): Promise<HydratedUserProfile> {
  const { uid, email, input, meta } = params;

  if (!email) {
    throw new AppError(
      400,
      'EMAIL_REQUIRED',
      'La cuenta autenticada debe incluir un correo electrónico válido.'
    );
  }

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError(
        409,
        'PROFILE_ALREADY_EXISTS',
        'Tu cuenta ya completó el registro en GARANTÍA360.'
      );
    }

    const roleRows = await tx
      .select()
      .from(roles)
      .where(eq(roles.code, input.roleCode))
      .limit(1);

    const role = roleRows[0];
    if (!role) {
      throw new AppError(500, 'ROLE_NOT_FOUND', 'Rol no configurado en la base de datos.');
    }

    let companyId: number | null = null;

    if (input.roleCode === 'COMERCIO' || input.roleCode === 'CENTRO_SERVICIO') {
      const companyData = input.company!;
      const normalizedNit = normalizeNit(companyData.nit);

      const existingCompany = await tx
        .select({ id: companies.id })
        .from(companies)
        .where(eq(companies.nit, normalizedNit))
        .limit(1);

      if (existingCompany.length > 0) {
        throw new AppError(
          409,
          'COMPANY_NIT_EXISTS',
          'Ya existe una empresa registrada con ese NIT. Solicita vinculación al administrador de tu empresa.'
        );
      }

      const [createdCompany] = await tx
        .insert(companies)
        .values({
          nit: normalizedNit,
          businessName: companyData.businessName,
          tradeName: companyData.tradeName,
          companyType:
            input.roleCode === 'COMERCIO' ? 'COMERCIO' : 'CENTRO_SERVICIO',
          email: companyData.companyEmail,
          phone: companyData.companyPhone,
          department: companyData.companyDepartment,
          city: companyData.companyCity,
          address: companyData.companyAddress,
          isVerified: false,
          status: 'PENDIENTE',
        })
        .returning({ id: companies.id });

      companyId = createdCompany.id;

      if (input.roleCode === 'COMERCIO') {
        await tx.insert(stores).values({
          companyId,
          code: 'SEDE-01',
          name: companyData.branchName,
          department: companyData.companyDepartment,
          city: companyData.companyCity,
          address: companyData.companyAddress,
          phone: companyData.companyPhone,
          email: companyData.companyEmail,
          isActive: true,
        });
      } else {
        await tx.insert(serviceCenters).values({
          companyId,
          code: 'TALLER-01',
          name: companyData.branchName,
          department: companyData.companyDepartment,
          city: companyData.companyCity,
          address: companyData.companyAddress,
          phone: companyData.companyPhone,
          email: companyData.companyEmail,
          supportedBrands: parseSupportedBrands(companyData.supportedBrands),
          serviceHours: companyData.serviceHours || 'Lun-Vie 8:00 a.m. - 5:30 p.m.',
          isAuthorized: false,
          isActive: true,
        });
      }
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        uid,
        email,
        fullName: input.fullName,
        documentType: input.documentType,
        documentNumber: input.documentNumber,
        phone: input.phone,
        department: input.department,
        city: input.city,
        roleId: role.id,
        companyId,
        isActive: true,
        acceptedDataPolicyAt: new Date(),
      })
      .returning({ id: users.id });

    await tx.insert(auditLogs).values({
      actorUserId: createdUser.id,
      companyId,
      action: 'USER_ONBOARDED',
      entityType: 'users',
      entityId: String(createdUser.id),
      metadata: {
        roleCode: input.roleCode,
        documentType: input.documentType,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  const hydrated = await getUserProfileByUid(uid);
  if (!hydrated) {
    throw new AppError(500, 'PROFILE_HYDRATION_FAILED', 'Error al cargar el perfil.');
  }
  return hydrated;
}

export async function claimInitialAdminProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  meta: RequestAuditMeta;
}): Promise<HydratedUserProfile> {
  const { uid, email, fullName, meta } = params;

  const allowed = await checkCanClaimInitialAdmin(email);
  if (!allowed) {
    throw new AppError(
      403,
      'ADMIN_CLAIM_FORBIDDEN',
      'Ya existe un administrador configurado o tu correo no está autorizado.'
    );
  }

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError(
        409,
        'PROFILE_ALREADY_EXISTS',
        'Tu usuario ya tiene un perfil registrado.'
      );
    }

    const [adminRole] = await tx
      .select()
      .from(roles)
      .where(eq(roles.code, 'ADMIN'))
      .limit(1);

    if (!adminRole) {
      throw new AppError(500, 'ROLE_NOT_FOUND', 'Rol ADMIN no encontrado.');
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        uid,
        email,
        fullName,
        documentType: 'CC',
        roleId: adminRole.id,
        isActive: true,
        acceptedDataPolicyAt: new Date(),
      })
      .returning({ id: users.id });

    await tx.insert(auditLogs).values({
      actorUserId: createdUser.id,
      action: 'INITIAL_ADMIN_CLAIMED',
      entityType: 'users',
      entityId: String(createdUser.id),
      metadata: { email },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  const hydrated = await getUserProfileByUid(uid);
  if (!hydrated) {
    throw new AppError(500, 'PROFILE_HYDRATION_FAILED', 'Error al cargar el perfil.');
  }
  return hydrated;
}

export async function updateAuthenticatedProfile(params: {
  userId: number;
  uid: string;
  companyId: number | null;
  input: UpdateProfileInput;
  meta: RequestAuditMeta;
}): Promise<HydratedUserProfile> {
  const { userId, uid, companyId, input, meta } = params;

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        fullName: input.fullName,
        phone: input.phone,
        department: input.department,
        city: input.city,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    await tx.insert(auditLogs).values({
      actorUserId: userId,
      companyId,
      action: 'PROFILE_UPDATED',
      entityType: 'users',
      entityId: String(userId),
      metadata: {
        city: input.city,
        department: input.department,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  const hydrated = await getUserProfileByUid(uid);
  if (!hydrated) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Perfil de usuario no encontrado.');
  }
  return hydrated;
}

export async function listUserRecentAuditEvents(userId: number) {
  return db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(eq(auditLogs.actorUserId, userId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(15);
}
