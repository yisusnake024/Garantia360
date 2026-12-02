import express from 'express';
import helmet from 'helmet';
import { apiRateLimiter } from './middlewares/rate-limit.ts';
import { requestContextMiddleware } from './middlewares/request-context.ts';
import { errorHandler } from './middlewares/error-handler.ts';
import { adminRouter } from './modules/admin/admin.routes.ts';
import { analyticsRouter } from './modules/analytics/analytics.routes.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { catalogsRouter } from './modules/catalogs/catalogs.routes.ts';
import { companiesRouter } from './modules/companies/companies.routes.ts';
import { documentsRouter } from './modules/documents/documents.routes.ts';
import { maintenancesRouter } from './modules/maintenances/maintenances.routes.ts';
import { notificationsRouter } from './modules/notifications/notifications.routes.ts';
import { productsRouter } from './modules/products/products.routes.ts';
import { serviceRequestsRouter } from './modules/service-requests/service-requests.routes.ts';
import { warrantiesRouter } from './modules/warranties/warranties.routes.ts';

export function createApiRouter() {
  const api = express.Router();
  api.use(apiRateLimiter);
  api.use('/auth', authRouter);
  api.use('/companies', companiesRouter);
  api.use('/products', productsRouter);
  api.use('/documents', documentsRouter);
  api.use('/warranties', warrantiesRouter);
  api.use('/maintenances', maintenancesRouter);
  api.use('/service-requests', serviceRequestsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/analytics', analyticsRouter);
  api.use('/admin', adminRouter);
  api.use(catalogsRouter);
  return api;
}

export function configureBaseMiddleware(app: express.Express) {
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
      xContentTypeOptions: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(requestContextMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
}

export function attachApiAndErrorHandlers(app: express.Express) {
  app.use('/api/v1', createApiRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        message: 'La ruta solicitada no existe en la API de GARANTÍA360.',
      },
    });
  });
  app.use(errorHandler);
}
