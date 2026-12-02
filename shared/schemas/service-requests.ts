import { z } from 'zod';
import {
  SERVICE_REQUEST_PRIORITIES,
  SERVICE_REQUEST_STATUSES,
  SERVICE_REQUEST_TYPES,
} from '../types/domain.ts';
import { copAmountSchema } from './common.ts';

export const serviceRequestListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
  search: z.string().max(100).optional(),
  status: z.enum(SERVICE_REQUEST_STATUSES).optional(),
  requestType: z.enum(SERVICE_REQUEST_TYPES).optional(),
  priority: z.enum(SERVICE_REQUEST_PRIORITIES).optional(),
  productId: z.coerce.number().int().positive().optional(),
});

export const createServiceRequestSchema = z.object({
  productId: z.coerce.number().int().positive('Selecciona un producto válido'),
  warrantyId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().positive().nullable().optional()
  ),
  serviceCenterId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().positive().nullable().optional()
  ),
  requestType: z.enum(SERVICE_REQUEST_TYPES),
  priority: z.enum(SERVICE_REQUEST_PRIORITIES).default('MEDIA'),
  issueTitle: z
    .string()
    .trim()
    .min(4, 'Resume la falla o solicitud en al menos 4 caracteres')
    .max(160),
  issueDescription: z
    .string()
    .trim()
    .min(10, 'Describe los síntomas o detalle de la falla (mínimo 10 caracteres)')
    .max(2000),
});

export const assignServiceCenterSchema = z.object({
  serviceCenterId: z.coerce
    .number()
    .int()
    .positive('Selecciona un centro de servicio válido'),
});

export const transitionServiceRequestSchema = z.object({
  toStatus: z.enum(SERVICE_REQUEST_STATUSES),
  note: z
    .string()
    .trim()
    .min(4, 'Agrega una nota explicando el cambio de estado')
    .max(1000),
  isPublicToConsumer: z.boolean().default(true),
});

export const repairPartItemSchema = z.object({
  name: z.string().trim().min(2, 'Nombre del repuesto requerido').max(120),
  quantity: z.coerce.number().int().min(1).max(100),
  unitCostCop: copAmountSchema,
});

export const createOrUpdateRepairSchema = z.object({
  diagnosis: z
    .string()
    .trim()
    .min(5, 'Registra el diagnóstico técnico')
    .max(2000),
  workPerformed: z
    .string()
    .trim()
    .min(5, 'Describe el trabajo técnico realizado')
    .max(2000),
  partsReplaced: z.array(repairPartItemSchema).max(30).default([]),
  isCoveredByWarranty: z.boolean().default(false),
  warrantyDecisionReason: z.string().trim().max(500).optional().or(z.literal('')),
  laborCostCop: copAmountSchema.default(0),
  partsCostCop: copAmountSchema.default(0),
  markCompleted: z.boolean().default(false),
});

export type ServiceRequestListQuery = z.infer<typeof serviceRequestListQuerySchema>;
export type CreateServiceRequestInput = z.infer<typeof createServiceRequestSchema>;
export type AssignServiceCenterInput = z.infer<typeof assignServiceCenterSchema>;
export type TransitionServiceRequestInput = z.infer<
  typeof transitionServiceRequestSchema
>;
export type CreateOrUpdateRepairInput = z.infer<typeof createOrUpdateRepairSchema>;
