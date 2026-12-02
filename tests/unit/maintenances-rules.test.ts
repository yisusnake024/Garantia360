import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessMaintenance,
  canManageMaintenance,
  classifyMaintenanceDueState,
  computeDefaultNextDueDate,
} from '../../server/modules/maintenances/maintenances.rules.ts';
import { createMaintenanceSchema } from '../../shared/schemas/maintenances.ts';

test('computeDefaultNextDueDate adds category interval days cleanly', () => {
  const serviceDate = new Date('2026-01-15T00:00:00.000Z');
  const next = computeDefaultNextDueDate({ serviceDate, intervalDays: 180 });
  assert.ok(next);
  assert.equal(next.toISOString().slice(0, 10), '2026-07-14');

  assert.equal(
    computeDefaultNextDueDate({ serviceDate, intervalDays: null }),
    null
  );
});

test('classifyMaintenanceDueState classifies PROXIMO, VENCIDO, AL_DIA, and SIN_PROXIMO', () => {
  const ref = new Date('2026-06-01T00:00:00.000Z');

  assert.deepEqual(
    classifyMaintenanceDueState({
      status: 'COMPLETADO',
      nextDueDate: new Date('2026-06-20T00:00:00.000Z'),
      referenceDate: ref,
    }),
    { dueState: 'PROXIMO', daysUntilNextDue: 19 }
  );

  assert.deepEqual(
    classifyMaintenanceDueState({
      status: 'PROGRAMADO',
      nextDueDate: new Date('2026-05-20T00:00:00.000Z'),
      referenceDate: ref,
    }),
    { dueState: 'VENCIDO', daysUntilNextDue: -12 }
  );

  assert.deepEqual(
    classifyMaintenanceDueState({
      status: 'COMPLETADO',
      nextDueDate: new Date('2026-10-01T00:00:00.000Z'),
      referenceDate: ref,
    }),
    { dueState: 'AL_DIA', daysUntilNextDue: 122 }
  );

  assert.deepEqual(
    classifyMaintenanceDueState({
      status: 'CANCELADO',
      nextDueDate: new Date('2026-06-05T00:00:00.000Z'),
      referenceDate: ref,
    }),
    { dueState: 'SIN_PROXIMO', daysUntilNextDue: null }
  );
});

test('canAccessMaintenance and canManageMaintenance isolate roles properly', () => {
  assert.equal(
    canAccessMaintenance({
      roleCode: 'CONSUMIDOR',
      userId: 10,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 3,
      serviceCenterCompanyId: null,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    true
  );

  // Commerce cannot mutate consumer maintenances, only read when authorized
  assert.equal(
    canAccessMaintenance({
      roleCode: 'COMERCIO',
      userId: 20,
      companyId: 3,
      productOwnerId: 10,
      productSellerCompanyId: 3,
      serviceCenterCompanyId: null,
      hasActiveCommerceAuthorization: true,
      hasAssignedServiceRequest: false,
    }),
    true
  );
  assert.equal(
    canManageMaintenance({
      roleCode: 'COMERCIO',
      userId: 20,
      companyId: 3,
      productOwnerId: 10,
      recordedById: 10,
      serviceCenterCompanyId: null,
      hasAssignedServiceRequest: false,
    }),
    false
  );
});

test('createMaintenanceSchema validates COP cost and date formatting', () => {
  const parsed = createMaintenanceSchema.parse({
    productId: '2',
    serviceCenterId: '',
    maintenanceType: 'PREVENTIVO',
    title: 'Limpieza de serpentín y filtros',
    description: 'Mantenimiento preventivo semestral con revisión de sello térmico.',
    performedByName: 'Taller Técnico Bogotá',
    serviceDate: '2026-06-01',
    nextDueDate: '2026-12-01',
    costCop: '145000',
    status: 'COMPLETADO',
  });
  assert.equal(parsed.productId, 2);
  assert.equal(parsed.serviceCenterId, null);
  assert.equal(parsed.costCop, 145000);
});
