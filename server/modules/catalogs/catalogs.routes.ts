import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import { productCategories, roles } from '../../../src/db/schema.ts';
import { COLOMBIA_DEPARTMENTS } from '../../../shared/types/domain.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';

export const catalogsRouter = Router();

catalogsRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'garantia360-api',
    timestamp: new Date().toISOString(),
  });
});

catalogsRouter.get(
  '/catalogs/categories',
  asyncHandler(async (_req, res) => {
    try {
      const items = await db
        .select({
          id: productCategories.id,
          name: productCategories.name,
          slug: productCategories.slug,
          description: productCategories.description,
          defaultWarrantyMonths: productCategories.defaultWarrantyMonths,
          maintenanceIntervalDays: productCategories.maintenanceIntervalDays,
        })
        .from(productCategories)
        .where(eq(productCategories.isActive, true))
        .orderBy(asc(productCategories.id));

      res.json({ items });
    } catch (error) {
      console.error('Failed to load product categories:', error);
      throw new Error('No fue posible consultar las categorías de productos.', {
        cause: error,
      });
    }
  })
);

catalogsRouter.get(
  '/catalogs/roles',
  asyncHandler(async (_req, res) => {
    try {
      const items = await db
        .select({
          id: roles.id,
          code: roles.code,
          name: roles.name,
          description: roles.description,
        })
        .from(roles)
        .orderBy(asc(roles.id));

      res.json({ items });
    } catch (error) {
      console.error('Failed to load roles:', error);
      throw new Error('No fue posible consultar los roles del sistema.', {
        cause: error,
      });
    }
  })
);

catalogsRouter.get('/catalogs/departments', (_req, res) => {
  res.json({ items: COLOMBIA_DEPARTMENTS });
});
