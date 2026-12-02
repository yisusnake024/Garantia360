export const ROLE_CODES = [
  'CONSUMIDOR',
  'COMERCIO',
  'CENTRO_SERVICIO',
  'ADMIN',
] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const DOCUMENT_ID_TYPES = ['CC', 'CE', 'NIT', 'PASAPORTE'] as const;
export type DocumentIdType = (typeof DOCUMENT_ID_TYPES)[number];

export const COMPANY_TYPES = ['COMERCIO', 'CENTRO_SERVICIO', 'MIXTA'] as const;
export type CompanyType = (typeof COMPANY_TYPES)[number];

export const COMPANY_STATUSES = ['PENDIENTE', 'ACTIVA', 'SUSPENDIDA'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const PRODUCT_STATUSES = [
  'ACTIVO',
  'EN_SERVICIO',
  'TRANSFERIDO',
  'DADO_DE_BAJA',
] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const WARRANTY_TYPES = ['LEGAL', 'FABRICANTE', 'EXTENDIDA'] as const;
export type WarrantyType = (typeof WARRANTY_TYPES)[number];

export const WARRANTY_STATUSES = [
  'VIGENTE',
  'POR_VENCER',
  'SUSPENDIDA_EN_REPARACION',
  'VENCIDA',
  'ANULADA',
] as const;
export type WarrantyStatus = (typeof WARRANTY_STATUSES)[number];

export const MAINTENANCE_TYPES = [
  'PREVENTIVO',
  'CORRECTIVO',
  'INSPECCION',
] as const;
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number];

export const MAINTENANCE_STATUSES = [
  'PROGRAMADO',
  'COMPLETADO',
  'CANCELADO',
] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

export const SERVICE_REQUEST_STATUSES = [
  'RADICADA',
  'EN_REVISION',
  'DIAGNOSTICADA',
  'EN_REPARACION',
  'LISTA_PARA_ENTREGA',
  'CERRADA',
  'RECHAZADA',
  'CANCELADA',
] as const;
export type ServiceRequestStatus = (typeof SERVICE_REQUEST_STATUSES)[number];

export const SERVICE_REQUEST_TYPES = [
  'GARANTIA',
  'REPARACION_PAGA',
  'DIAGNOSTICO',
] as const;
export type ServiceRequestType = (typeof SERVICE_REQUEST_TYPES)[number];

export const SERVICE_REQUEST_PRIORITIES = [
  'BAJA',
  'MEDIA',
  'ALTA',
  'URGENTE',
] as const;
export type ServiceRequestPriority = (typeof SERVICE_REQUEST_PRIORITIES)[number];

export const NOTIFICATION_TYPES = [
  'GARANTIA_POR_VENCER',
  'GARANTIA_VENCIDA',
  'MANTENIMIENTO_PROXIMO',
  'SOLICITUD_ACTUALIZADA',
  'REPARACION_LISTA',
  'AUTORIZACION_EMPRESA',
  'SISTEMA',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const PRODUCT_DOCUMENT_TYPES = [
  'FACTURA',
  'CERTIFICADO_GARANTIA',
  'MANUAL',
  'EVIDENCIA_INGRESO',
  'EVIDENCIA_REPARACION',
  'ACTA_ENTREGA',
  'OTRO',
] as const;
export type ProductDocumentType = (typeof PRODUCT_DOCUMENT_TYPES)[number];

export const COLOMBIA_DEPARTMENTS = [
  'Bogotá D.C.',
  'Antioquia',
  'Valle del Cauca',
  'Atlántico',
  'Santander',
  'Cundinamarca',
  'Bolívar',
  'Risaralda',
  'Caldas',
  'Quindío',
  'Tolima',
  'Huila',
  'Nariño',
  'Boyacá',
  'Meta',
  'Norte de Santander',
  'Córdoba',
  'Magdalena',
  'Cesar',
  'Cauca',
] as const;
