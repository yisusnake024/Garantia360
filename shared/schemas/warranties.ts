import { z } from 'zod';
import { WARRANTY_STATUSES, WARRANTY_TYPES } from '../types/domain.ts';

export const warrantyListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
  search: z.string().max(100).optional(),
  status: z.enum(WARRANTY_STATUSES).optional(),
  warrantyType: z.enum(WARRANTY_TYPES).optional(),
  productId: z.coerce.number().int().positive().optional(),
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
});

export const createWarrantySchema = z.object({
  productId: z.coerce.number().int().positive('Selecciona un producto válido'),
  warrantyType: z.enum(WARRANTY_TYPES),
  providerName: z
    .string()
    .trim()
    .min(2, 'Ingresa el responsable o aseguradora de la garantía')
    .max(120),
  certificateNumber: z.string().trim().max(80).optional().or(z.literal('')),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato YYYY-MM-DD'),
  durationMonths: z.coerce
    .number()
    .int()
    .min(1, 'Mínimo 1 mes')
    .max(120, 'Máximo 120 meses'),
  coverageTerms: z
    .string()
    .trim()
    .min(5, 'Describe los términos de cobertura')
    .max(1000),
  exclusions: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const updateWarrantySchema = z.object({
  providerName: z.string().trim().min(2).max(120).optional(),
  certificateNumber: z.string().trim().max(80).optional().or(z.literal('')),
  coverageTerms: z.string().trim().min(5).max(1000).optional(),
  exclusions: z.string().trim().max(1000).optional().or(z.literal('')),
  status: z
    .enum(['VIGENTE', 'SUSPENDIDA_EN_REPARACION', 'ANULADA'])
    .optional(),
});

export const extendWarrantyRepairSchema = z.object({
  extraDays: z.coerce
    .number()
    .int()
    .min(1, 'Debes sumar al menos 1 día')
    .max(365, 'Máximo 365 días por extensión'),
  reason: z
    .string()
    .trim()
    .min(5, 'Indica el motivo o número de orden de reparación')
    .max(300),
  resumeWarranty: z.boolean().default(true),
});

export type WarrantyListQuery = z.infer<typeof warrantyListQuerySchema>;
export type CreateWarrantyInput = z.infer<typeof createWarrantySchema>;
export type UpdateWarrantyInput = z.infer<typeof updateWarrantySchema>;
export type ExtendWarrantyRepairInput = z.infer<typeof extendWarrantyRepairSchema>;
