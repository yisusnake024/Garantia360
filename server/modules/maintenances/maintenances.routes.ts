import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  createMaintenanceSchema,
  maintenanceListQuerySchema,
  updateMaintenanceSchema,
} from '../../../shared/schemas/maintenances.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireRole } from '../../middlewares/authorize.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  createMaintenanceForPrincipal,
  deleteMaintenanceForPrincipal,
  listMaintenancesForPrincipal,
  updateMaintenanceForPrincipal,
} from './maintenances.service.ts';

export const maintenancesRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

maintenancesRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: maintenanceListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listMaintenancesForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        search?: string;
        productId?: number;
        maintenanceType?: 'PREVENTIVO' | 'CORRECTIVO' | 'INSPECCION';
        status?: 'PROGRAMADO' | 'COMPLETADO' | 'CANCELADO';
        dueFilter?: 'PROXIMO' | 'VENCIDO';
      }
    );
    res.json(result);
  })
);

maintenancesRouter.post(
  '/',
  requireAuth,
  requireRole('CONSUMIDOR', 'CENTRO_SERVICIO', 'ADMIN'),
  validateRequest({ body: createMaintenanceSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const maintenance = await createMaintenanceForPrincipal({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ maintenance });
  })
);

maintenancesRouter.patch(
  '/:id',
  requireAuth,
  requireRole('CONSUMIDOR', 'CENTRO_SERVICIO', 'ADMIN'),
  validateRequest({ params: idParamSchema, body: updateMaintenanceSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const maintenance = await updateMaintenanceForPrincipal({
      principal: req.auth!,
      maintenanceId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ maintenance });
  })
);

maintenancesRouter.delete(
  '/:id',
  requireAuth,
  requireRole('CONSUMIDOR', 'ADMIN'),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await deleteMaintenanceForPrincipal({
      principal: req.auth!,
      maintenanceId: Number(req.params.id),
      meta: getAuditMeta(req),
    });
    res.json(result);
  })
);
