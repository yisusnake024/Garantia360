import { z } from 'zod';
import {
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
} from '../types/domain.ts';
import { copAmountSchema } from './common.ts';

export const maintenanceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
  search: z.string().max(100).optional(),
  productId: z.coerce.number().int().positive().optional(),
  maintenanceType: z.enum(MAINTENANCE_TYPES).optional(),
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  dueFilter: z.enum(['PROXIMO', 'VENCIDO']).optional(),
});

export const createMaintenanceSchema = z.object({
  productId: z.coerce.number().int().positive('Selecciona un producto válido'),
  serviceCenterId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().positive().nullable().optional()
  ),
  maintenanceType: z.enum(MAINTENANCE_TYPES),
  title: z
    .string()
    .trim()
    .min(3, 'Ingresa un título de al menos 3 caracteres')
    .max(140),
  description: z
    .string()
    .trim()
    .min(5, 'Describe el mantenimiento realizado o programado')
    .max(1000),
  performedByName: z
    .string()
    .trim()
    .min(2, 'Indica el técnico, taller o persona responsable')
    .max(120),
  serviceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato YYYY-MM-DD'),
  nextDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato YYYY-MM-DD')
    .optional()
    .or(z.literal('')),
  costCop: copAmountSchema.default(0),
  status: z.enum(MAINTENANCE_STATUSES).default('COMPLETADO'),
});

export const updateMaintenanceSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(5).max(1000).optional(),
  performedByName: z.string().trim().min(2).max(120).optional(),
  serviceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  nextDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  costCop: copAmountSchema.optional(),
  status: z.enum(MAINTENANCE_STATUSES).optional(),
});

export type MaintenanceListQuery = z.infer<typeof maintenanceListQuerySchema>;
export type CreateMaintenanceInput = z.infer<typeof createMaintenanceSchema>;
export type UpdateMaintenanceInput = z.infer<typeof updateMaintenanceSchema>;
