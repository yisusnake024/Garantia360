import { z } from 'zod';
import { COMPANY_STATUSES } from '../types/domain.ts';
import { paginationQuerySchema } from './common.ts';

export const updateCompanyStatusSchema = z.object({
  status: z.enum(COMPANY_STATUSES),
  isVerified: z.boolean(),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(3, 'Nombre mínimo 3 caracteres').max(80),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Usa minúsculas, números y guiones'),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  defaultWarrantyMonths: z.coerce.number().int().min(1).max(120).default(12),
  maintenanceIntervalDays: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(15).max(1825).nullable().optional()
  ),
});

export const updateCategorySchema = createCategorySchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const adminAuditQuerySchema = paginationQuerySchema.extend({
  action: z.string().max(80).optional(),
  entityType: z.string().max(80).optional(),
});

export type UpdateCompanyStatusInput = z.infer<typeof updateCompanyStatusSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type AdminAuditQuery = z.infer<typeof adminAuditQuerySchema>;
