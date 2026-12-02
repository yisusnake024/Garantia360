import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonthsToDate,
  canAccessProduct,
  normalizeSerialNumber,
} from '../../server/modules/products/products.rules.ts';
import {
  createCommerceSaleProductSchema,
  createConsumerProductSchema,
  createStoreSchema,
} from '../../shared/schemas/products.ts';

test('normalizeSerialNumber trims and uppercases valid serials', () => {
  assert.equal(normalizeSerialNumber('  sn-8891a  '), 'SN-8891A');
  assert.equal(normalizeSerialNumber('   '), null);
  assert.equal(normalizeSerialNumber(undefined), null);
});

test('addMonthsToDate handles end-of-month clamping cleanly', () => {
  const jan31 = new Date('2026-01-31T00:00:00.000Z');
  const plus1 = addMonthsToDate(jan31, 1);
  assert.equal(plus1.toISOString().slice(0, 10), '2026-02-28');

  const plus12 = addMonthsToDate(new Date('2026-03-15T00:00:00.000Z'), 12);
  assert.equal(plus12.toISOString().slice(0, 10), '2027-03-15');
});

test('canAccessProduct enforces strict ownership and multi-tenant isolation', () => {
  assert.equal(
    canAccessProduct({
      roleCode: 'CONSUMIDOR',
      userId: 10,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    true
  );

  // Otro consumidor nunca accede
  assert.equal(
    canAccessProduct({
      roleCode: 'CONSUMIDOR',
      userId: 11,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: true,
      hasAssignedServiceRequest: true,
    }),
    false
  );

  // Comercio vendedor requiere pertenencia a la empresa Y autorización activa
  assert.equal(
    canAccessProduct({
      roleCode: 'COMERCIO',
      userId: 20,
      companyId: 5,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: true,
      hasAssignedServiceRequest: false,
    }),
    true
  );
  assert.equal(
    canAccessProduct({
      roleCode: 'COMERCIO',
      userId: 20,
      companyId: 5,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );
  assert.equal(
    canAccessProduct({
      roleCode: 'COMERCIO',
      userId: 21,
      companyId: 99,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: true,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  // Centro de servicio solo accede si tiene solicitud asignada
  assert.equal(
    canAccessProduct({
      roleCode: 'CENTRO_SERVICIO',
      userId: 30,
      companyId: 7,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: true,
    }),
    true
  );
  assert.equal(
    canAccessProduct({
      roleCode: 'CENTRO_SERVICIO',
      userId: 30,
      companyId: 7,
      productOwnerId: 10,
      productSellerCompanyId: 5,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );
});

test('product and store Zod schemas validate required commercial fields', () => {
  assert.equal(
    createConsumerProductSchema.safeParse({
      categoryId: 1,
      name: 'Nevera Inverter 400L',
      brand: 'Haceb',
      model: 'NV-400',
      purchaseDate: '2026-02-15',
      purchasePriceCop: 2890000,
    }).success,
    true
  );

  assert.equal(
    createCommerceSaleProductSchema.safeParse({
      consumerIdentifier: 'camila@correo.co',
      storeId: 1,
      categoryId: 2,
      name: 'Portátil Pro 14',
      brand: 'Lenovo',
      model: 'ThinkPad E14',
      invoiceNumber: 'FE-9012',
      purchaseDate: '2026-02-20',
      purchasePriceCop: 4500000,
    }).success,
    true
  );

  assert.equal(
    createStoreSchema.safeParse({
      code: 'SEDE-02',
      name: 'Sede Chapinero',
      department: 'Bogotá D.C.',
      city: 'Bogotá',
      address: 'Carrera 13 # 63-20',
    }).success,
    true
  );
});
