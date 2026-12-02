import type { ProductDocumentType, RoleCode } from '../../../shared/types/domain.ts';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
} from '../../../shared/schemas/documents.ts';

export function validateFileSignature(params: {
  mimeType: string;
  buffer: Buffer;
}): { ok: true } | { ok: false; reason: string } {
  const { mimeType, buffer } = params;

  if (
    !ALLOWED_DOCUMENT_MIME_TYPES.includes(
      mimeType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number]
    )
  ) {
    return {
      ok: false,
      reason: 'Formato no permitido. Usa PDF, JPG, PNG, WebP o XML de factura electrónica.',
    };
  }

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      ok: false,
      reason: 'El archivo debe pesar entre 1 byte y 10 MB.',
    };
  }

  if (mimeType === 'application/pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { ok: false, reason: 'La firma del archivo no corresponde a un PDF válido.' };
    }
    return { ok: true };
  }

  if (mimeType === 'image/jpeg') {
    if (buffer.byteLength < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { ok: false, reason: 'La firma del archivo no corresponde a una imagen JPEG válida.' };
    }
    return { ok: true };
  }

  if (mimeType === 'image/png') {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const matches =
      buffer.byteLength >= 8 && pngSig.every((byte, idx) => buffer[idx] === byte);
    if (!matches) {
      return { ok: false, reason: 'La firma del archivo no corresponde a una imagen PNG válida.' };
    }
    return { ok: true };
  }

  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    if (buffer.byteLength < 12 || riff !== 'RIFF' || webp !== 'WEBP') {
      return { ok: false, reason: 'La firma del archivo no corresponde a una imagen WebP válida.' };
    }
    return { ok: true };
  }

  if (mimeType === 'application/xml' || mimeType === 'text/xml') {
    const text = buffer.toString('utf8').trimStart();
    if (!text.startsWith('<')) {
      return { ok: false, reason: 'El archivo XML no tiene una estructura XML válida.' };
    }
    const upper = text.toUpperCase();
    if (upper.includes('<!ENTITY') || upper.includes('<!DOCTYPE')) {
      return {
        ok: false,
        reason: 'El XML contiene declaraciones DTD/ENTITY no permitidas por seguridad.',
      };
    }
    return { ok: true };
  }

  return { ok: false, reason: 'Tipo de archivo no soportado.' };
}

export function canAccessDocument(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
  uploadedById: number;
  documentType: ProductDocumentType;
  hasPrivateDocsAuth: boolean;
  hasWarrantyConsultAuth: boolean;
  hasAssignedServiceRequest: boolean;
}): boolean {
  if (params.roleCode === 'ADMIN') {
    return true;
  }

  if (params.roleCode === 'CONSUMIDOR') {
    return params.productOwnerId === params.userId;
  }

  if (params.roleCode === 'COMERCIO') {
    if (!params.companyId || params.productSellerCompanyId !== params.companyId) {
      return false;
    }
    if (params.uploadedById === params.userId) {
      return true;
    }
    if (params.documentType === 'FACTURA' || params.documentType === 'OTRO') {
      return params.hasPrivateDocsAuth;
    }
    return params.hasPrivateDocsAuth || params.hasWarrantyConsultAuth;
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    if (!params.hasAssignedServiceRequest) {
      return false;
    }
    if (params.uploadedById === params.userId) {
      return true;
    }
    // Talleres con solicitud asignada pueden ver certificados, manuales, evidencias y actas;
    // facturas personales requieren autorización explícita de documentos privados
    if (params.documentType === 'FACTURA') {
      return params.hasPrivateDocsAuth;
    }
    return true;
  }

  return false;
}

export function canUploadDocument(params: {
  roleCode: RoleCode;
  userId: number;
  companyId: number | null;
  productOwnerId: number;
  productSellerCompanyId: number | null;
  documentType: ProductDocumentType;
  hasActiveCommerceAuth: boolean;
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
      params.hasActiveCommerceAuth
    );
  }

  if (params.roleCode === 'CENTRO_SERVICIO') {
    const allowedWorkshopTypes: ProductDocumentType[] = [
      'EVIDENCIA_INGRESO',
      'EVIDENCIA_REPARACION',
      'ACTA_ENTREGA',
      'OTRO',
    ];
    return (
      params.hasAssignedServiceRequest &&
      allowedWorkshopTypes.includes(params.documentType)
    );
  }

  return false;
}
