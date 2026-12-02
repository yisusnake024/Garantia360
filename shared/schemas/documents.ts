import { z } from 'zod';
import { PRODUCT_DOCUMENT_TYPES } from '../types/domain.ts';
import { paginationQuerySchema } from './common.ts';

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/xml',
  'text/xml',
] as const;

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const documentUploadMetaSchema = z.object({
  productId: z.coerce.number().int().positive('Selecciona un producto válido'),
  documentType: z.enum(PRODUCT_DOCUMENT_TYPES),
  serviceRequestId: z.coerce.number().int().positive().optional().nullable(),
  repairId: z.coerce.number().int().positive().optional().nullable(),
});

export type DocumentUploadMetaInput = z.infer<typeof documentUploadMetaSchema>;

export const documentListQuerySchema = paginationQuerySchema.extend({
  productId: z.coerce.number().int().positive().optional(),
  documentType: z.enum(PRODUCT_DOCUMENT_TYPES).optional(),
});

export type DocumentListQuery = z.infer<typeof documentListQuerySchema>;
