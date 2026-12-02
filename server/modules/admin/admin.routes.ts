import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  adminAuditQuerySchema,
  createCategorySchema,
  updateCategorySchema,
  updateCompanyStatusSchema,
} from '../../../shared/schemas/admin.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireRole } from '../../middlewares/authorize.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  createCategoryByAdmin,
  listAllCategoriesForAdmin,
  listAllCompaniesForAdmin,
  listGlobalAuditLogs,
  updateCategoryByAdmin,
  updateCompanyStatusByAdmin,
} from './admin.service.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

adminRouter.get(
  '/companies',
  asyncHandler(async (_req, res) => {
    const items = await listAllCompaniesForAdmin();
    res.json({ items });
  })
);

adminRouter.patch(
  '/companies/:id/status',
  validateRequest({ params: idParamSchema, body: updateCompanyStatusSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const company = await updateCompanyStatusByAdmin({
      principal: req.auth!,
      companyId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ company });
  })
);

adminRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const items = await listAllCategoriesForAdmin();
    res.json({ items });
  })
);

adminRouter.post(
  '/categories',
  validateRequest({ body: createCategorySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const category = await createCategoryByAdmin({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ category });
  })
);

adminRouter.patch(
  '/categories/:id',
  validateRequest({ params: idParamSchema, body: updateCategorySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const category = await updateCategoryByAdmin({
      principal: req.auth!,
      categoryId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ category });
  })
);

adminRouter.get(
  '/audit-logs',
  validateRequest({ query: adminAuditQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listGlobalAuditLogs(
      req.query as unknown as {
        page: number;
        pageSize: number;
        action?: string;
        entityType?: string;
      }
    );
    res.json(result);
  })
);
