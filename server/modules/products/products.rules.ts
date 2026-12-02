import type { RoleCode } from '../../../shared/types/domain.ts';

export function normalizeSerialNumber(serial?: string | null): string | null {
  if (!serial) return null;
  const cleaned = serial.trim().toUpperCase();
  return cleaned.length > 0 ? cleaned : null;
}

export function addMonthsToDate(startDate: Date, months: number): Date {
  const result = new Date(startDate.getTime());
  const originalDay = result.getUTCDate();
  result.setUTCMonth(result.getUTCMonth() + months);
  // Ajuste para fin de mes (ej. 31 ene + 1 mes -> último día de feb)
  if (result.getUTCDate() < originalDay) {
    result.setUTCDate(0);
  }
  return result;
}

export function canAccessProduct(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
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
    return params.hasAssignedServiceRequest;
  }

  return false;
}
