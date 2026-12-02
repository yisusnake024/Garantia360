import type { RoleCode, WarrantyStatus } from '../../../shared/types/domain.ts';

export const POR_VENCER_WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function addDaysUtc(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function calculateRemainingDays(
  effectiveEndDate: Date,
  referenceDate: Date = new Date()
): number {
  const endUtc = Date.UTC(
    effectiveEndDate.getUTCFullYear(),
    effectiveEndDate.getUTCMonth(),
    effectiveEndDate.getUTCDate()
  );
  const refUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );
  return Math.ceil((endUtc - refUtc) / MS_PER_DAY);
}

export function computeWarrantyLifecycleStatus(params: {
  storedStatus: WarrantyStatus;
  effectiveEndDate: Date;
  referenceDate?: Date;
}): WarrantyStatus {
  if (params.storedStatus === 'ANULADA') {
    return 'ANULADA';
  }
  if (params.storedStatus === 'SUSPENDIDA_EN_REPARACION') {
    return 'SUSPENDIDA_EN_REPARACION';
  }

  const remaining = calculateRemainingDays(
    params.effectiveEndDate,
    params.referenceDate ?? new Date()
  );

  if (remaining < 0) {
    return 'VENCIDA';
  }
  if (remaining <= POR_VENCER_WINDOW_DAYS) {
    return 'POR_VENCER';
  }
  return 'VIGENTE';
}

export function applyRepairExtensionDays(params: {
  originalEndDate: Date;
  currentExtendedDays: number;
  extraDays: number;
}): {
  newExtendedDays: number;
  newEffectiveEndDate: Date;
} {
  if (params.extraDays <= 0 || !Number.isInteger(params.extraDays)) {
    throw new Error('Los días de extensión por reparación deben ser un entero positivo.');
  }
  const newExtendedDays = params.currentExtendedDays + params.extraDays;
  const newEffectiveEndDate = addDaysUtc(params.originalEndDate, newExtendedDays);
  return {
    newExtendedDays,
    newEffectiveEndDate,
  };
}

export function canAccessWarranty(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
  warrantyIssuerCompanyId: number | null;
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
    if (params.companyId === null || !params.hasActiveCommerceAuthorization) {
      return false;
    }
    return (
      params.productSellerCompanyId === params.companyId ||
      params.warrantyIssuerCompanyId === params.companyId
    );
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    return params.hasAssignedServiceRequest;
  }

  return false;
}

export function canManageWarranty(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
  warrantyIssuerCompanyId: number | null;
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
    if (params.companyId === null || !params.hasActiveCommerceAuthorization) {
      return false;
    }
    return (
      params.productSellerCompanyId === params.companyId ||
      params.warrantyIssuerCompanyId === params.companyId
    );
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    return params.hasAssignedServiceRequest;
  }

  return false;
}
