import { z } from 'zod';
import {
  COLOMBIA_DEPARTMENTS,
  COMPANY_TYPES,
  DOCUMENT_ID_TYPES,
  ROLE_CODES,
} from '../types/domain.ts';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('El identificador debe ser un entero positivo'),
});

/**
 * Validación de NIT colombiano (9 dígitos + dígito de verificación opcional con guion)
 */
export const colombianNitSchema = z
  .string()
  .trim()
  .regex(/^\d{9}(-\d{1})?$/, 'El NIT debe tener 9 dígitos (ej. 900123456-7)');

/**
 * Validación de número de documento colombiano (CC, CE, Pasaporte, NIT)
 */
export const colombianDocumentNumberSchema = z
  .string()
  .trim()
  .min(5, 'El número de documento debe tener al menos 5 caracteres')
  .max(20, 'El número de documento no puede superar 20 caracteres')
  .regex(/^[a-zA-Z0-9-]+$/, 'Solo se permiten caracteres alfanuméricos y guiones');

/**
 * Teléfono colombiano (celular 10 dígitos iniciando en 3 o indicativo fijo)
 */
export const colombianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+?57)?3\d{9}$|^\d{7,10}$/, 'Ingresa un teléfono colombiano válido');

/**
 * Valor monetario entero en pesos colombianos (COP)
 */
export const copAmountSchema = z.coerce
  .number()
  .int('El valor en COP debe ser un número entero')
  .min(0, 'El valor no puede ser negativo')
  .max(10_000_000_000, 'El valor excede el límite permitido');

export const roleCodeSchema = z.enum(ROLE_CODES);
export const documentIdTypeSchema = z.enum(DOCUMENT_ID_TYPES);
export const companyTypeSchema = z.enum(COMPANY_TYPES);
export const colombiaDepartmentSchema = z.enum(COLOMBIA_DEPARTMENTS);

export function formatCop(amountCop: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amountCop);
}

export function normalizeNit(nit: string): string {
  return nit.replace(/\s+/g, '').trim();
}
