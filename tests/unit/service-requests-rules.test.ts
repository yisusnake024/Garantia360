import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRepairDays,
  calculateRepairTotals,
  canTransitionServiceRequest,
  generateRepairCode,
  generateTicketCode,
  isValidStatusTransition,
} from '../../server/modules/service-requests/service-requests.rules.ts';
import {
  createOrUpdateRepairSchema,
  createServiceRequestSchema,
} from '../../shared/schemas/service-requests.ts';

test('ticket and repair code generators follow predictable prefixes', () => {
  const ticket = generateTicketCode(new Date('2026-06-01T00:00:00Z'));
  const repair = generateRepairCode(new Date('2026-06-01T00:00:00Z'));
  assert.match(ticket, /^SR-2026-[A-F0-9]{6}$/);
  assert.match(repair, /^REP-2026-[A-F0-9]{6}$/);
});

test('state machine blocks invalid jumps and closed terminal states', () => {
  assert.equal(isValidStatusTransition('RADICADA', 'EN_REVISION'), true);
  assert.equal(isValidStatusTransition('RADICADA', 'CERRADA'), false);
  assert.equal(isValidStatusTransition('CERRADA', 'EN_REPARACION'), false);
});

test('canTransitionServiceRequest enforces role-specific workflow boundaries', () => {
  // Consumer can cancel an open RADICADA request
  assert.equal(
    canTransitionServiceRequest({
      roleCode: 'CONSUMIDOR',
      fromStatus: 'RADICADA',
      toStatus: 'CANCELADA',
      isRequester: true,
      isAssignedWorkshop: false,
      isSellerCommerce: false,
    }).allowed,
    true
  );

  // Consumer cannot mark their own request as EN_REPARACION
  assert.equal(
    canTransitionServiceRequest({
      roleCode: 'CONSUMIDOR',
      fromStatus: 'RADICADA',
      toStatus: 'EN_REPARACION',
      isRequester: true,
      isAssignedWorkshop: false,
      isSellerCommerce: false,
    }).allowed,
    false
  );

  // Assigned service center can move DIAGNOSTICADA -> EN_REPARACION
  assert.equal(
    canTransitionServiceRequest({
      roleCode: 'CENTRO_SERVICIO',
      fromStatus: 'DIAGNOSTICADA',
      toStatus: 'EN_REPARACION',
      isRequester: false,
      isAssignedWorkshop: true,
      isSellerCommerce: false,
    }).allowed,
    true
  );

  // Unassigned service center is blocked
  assert.equal(
    canTransitionServiceRequest({
      roleCode: 'CENTRO_SERVICIO',
      fromStatus: 'DIAGNOSTICADA',
      toStatus: 'EN_REPARACION',
      isRequester: false,
      isAssignedWorkshop: false,
      isSellerCommerce: false,
    }).allowed,
    false
  );
});

test('calculateRepairDays and calculateRepairTotals compute Ley 1480 days and costs accurately', () => {
  assert.equal(
    calculateRepairDays(
      new Date('2026-06-01T08:00:00Z'),
      new Date('2026-06-08T18:00:00Z')
    ),
    7
  );
  // Same day repair counts at least 1 calendar day
  assert.equal(
    calculateRepairDays(
      new Date('2026-06-01T08:00:00Z'),
      new Date('2026-06-01T18:00:00Z')
    ),
    1
  );

  const paid = calculateRepairTotals({
    laborCostCop: 80000,
    partsReplaced: [
      { name: 'Termostato', quantity: 1, unitCostCop: 65000 },
      { name: 'Sello', quantity: 2, unitCostCop: 15000 },
    ],
    fallbackPartsCostCop: 0,
    isCoveredByWarranty: false,
  });
  assert.deepEqual(paid, { partsCostCop: 95000, totalCostCop: 175000 });

  const warrantyCovered = calculateRepairTotals({
    laborCostCop: 80000,
    partsReplaced: [{ name: 'Tarjeta', quantity: 1, unitCostCop: 220000 }],
    fallbackPartsCostCop: 0,
    isCoveredByWarranty: true,
  });
  assert.deepEqual(warrantyCovered, { partsCostCop: 220000, totalCostCop: 0 });
});

test('service request and repair Zod schemas validate structured payloads', () => {
  const sr = createServiceRequestSchema.parse({
    productId: '3',
    warrantyId: '7',
    serviceCenterId: '',
    requestType: 'GARANTIA',
    priority: 'ALTA',
    issueTitle: 'El compresor no enciende',
    issueDescription:
      'Desde hace dos días el equipo enciende las luces pero el compresor no arranca.',
  });
  assert.equal(sr.productId, 3);
  assert.equal(sr.warrantyId, 7);
  assert.equal(sr.serviceCenterId, null);

  const rep = createOrUpdateRepairSchema.parse({
    diagnosis: 'Falla en relé de arranque del compresor.',
    workPerformed: 'Reemplazo de relé y pruebas térmicas de 4 horas.',
    partsReplaced: [{ name: 'Relé PTC', quantity: 1, unitCostCop: 42000 }],
    isCoveredByWarranty: true,
    laborCostCop: 60000,
    partsCostCop: 0,
    markCompleted: true,
  });
  assert.equal(rep.markCompleted, true);
  assert.equal(rep.partsReplaced.length, 1);
});
