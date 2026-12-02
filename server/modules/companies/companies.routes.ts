import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  createConsumerAuthorizationSchema,
  createStoreSchema,
} from '../../../shared/schemas/products.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireActiveCompany, requireRole } from '../../middlewares/authorize.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  createCompanyStore,
  grantConsumerAuthorization,
  listAuthorizationsForPrincipal,
  listCompanyStores,
  listPublicCompanyDirectory,
  revokeConsumerAuthorization,
} from './companies.service.ts';

export const companiesRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

companiesRouter.get(
  '/directory',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const items = await listPublicCompanyDirectory();
    res.json({ items });
  })
);

companiesRouter.get(
  '/my-stores',
  requireAuth,
  requireRole('COMERCIO', 'ADMIN'),
  requireActiveCompany,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const companyId = req.auth!.companyId;
    if (!companyId) {
      return res.json({ items: [] });
    }
    const items = await listCompanyStores(companyId);
    return res.json({ items });
  })
);

companiesRouter.post(
  '/my-stores',
  requireAuth,
  requireRole('COMERCIO'),
  requireActiveCompany,
  validateRequest({ body: createStoreSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await createCompanyStore({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ store });
  })
);

companiesRouter.get(
  '/authorizations',
  requireAuth,
  requireRole('CONSUMIDOR', 'COMERCIO'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const items = await listAuthorizationsForPrincipal(req.auth!);
    res.json({ items });
  })
);

companiesRouter.post(
  '/authorizations',
  requireAuth,
  requireRole('CONSUMIDOR'),
  validateRequest({ body: createConsumerAuthorizationSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const authorization = await grantConsumerAuthorization({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ authorization });
  })
);

companiesRouter.patch(
  '/authorizations/:id/revoke',
  requireAuth,
  requireRole('CONSUMIDOR'),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const authorization = await revokeConsumerAuthorization({
      principal: req.auth!,
      authorizationId: Number(req.params.id),
      meta: getAuditMeta(req),
    });
    res.json({ authorization });
  })
);
