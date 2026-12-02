import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAverageRepairDays,
  computeWarrantyCoverageRate,
  summarizeCountsByKey,
} from '../../server/modules/analytics/analytics.rules.ts';
import {
  createCategorySchema,
  updateCompanyStatusSchema,
} from '../../shared/schemas/admin.ts';

test('computeWarrantyCoverageRate computes rounded percentages safely', () => {
  assert.equal(
    computeWarrantyCoverageRate({
      productsWithActiveWarranty: 0,
      totalProducts: 0,
    }),
    0
  );
  assert.equal(
    computeWarrantyCoverageRate({
      productsWithActiveWarranty: 3,
      totalProducts: 4,
    }),
    75
  );
});

test('computeAverageRepairDays averages completed repairs ignoring open ones', () => {
  assert.equal(computeAverageRepairDays([]), 0);

  const avg = computeAverageRepairDays([
    {
      startedAt: new Date('2026-06-01T00:00:00Z'),
      completedAt: new Date('2026-06-05T00:00:00Z'),
    },
    {
      startedAt: new Date('2026-06-10T00:00:00Z'),
      completedAt: new Date('2026-06-12T00:00:00Z'),
    },
    {
      startedAt: new Date('2026-06-15T00:00:00Z'),
      completedAt: null,
    },
  ]);
  assert.equal(avg, 3);
});

test('summarizeCountsByKey aggregates categorical frequencies', () => {
  assert.deepEqual(summarizeCountsByKey(['VIGENTE', 'VIGENTE', 'VENCIDA']), {
    VIGENTE: 2,
    VENCIDA: 1,
  });
});

test('admin Zod schemas validate category slugs and company verification statuses', () => {
  const cat = createCategorySchema.parse({
    name: 'Paneles Solares',
    slug: 'paneles-solares',
    defaultWarrantyMonths: '60',
    maintenanceIntervalDays: '365',
  });
  assert.equal(cat.defaultWarrantyMonths, 60);
  assert.equal(cat.maintenanceIntervalDays, 365);

  assert.throws(() =>
    createCategorySchema.parse({
      name: 'Inválida',
      slug: 'INVALID SLUG!',
    })
  );

  const comp = updateCompanyStatusSchema.parse({
    status: 'ACTIVA',
    isVerified: true,
  });
  assert.equal(comp.isVerified, true);
});
