import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRepairExtensionDays,
  calculateRemainingDays,
  canAccessWarranty,
  canManageWarranty,
  computeWarrantyLifecycleStatus,
} from '../../server/modules/warranties/warranties.rules.ts';
import {
  createWarrantySchema,
  extendWarrantyRepairSchema,
} from '../../shared/schemas/warranties.ts';

test('computeWarrantyLifecycleStatus classifies VIGENTE, POR_VENCER, and VENCIDA accurately', () => {
  const ref = new Date('2026-06-01T00:00:00.000Z');

  assert.equal(
    computeWarrantyLifecycleStatus({
      storedStatus: 'VIGENTE',
      effectiveEndDate: new Date('2026-08-15T00:00:00.000Z'),
      referenceDate: ref,
    }),
    'VIGENTE'
  );

  assert.equal(
    computeWarrantyLifecycleStatus({
      storedStatus: 'VIGENTE',
      effectiveEndDate: new Date('2026-06-20T00:00:00.000Z'),
      referenceDate: ref,
    }),
    'POR_VENCER'
  );

  assert.equal(
    computeWarrantyLifecycleStatus({
      storedStatus: 'VIGENTE',
      effectiveEndDate: new Date('2026-05-15T00:00:00.000Z'),
      referenceDate: ref,
    }),
    'VENCIDA'
  );
});

test('computeWarrantyLifecycleStatus preserves ANULADA and SUSPENDIDA_EN_REPARACION', () => {
  const ref = new Date('2026-06-01T00:00:00.000Z');

  assert.equal(
    computeWarrantyLifecycleStatus({
      storedStatus: 'ANULADA',
      effectiveEndDate: new Date('2027-01-01T00:00:00.000Z'),
      referenceDate: ref,
    }),
    'ANULADA'
  );

  assert.equal(
    computeWarrantyLifecycleStatus({
      storedStatus: 'SUSPENDIDA_EN_REPARACION',
      effectiveEndDate: new Date('2026-05-01T00:00:00.000Z'),
      referenceDate: ref,
    }),
    'SUSPENDIDA_EN_REPARACION'
  );
});

test('applyRepairExtensionDays extends warranty cumulatively per Ley 1480 Art. 9', () => {
  const originalEnd = new Date('2026-12-01T00:00:00.000Z');
  const first = applyRepairExtensionDays({
    originalEndDate: originalEnd,
    currentExtendedDays: 0,
    extraDays: 10,
  });
  assert.equal(first.newExtendedDays, 10);
  assert.equal(first.newEffectiveEndDate.toISOString().slice(0, 10), '2026-12-11');

  const second = applyRepairExtensionDays({
    originalEndDate: originalEnd,
    currentExtendedDays: first.newExtendedDays,
    extraDays: 5,
  });
  assert.equal(second.newExtendedDays, 15);
  assert.equal(second.newEffectiveEndDate.toISOString().slice(0, 10), '2026-12-16');

  assert.equal(
    calculateRemainingDays(second.newEffectiveEndDate, new Date('2026-12-01T00:00:00.000Z')),
    15
  );
});

test('canAccessWarranty and canManageWarranty enforce ownership and multi-tenant isolation', () => {
  assert.equal(
    canAccessWarranty({
      roleCode: 'CONSUMIDOR',
      userId: 10,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      warrantyIssuerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    true
  );

  // Another consumer cannot access
  assert.equal(
    canAccessWarranty({
      roleCode: 'CONSUMIDOR',
      userId: 11,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      warrantyIssuerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  // Commerce without active authorization cannot access
  assert.equal(
    canManageWarranty({
      roleCode: 'COMERCIO',
      userId: 20,
      companyId: 2,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      warrantyIssuerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  // Service center with assigned service request can inspect and manage repair suspension
  assert.equal(
    canManageWarranty({
      roleCode: 'CENTRO_SERVICIO',
      userId: 30,
      companyId: 5,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      warrantyIssuerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: true,
    }),
    true
  );
});

test('warranty Zod schemas validate creation and repair extension inputs', () => {
  const created = createWarrantySchema.parse({
    productId: '4',
    warrantyType: 'EXTENDIDA',
    providerName: 'Garantías Colombia S.A.S.',
    certificateNumber: 'CERT-8821',
    startDate: '2026-06-01',
    durationMonths: '24',
    coverageTerms: 'Cobertura total sobre compresor y tarjeta electrónica.',
  });
  assert.equal(created.productId, 4);
  assert.equal(created.durationMonths, 24);

  assert.throws(() =>
    extendWarrantyRepairSchema.parse({
      extraDays: 0,
      reason: 'Sin motivo',
    })
  );
});
