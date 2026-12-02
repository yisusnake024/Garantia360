import type { RoleCode } from '../../../shared/types/domain.ts';

export function parseSupportedBrands(raw?: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((brand) => brand.trim())
        .filter((brand) => brand.length > 0)
    )
  ).slice(0, 25);
}

export function isBusinessRole(roleCode: RoleCode): boolean {
  return roleCode === 'COMERCIO' || roleCode === 'CENTRO_SERVICIO';
}

export function getRoleDisplayName(roleCode: RoleCode): string {
  switch (roleCode) {
    case 'CONSUMIDOR':
      return 'Consumidor';
    case 'COMERCIO':
      return 'Comercio';
    case 'CENTRO_SERVICIO':
      return 'Centro de Servicio Técnico';
    case 'ADMIN':
      return 'Administrador del Sistema';
  }
}

export function canClaimInitialAdmin(params: {
  existingAdminCount: number;
  configuredAdminEmail?: string;
  userEmail: string;
}): boolean {
  if (params.configuredAdminEmail && params.configuredAdminEmail.trim().length > 0) {
    return (
      params.userEmail.trim().toLowerCase() ===
      params.configuredAdminEmail.trim().toLowerCase()
    );
  }
  return params.existingAdminCount === 0;
}
