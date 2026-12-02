import { Router } from 'express';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { getDashboardAnalyticsForPrincipal } from './analytics.service.ts';

export const analyticsRouter = Router();

analyticsRouter.get(
  '/dashboard',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = await getDashboardAnalyticsForPrincipal(req.auth!);
    res.json(data);
  })
);
