import type { MaintenanceStatus, RoleCode } from '../../../shared/types/domain.ts';

export const UPCOMING_MAINTENANCE_WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type MaintenanceDueState =
  | 'SIN_PROXIMO'
  | 'AL_DIA'
  | 'PROXIMO'
  | 'VENCIDO';

export function computeDefaultNextDueDate(params: {
  serviceDate: Date;
  intervalDays: number | null;
}): Date | null {
  if (!params.intervalDays || params.intervalDays <= 0) {
    return null;
  }
  const next = new Date(params.serviceDate.getTime());
  next.setUTCDate(next.getUTCDate() + params.intervalDays);
  return next;
}

export function classifyMaintenanceDueState(params: {
  status: MaintenanceStatus;
  nextDueDate: Date | null;
  referenceDate?: Date;
}): {
  dueState: MaintenanceDueState;
  daysUntilNextDue: number | null;
} {
  if (params.status === 'CANCELADO' || !params.nextDueDate) {
    return { dueState: 'SIN_PROXIMO', daysUntilNextDue: null };
  }

  const ref = params.referenceDate ?? new Date();
  const dueUtc = Date.UTC(
    params.nextDueDate.getUTCFullYear(),
    params.nextDueDate.getUTCMonth(),
    params.nextDueDate.getUTCDate()
  );
  const refUtc = Date.UTC(
    ref.getUTCFullYear(),
    ref.getUTCMonth(),
    ref.getUTCDate()
  );
  const daysUntilNextDue = Math.ceil((dueUtc - refUtc) / MS_PER_DAY);

  if (daysUntilNextDue < 0) {
    return { dueState: 'VENCIDO', daysUntilNextDue };
  }
  if (daysUntilNextDue <= UPCOMING_MAINTENANCE_WINDOW_DAYS) {
    return { dueState: 'PROXIMO', daysUntilNextDue };
  }
  return { dueState: 'AL_DIA', daysUntilNextDue };
}

export function canAccessMaintenance(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
  serviceCenterCompanyId: number | null;
  hasActiveCommerceAuthorization: boolean;
  hasAssignedServiceRequest: boolean;
}): boolean {
  if (params.roleCode === 'ADMIN') {
    return true;
  }

  if (params.roleCode === 'CONSUMIDOR') {
    return params.productOwnerId === params.userId;
  }

  if (params.roleCode === 'COMERCIO') {
    return (
      params.companyId !== null &&
      params.productSellerCompanyId === params.companyId &&
      params.hasActiveCommerceAuthorization
    );
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    return (
      params.hasAssignedServiceRequest ||
      (params.companyId !== null &&
        params.serviceCenterCompanyId === params.companyId)
    );
  }

  return false;
}

export function canManageMaintenance(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  recordedById: number;
  serviceCenterCompanyId: number | null;
  hasAssignedServiceRequest: boolean;
}): boolean {
  if (params.roleCode === 'ADMIN') {
    return true;
  }

  if (params.roleCode === 'CONSUMIDOR') {
    return params.productOwnerId === params.userId;
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    return (
      params.recordedById === params.userId ||
      params.hasAssignedServiceRequest ||
      (params.companyId !== null &&
        params.serviceCenterCompanyId === params.companyId)
    );
  }

  return false;
}
