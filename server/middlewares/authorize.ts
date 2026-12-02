import type { NextFunction, Response } from 'express';
import type { RoleCode } from '../../shared/types/domain.ts';
import type { AuthenticatedRequest } from './authenticate.ts';
import { AppError } from './error-handler.ts';

export function requireRole(...allowedRoles: RoleCode[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.auth || req.auth.userId === 0) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Autenticación requerida.'));
    }

    if (!allowedRoles.includes(req.auth.roleCode)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN_ROLE',
          'No tienes permisos para ejecutar esta operación.'
        )
      );
    }

    return next();
  };
}

export function requireActiveCompany(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  if (!req.auth || req.auth.userId === 0) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Autenticación requerida.'));
  }

  if (req.auth.roleCode === 'ADMIN') {
    return next();
  }

  if (!req.auth.companyId) {
    return next(
      new AppError(
        403,
        'COMPANY_REQUIRED',
        'Tu usuario debe estar vinculado a una empresa registrada.'
      )
    );
  }

  if (req.auth.companyStatus !== 'ACTIVA') {
    return next(
      new AppError(
        403,
        'COMPANY_NOT_ACTIVE',
        'La empresa aún está pendiente de verificación o fue suspendida.'
      )
    );
  }

  return next();
}
