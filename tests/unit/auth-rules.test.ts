import test from 'node:test';
import assert from 'node:assert/strict';
import { onboardingSchema, updateProfileSchema } from '../../shared/schemas/auth.ts';
import {
  canClaimInitialAdmin,
  getRoleDisplayName,
  isBusinessRole,
  parseSupportedBrands,
} from '../../server/modules/auth/auth.rules.ts';

test('onboardingSchema accepts valid consumer registration without company object', () => {
  const result = onboardingSchema.safeParse({
    roleCode: 'CONSUMIDOR',
    fullName: 'Camila Rodríguez',
    documentType: 'CC',
    documentNumber: '1018456789',
    phone: '3104567890',
    department: 'Bogotá D.C.',
    city: 'Bogotá',
    acceptedDataPolicy: true,
  });

  assert.equal(result.success, true);
});

test('onboardingSchema rejects COMERCIO without company details and accepts when complete', () => {
  const missingCompany = onboardingSchema.safeParse({
    roleCode: 'COMERCIO',
    fullName: 'Carlos Méndez',
    documentType: 'CC',
    documentNumber: '79123456',
    phone: '3112223344',
    department: 'Antioquia',
    city: 'Medellín',
    acceptedDataPolicy: true,
  });
  assert.equal(missingCompany.success, false);

  const validCommerce = onboardingSchema.safeParse({
    roleCode: 'COMERCIO',
    fullName: 'Carlos Méndez',
    documentType: 'CC',
    documentNumber: '79123456',
    phone: '3112223344',
    department: 'Antioquia',
    city: 'Medellín',
    acceptedDataPolicy: true,
    company: {
      nit: '900123456-7',
      businessName: 'Tecnología Andina S.A.S.',
      tradeName: 'TecnoAndina',
      companyEmail: 'posventa@tecnoandina.co',
      companyPhone: '6044445566',
      companyDepartment: 'Antioquia',
      companyCity: 'Medellín',
      companyAddress: 'Carrera 43A # 10-50',
      branchName: 'Sede El Poblado',
    },
  });
  assert.equal(validCommerce.success, true);
});

test('onboardingSchema enforces Ley 1581 data policy acceptance', () => {
  const result = onboardingSchema.safeParse({
    roleCode: 'CONSUMIDOR',
    fullName: 'Ana María Gómez',
    documentType: 'CC',
    documentNumber: '52987654',
    phone: '3001112233',
    department: 'Valle del Cauca',
    city: 'Cali',
    acceptedDataPolicy: false,
  });

  assert.equal(result.success, false);
});

test('updateProfileSchema validates editable personal contact info', () => {
  const valid = updateProfileSchema.safeParse({
    fullName: 'Ana María Gómez',
    phone: '3009876543',
    department: 'Valle del Cauca',
    city: 'Cali',
  });
  assert.equal(valid.success, true);

  const invalidPhone = updateProfileSchema.safeParse({
    fullName: 'Ana María Gómez',
    phone: '12',
    department: 'Valle del Cauca',
    city: 'Cali',
  });
  assert.equal(invalidPhone.success, false);
});

test('auth.rules helpers parse brands, check business roles, and gate initial admin claim', () => {
  assert.deepEqual(parseSupportedBrands('Samsung, LG, Samsung, Haceb '), [
    'Samsung',
    'LG',
    'Haceb',
  ]);
  assert.equal(isBusinessRole('COMERCIO'), true);
  assert.equal(isBusinessRole('CENTRO_SERVICIO'), true);
  assert.equal(isBusinessRole('CONSUMIDOR'), false);
  assert.equal(getRoleDisplayName('CENTRO_SERVICIO'), 'Centro de Servicio Técnico');

  assert.equal(
    canClaimInitialAdmin({
      existingAdminCount: 0,
      userEmail: 'owner@garantia360.co',
    }),
    true
  );
  assert.equal(
    canClaimInitialAdmin({
      existingAdminCount: 1,
      userEmail: 'other@garantia360.co',
    }),
    false
  );
  assert.equal(
    canClaimInitialAdmin({
      existingAdminCount: 0,
      configuredAdminEmail: 'admin@garantia360.co',
      userEmail: 'intruder@garantia360.co',
    }),
    false
  );
});
