import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  assignServiceCenterSchema,
  createOrUpdateRepairSchema,
  createServiceRequestSchema,
  serviceRequestListQuerySchema,
  transitionServiceRequestSchema,
} from '../../../shared/schemas/service-requests.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireRole } from '../../middlewares/authorize.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  assignServiceCenterToRequest,
  createServiceRequestForPrincipal,
  getServiceRequestDetailForPrincipal,
  listServiceRequestsForPrincipal,
  recordOrUpdateRepair,
  transitionServiceRequestStatus,
} from './service-requests.service.ts';

export const serviceRequestsRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

serviceRequestsRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: serviceRequestListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listServiceRequestsForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        search?: string;
        status?:
          | 'RADICADA'
          | 'EN_REVISION'
          | 'DIAGNOSTICADA'
          | 'EN_REPARACION'
          | 'LISTA_PARA_ENTREGA'
          | 'CERRADA'
          | 'RECHAZADA'
          | 'CANCELADA';
        requestType?: 'GARANTIA' | 'REPARACION_PAGA' | 'DIAGNOSTICO';
        priority?: 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';
        productId?: number;
      }
    );
    res.json(result);
  })
);

serviceRequestsRouter.get(
  '/:id',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const detail = await getServiceRequestDetailForPrincipal(
      req.auth!,
      Number(req.params.id)
    );
    res.json(detail);
  })
);

serviceRequestsRouter.post(
  '/',
  requireAuth,
  requireRole('CONSUMIDOR', 'ADMIN'),
  validateRequest({ body: createServiceRequestSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const serviceRequest = await createServiceRequestForPrincipal({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ serviceRequest });
  })
);

serviceRequestsRouter.patch(
  '/:id/assign',
  requireAuth,
  requireRole('CONSUMIDOR', 'COMERCIO', 'ADMIN'),
  validateRequest({ params: idParamSchema, body: assignServiceCenterSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const serviceRequest = await assignServiceCenterToRequest({
      principal: req.auth!,
      serviceRequestId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ serviceRequest });
  })
);

serviceRequestsRouter.post(
  '/:id/transition',
  requireAuth,
  validateRequest({
    params: idParamSchema,
    body: transitionServiceRequestSchema,
  }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const serviceRequest = await transitionServiceRequestStatus({
      principal: req.auth!,
      serviceRequestId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ serviceRequest });
  })
);

serviceRequestsRouter.post(
  '/:id/repairs',
  requireAuth,
  requireRole('CENTRO_SERVICIO', 'ADMIN'),
  validateRequest({
    params: idParamSchema,
    body: createOrUpdateRepairSchema,
  }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const repair = await recordOrUpdateRepair({
      principal: req.auth!,
      serviceRequestId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ repair });
  })
);
