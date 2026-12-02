import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  createWarrantySchema,
  extendWarrantyRepairSchema,
  updateWarrantySchema,
  warrantyListQuerySchema,
} from '../../../shared/schemas/warranties.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireRole } from '../../middlewares/authorize.ts';
import { AppError, asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  createWarrantyForPrincipal,
  extendWarrantyByRepair,
  getWarrantyDetailForPrincipal,
  listWarrantiesForPrincipal,
  updateWarrantyForPrincipal,
} from './warranties.service.ts';

export const warrantiesRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

warrantiesRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: warrantyListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listWarrantiesForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        search?: string;
        status?:
          | 'VIGENTE'
          | 'POR_VENCER'
          | 'SUSPENDIDA_EN_REPARACION'
          | 'VENCIDA'
          | 'ANULADA';
        warrantyType?: 'LEGAL' | 'FABRICANTE' | 'EXTENDIDA';
        productId?: number;
        expiringWithinDays?: number;
      }
    );
    res.json(result);
  })
);

warrantiesRouter.get(
  '/:id',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const detail = await getWarrantyDetailForPrincipal(
      req.auth!,
      Number(req.params.id)
    );
    res.json(detail);
  })
);

warrantiesRouter.post(
  '/',
  requireAuth,
  requireRole('CONSUMIDOR', 'COMERCIO', 'ADMIN'),
  validateRequest({ body: createWarrantySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (
      req.auth!.roleCode === 'COMERCIO' &&
      (!req.auth!.companyId || req.auth!.companyStatus !== 'ACTIVA')
    ) {
      throw new AppError(
        403,
        'COMPANY_NOT_ACTIVE',
        'Tu comercio debe estar en estado ACTIVA para emitir garantías.'
      );
    }

    const warranty = await createWarrantyForPrincipal({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ warranty });
  })
);

warrantiesRouter.patch(
  '/:id',
  requireAuth,
  validateRequest({ params: idParamSchema, body: updateWarrantySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const warranty = await updateWarrantyForPrincipal({
      principal: req.auth!,
      warrantyId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ warranty });
  })
);

warrantiesRouter.post(
  '/:id/extend-repair',
  requireAuth,
  validateRequest({ params: idParamSchema, body: extendWarrantyRepairSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const warranty = await extendWarrantyByRepair({
      principal: req.auth!,
      warrantyId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ warranty });
  })
);
