import { z } from 'zod';
import {
  colombiaDepartmentSchema,
  colombianPhoneSchema,
  copAmountSchema,
  paginationQuerySchema,
} from './common.ts';
import { PRODUCT_STATUSES } from '../types/domain.ts';

export const AUTHORIZATION_SCOPES = [
  'REGISTRO_VENTA',
  'CONSULTA_GARANTIA',
  'ATENCION_TECNICA',
  'DOCUMENTOS_PRIVADOS',
] as const;

export const productListQuerySchema = paginationQuerySchema.extend({
  categoryId: z.coerce.number().int().positive().optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
});

export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const createConsumerProductSchema = z.object({
  categoryId: z.coerce.number().int().positive('Selecciona una categoría'),
  storeId: z.coerce.number().int().positive().optional().nullable(),
  name: z
    .string()
    .trim()
    .min(2, 'El nombre del producto debe tener al menos 2 caracteres')
    .max(140),
  brand: z.string().trim().min(1, 'Ingresa la marca').max(80),
  model: z.string().trim().min(1, 'Ingresa el modelo o referencia').max(80),
  serialNumber: z.string().trim().max(80).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  invoiceNumber: z.string().trim().max(60).optional().nullable(),
  purchaseDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Ingresa una fecha de compra válida',
  }),
  purchasePriceCop: copAmountSchema,
  notes: z.string().trim().max(500).optional().nullable(),
  createLegalWarranty: z.boolean().default(true),
  warrantyMonths: z.coerce.number().int().min(1).max(120).optional(),
});

export type CreateConsumerProductInput = z.infer<typeof createConsumerProductSchema>;

export const createCommerceSaleProductSchema = z.object({
  consumerIdentifier: z
    .string()
    .trim()
    .min(3, 'Ingresa el correo o número de documento del consumidor')
    .max(120),
  storeId: z.coerce.number().int().positive('Selecciona una sede'),
  categoryId: z.coerce.number().int().positive('Selecciona una categoría'),
  name: z
    .string()
    .trim()
    .min(2, 'El nombre del producto debe tener al menos 2 caracteres')
    .max(140),
  brand: z.string().trim().min(1, 'Ingresa la marca').max(80),
  model: z.string().trim().min(1, 'Ingresa el modelo o referencia').max(80),
  serialNumber: z.string().trim().max(80).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  invoiceNumber: z
    .string()
    .trim()
    .min(2, 'Ingresa el número de factura o documento equivalente')
    .max(60),
  purchaseDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Ingresa una fecha de compra válida',
  }),
  purchasePriceCop: copAmountSchema,
  notes: z.string().trim().max(500).optional().nullable(),
  warrantyMonths: z.coerce.number().int().min(1).max(120).default(12),
});

export type CreateCommerceSaleProductInput = z.infer<
  typeof createCommerceSaleProductSchema
>;

export const updateProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre del producto debe tener al menos 2 caracteres')
    .max(140),
  brand: z.string().trim().min(1, 'Ingresa la marca').max(80),
  model: z.string().trim().min(1, 'Ingresa el modelo').max(80),
  serialNumber: z.string().trim().max(80).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  invoiceNumber: z.string().trim().max(60).optional().nullable(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const createStoreSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Ingresa un código de sede')
    .max(24)
    .regex(/^[a-zA-Z0-9-]+$/, 'Usa solo letras, números y guiones'),
  name: z.string().trim().min(2, 'Ingresa el nombre de la sede').max(120),
  department: colombiaDepartmentSchema,
  city: z.string().trim().min(2, 'Ingresa la ciudad').max(80),
  address: z.string().trim().min(5, 'Ingresa la dirección').max(180),
  phone: colombianPhoneSchema.optional().or(z.literal('')),
  email: z.string().trim().email('Correo inválido').optional().or(z.literal('')),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;

export const createConsumerAuthorizationSchema = z.object({
  companyId: z.coerce.number().int().positive('Selecciona una empresa'),
  productId: z.coerce.number().int().positive().optional().nullable(),
  scope: z.enum(AUTHORIZATION_SCOPES),
});

export type CreateConsumerAuthorizationInput = z.infer<
  typeof createConsumerAuthorizationSchema
>;
