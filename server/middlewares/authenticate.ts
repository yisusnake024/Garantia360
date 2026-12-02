import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { companies, roles, users } from '../../src/db/schema.ts';
import type { RoleCode } from '../../shared/types/domain.ts';
import { AppError } from './error-handler.ts';

export interface AuthenticatedPrincipal {
  firebaseToken: DecodedIdToken;
  userId: number;
  uid: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  companyId: number | null;
  companyStatus: string | null;
  isActive: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedPrincipal;
}

export async function verifyFirebaseTokenOnly(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Se requiere un token de autenticación válido.')
    );
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return next(new AppError(401, 'UNAUTHORIZED', 'El token de autenticación está vacío.'));
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.auth = {
      firebaseToken: decoded,
      userId: 0,
      uid: decoded.uid,
      email: decoded.email || '',
      fullName: decoded.name || decoded.email || 'Usuario',
      roleCode: 'CONSUMIDOR',
      companyId: null,
      companyStatus: null,
      isActive: true,
    };
    return next();
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    return next(new AppError(401, 'INVALID_TOKEN', 'La sesión no es válida o ha expirado.'));
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  await verifyFirebaseTokenOnly(req, res, async (tokenErr?: unknown) => {
    if (tokenErr) {
      return next(tokenErr);
    }
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Sesión no autenticada.'));
    }

    try {
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          companyId: users.companyId,
          isActive: users.isActive,
          roleCode: roles.code,
          companyStatus: companies.status,
        })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .leftJoin(companies, eq(users.companyId, companies.id))
        .where(eq(users.uid, req.auth.uid))
        .limit(1);

      const profile = rows[0];
      if (!profile) {
        return next(
          new AppError(
            403,
            'PROFILE_NOT_SYNCED',
            'Tu cuenta aún no ha completado el registro en GARANTÍA360.'
          )
        );
      }

      if (!profile.isActive) {
        return next(
          new AppError(403, 'USER_DISABLED', 'Tu cuenta se encuentra deshabilitada.')
        );
      }

      req.auth = {
        ...req.auth,
        userId: profile.id,
        email: profile.email,
        fullName: profile.fullName,
        roleCode: profile.roleCode as RoleCode,
        companyId: profile.companyId,
        companyStatus: profile.companyStatus ?? null,
        isActive: profile.isActive,
      };

      return next();
    } catch (dbErr) {
      return next(dbErr);
    }
  });
}
