import { Router } from 'express';
import multer from 'multer';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  createCommerceSaleProductSchema,
  createConsumerProductSchema,
  productListQuerySchema,
  updateProductSchema,
} from '../../../shared/schemas/products.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { requireActiveCompany, requireRole } from '../../middlewares/authorize.ts';
import { AppError, asyncHandler } from '../../middlewares/error-handler.ts';
import { uploadRateLimiter } from '../../middlewares/rate-limit.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  ALLOWED_PRODUCT_VISION_MIME_TYPES,
  MAX_VISION_IMAGE_BYTES,
} from './product-vision.rules.ts';
import { analyzeProductImageWithAi } from './product-vision.service.ts';
import {
  createCommerceSaleProduct,
  createConsumerProduct,
  getProductDetailForPrincipal,
  listProductsForPrincipal,
  updateProductForPrincipal,
} from './products.service.ts';

const visionUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VISION_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (
      ALLOWED_PRODUCT_VISION_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_PRODUCT_VISION_MIME_TYPES)[number]
      )
    ) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          400,
          'INVALID_IMAGE_MIME_TYPE',
          'Formato no permitido para análisis visual. Usa JPG, PNG o WebP.'
        )
      );
    }
  },
});

export const productsRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

productsRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: productListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listProductsForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        search?: string;
        categoryId?: number;
        status?: 'ACTIVO' | 'EN_SERVICIO' | 'TRANSFERIDO' | 'DADO_DE_BAJA';
      }
    );
    res.json(result);
  })
);

productsRouter.get(
  '/:id',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const detail = await getProductDetailForPrincipal(
      req.auth!,
      Number(req.params.id)
    );
    res.json(detail);
  })
);

productsRouter.post(
  '/analyze-image',
  requireAuth,
  requireRole('CONSUMIDOR', 'COMERCIO', 'ADMIN'),
  uploadRateLimiter,
  visionUpload.single('image'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      throw new AppError(
        400,
        'IMAGE_REQUIRED',
        'Debes capturar o subir una fotografía en formato JPG, PNG o WebP.'
      );
    }

    const analysis = await analyzeProductImageWithAi({
      principal: req.auth!,
      file: {
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        buffer: req.file.buffer,
      },
      auditMeta: getAuditMeta(req),
    });

    res.json({ analysis });
  })
);

productsRouter.post(
  '/',
  requireAuth,
  requireRole('CONSUMIDOR'),
  validateRequest({ body: createConsumerProductSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const product = await createConsumerProduct({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ product });
  })
);

productsRouter.post(
  '/store-sale',
  requireAuth,
  requireRole('COMERCIO'),
  requireActiveCompany,
  validateRequest({ body: createCommerceSaleProductSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const product = await createCommerceSaleProduct({
      principal: req.auth!,
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.status(201).json({ product });
  })
);

productsRouter.patch(
  '/:id',
  requireAuth,
  requireRole('CONSUMIDOR', 'ADMIN'),
  validateRequest({ params: idParamSchema, body: updateProductSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const product = await updateProductForPrincipal({
      principal: req.auth!,
      productId: Number(req.params.id),
      input: req.body,
      meta: getAuditMeta(req),
    });
    res.json({ product });
  })
);
