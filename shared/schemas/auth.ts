import { z } from 'zod';
import {
  colombiaDepartmentSchema,
  colombianDocumentNumberSchema,
  colombianNitSchema,
  colombianPhoneSchema,
  documentIdTypeSchema,
} from './common.ts';

export const ONBOARDING_ROLE_CODES = [
  'CONSUMIDOR',
  'COMERCIO',
  'CENTRO_SERVICIO',
] as const;

export const onboardingCompanySchema = z.object({
  nit: colombianNitSchema,
  businessName: z
    .string()
    .trim()
    .min(3, 'La razón social debe tener al menos 3 caracteres')
    .max(160),
  tradeName: z
    .string()
    .trim()
    .min(2, 'El nombre comercial debe tener al menos 2 caracteres')
    .max(120),
  companyEmail: z.string().trim().email('Ingresa un correo empresarial válido'),
  companyPhone: colombianPhoneSchema,
  companyDepartment: colombiaDepartmentSchema,
  companyCity: z.string().trim().min(2, 'Ingresa la ciudad').max(80),
  companyAddress: z.string().trim().min(5, 'Ingresa la dirección física').max(180),
  branchName: z
    .string()
    .trim()
    .min(2, 'Ingresa el nombre de la sede principal')
    .max(120),
  supportedBrands: z.string().trim().max(300).optional(),
  serviceHours: z.string().trim().max(120).optional(),
});

export const onboardingSchema = z
  .object({
    roleCode: z.enum(ONBOARDING_ROLE_CODES),
    fullName: z
      .string()
      .trim()
      .min(3, 'El nombre completo debe tener al menos 3 caracteres')
      .max(120),
    documentType: documentIdTypeSchema,
    documentNumber: colombianDocumentNumberSchema,
    phone: colombianPhoneSchema,
    department: colombiaDepartmentSchema,
    city: z.string().trim().min(2, 'Ingresa tu ciudad o municipio').max(80),
    acceptedDataPolicy: z.literal(true, {
      error: 'Debes aceptar la política de tratamiento de datos (Ley 1581 de 2012)',
    }),
    company: onboardingCompanySchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.roleCode === 'COMERCIO' || data.roleCode === 'CENTRO_SERVICIO') &&
      !data.company
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['company'],
        message: 'Debes completar los datos de tu empresa para este rol.',
      });
    }
  });

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, 'El nombre completo debe tener al menos 3 caracteres')
    .max(120),
  phone: colombianPhoneSchema,
  department: colombiaDepartmentSchema,
  city: z.string().trim().min(2, 'Ingresa tu ciudad o municipio').max(80),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
