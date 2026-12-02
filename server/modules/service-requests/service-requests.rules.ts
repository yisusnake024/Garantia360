import crypto from 'node:crypto';
import type { RoleCode, ServiceRequestStatus } from '../../../shared/types/domain.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const ALLOWED_STATUS_TRANSITIONS: Record<
  ServiceRequestStatus,
  readonly ServiceRequestStatus[]
> = {
  RADICADA: ['EN_REVISION', 'DIAGNOSTICADA', 'RECHAZADA', 'CANCELADA'],
  EN_REVISION: ['DIAGNOSTICADA', 'EN_REPARACION', 'RECHAZADA', 'CANCELADA'],
  DIAGNOSTICADA: [
    'EN_REPARACION',
    'LISTA_PARA_ENTREGA',
    'RECHAZADA',
    'CANCELADA',
  ],
  EN_REPARACION: ['LISTA_PARA_ENTREGA', 'CERRADA'],
  LISTA_PARA_ENTREGA: ['CERRADA'],
  CERRADA: [],
  RECHAZADA: [],
  CANCELADA: [],
};

export function generateTicketCode(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SR-${year}-${suffix}`;
}

export function generateRepairCode(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `REP-${year}-${suffix}`;
}

export function isValidStatusTransition(
  fromStatus: ServiceRequestStatus,
  toStatus: ServiceRequestStatus
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[fromStatus].includes(toStatus);
}

export function canTransitionServiceRequest(params: {
  roleCode: RoleCode;
  fromStatus: ServiceRequestStatus;
  toStatus: ServiceRequestStatus;
  isRequester: boolean;
  isAssignedWorkshop: boolean;
  isSellerCommerce: boolean;
}): { allowed: boolean; reason?: string } {
  if (!isValidStatusTransition(params.fromStatus, params.toStatus)) {
    return {
      allowed: false,
      reason: `No es válido pasar de ${params.fromStatus} a ${params.toStatus}.`,
    };
  }

  if (params.roleCode === 'ADMIN') {
    return { allowed: true };
  }

  if (params.roleCode === 'CONSUMIDOR') {
    if (!params.isRequester) {
      return {
        allowed: false,
        reason: 'Solo el consumidor titular de la solicitud puede modificarla.',
      };
    }
    if (params.toStatus === 'CANCELADA') {
      return { allowed: true };
    }
    if (
      params.fromStatus === 'LISTA_PARA_ENTREGA' &&
      params.toStatus === 'CERRADA'
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason:
        'El consumidor solo puede cancelar solicitudes antes de reparación o confirmar cierre en entrega.',
    };
  }

  if (params.roleCode === 'COMERCIO') {
    if (!params.isSellerCommerce) {
      return {
        allowed: false,
        reason: 'La solicitud no pertenece a una venta autorizada de tu comercio.',
      };
    }
    if (params.toStatus === 'EN_REVISION' || params.toStatus === 'RECHAZADA') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason:
        'El comercio solo puede recibir en revisión o rechazar solicitudes iniciales.',
    };
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    if (!params.isAssignedWorkshop) {
      return {
        allowed: false,
        reason: 'Esta solicitud no está asignada a tu centro de servicio técnico.',
      };
    }
    if (params.toStatus === 'CANCELADA') {
      return {
        allowed: false,
        reason:
          'Solo el consumidor o el administrador puede cancelar una solicitud.',
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: 'Rol sin permisos de transición.' };
}

export function calculateRepairDays(
  startedAt: Date,
  completedAt: Date
): number {
  const startUtc = Date.UTC(
    startedAt.getUTCFullYear(),
    startedAt.getUTCMonth(),
    startedAt.getUTCDate()
  );
  const endUtc = Date.UTC(
    completedAt.getUTCFullYear(),
    completedAt.getUTCMonth(),
    completedAt.getUTCDate()
  );
  return Math.max(1, Math.ceil((endUtc - startUtc) / MS_PER_DAY));
}

export function calculateRepairTotals(params: {
  laborCostCop: number;
  partsReplaced: Array<{ name: string; quantity: number; unitCostCop: number }>;
  fallbackPartsCostCop: number;
  isCoveredByWarranty: boolean;
}): {
  partsCostCop: number;
  totalCostCop: number;
} {
  const computedPartsCost =
    params.partsReplaced.length > 0
      ? params.partsReplaced.reduce(
          (sum, part) => sum + part.quantity * part.unitCostCop,
          0
        )
      : params.fallbackPartsCostCop;

  if (params.isCoveredByWarranty) {
    return {
      partsCostCop: computedPartsCost,
      totalCostCop: 0,
    };
  }

  return {
    partsCostCop: computedPartsCost,
    totalCostCop: params.laborCostCop + computedPartsCost,
  };
}
