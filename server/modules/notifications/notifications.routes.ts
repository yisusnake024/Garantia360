import { Router } from 'express';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import { notificationsQuerySchema } from '../../../shared/schemas/notifications.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  listNotificationsForPrincipal,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './notifications.service.ts';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: notificationsQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listNotificationsForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        unreadOnly: boolean;
      }
    );
    res.json(result);
  })
);

notificationsRouter.patch(
  '/:id/read',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const notification = await markNotificationAsRead(
      req.auth!,
      Number(req.params.id)
    );
    res.json({ notification });
  })
);

notificationsRouter.post(
  '/read-all',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await markAllNotificationsAsRead(req.auth!);
    res.json(result);
  })
);
