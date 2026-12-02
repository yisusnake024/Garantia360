import { Router } from 'express';
import multer from 'multer';
import { idParamSchema } from '../../../shared/schemas/common.ts';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  documentListQuerySchema,
  documentUploadMetaSchema,
} from '../../../shared/schemas/documents.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../../middlewares/authenticate.ts';
import { AppError, asyncHandler } from '../../middlewares/error-handler.ts';
import { uploadRateLimiter } from '../../middlewares/rate-limit.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  deleteProductDocument,
  getDocumentAccessUrl,
  listDocumentsForPrincipal,
  readAuthorizedDocumentBuffer,
  uploadProductDocument,
} from './documents.service.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCUMENT_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (
      ALLOWED_DOCUMENT_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number]
      )
    ) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          400,
          'INVALID_MIME_TYPE',
          'Formato de archivo no permitido. Usa PDF, JPG, PNG, WebP o XML.'
        )
      );
    }
  },
});

export const documentsRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

documentsRouter.get(
  '/',
  requireAuth,
  validateRequest({ query: documentListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await listDocumentsForPrincipal(
      req.auth!,
      req.query as unknown as {
        page: number;
        pageSize: number;
        search?: string;
        productId?: number;
        documentType?:
          | 'FACTURA'
          | 'CERTIFICADO_GARANTIA'
          | 'MANUAL'
          | 'EVIDENCIA_INGRESO'
          | 'EVIDENCIA_REPARACION'
          | 'ACTA_ENTREGA'
          | 'OTRO';
      }
    );
    res.json(result);
  })
);

documentsRouter.post(
  '/',
  requireAuth,
  uploadRateLimiter,
  upload.single('file'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Debes adjuntar un archivo válido.');
    }

    const parsedMeta = documentUploadMetaSchema.parse(req.body);
    const document = await uploadProductDocument({
      principal: req.auth!,
      metaInput: parsedMeta,
      file: {
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        buffer: req.file.buffer,
      },
      auditMeta: getAuditMeta(req),
    });

    res.status(201).json({ document });
  })
);

documentsRouter.get(
  '/:id/access',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const access = await getDocumentAccessUrl({
      principal: req.auth!,
      documentId: Number(req.params.id),
      auditMeta: getAuditMeta(req),
    });
    res.json(access);
  })
);

documentsRouter.get(
  '/:id/content',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { buffer, fileName, mimeType } = await readAuthorizedDocumentBuffer({
      principal: req.auth!,
      documentId: Number(req.params.id),
    });

    const safeDownloadName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=0, no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeDownloadName}"`
    );
    res.send(buffer);
  })
);

documentsRouter.delete(
  '/:id',
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await deleteProductDocument({
      principal: req.auth!,
      documentId: Number(req.params.id),
      auditMeta: getAuditMeta(req),
    });
    res.json(result);
  })
);
