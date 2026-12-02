import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessDocument,
  canUploadDocument,
  validateFileSignature,
} from '../../server/modules/documents/documents.rules.ts';

test('validateFileSignature accepts genuine PDF, PNG, JPEG, and safe XML', () => {
  assert.equal(
    validateFileSignature({
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\n...'),
    }).ok,
    true
  );
  assert.equal(
    validateFileSignature({
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    }).ok,
    true
  );
  assert.equal(
    validateFileSignature({
      mimeType: 'image/jpeg',
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    }).ok,
    true
  );
  assert.equal(
    validateFileSignature({
      mimeType: 'application/xml',
      buffer: Buffer.from('<?xml version="1.0"?><Invoice><ID>FE1</ID></Invoice>'),
    }).ok,
    true
  );
});

test('validateFileSignature blocks spoofed executable payloads and XXE XMLs', () => {
  const spoofedPdf = validateFileSignature({
    mimeType: 'application/pdf',
    buffer: Buffer.from('MZ\x90\x00This is an executable'),
  });
  assert.equal(spoofedPdf.ok, false);

  const xxeXml = validateFileSignature({
    mimeType: 'text/xml',
    buffer: Buffer.from('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><a/>'),
  });
  assert.equal(xxeXml.ok, false);
});

test('canAccessDocument enforces strict privacy for personal invoices', () => {
  // Propietario siempre accede
  assert.equal(
    canAccessDocument({
      roleCode: 'CONSUMIDOR',
      userId: 1,
      companyId: null,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      uploadedById: 1,
      documentType: 'FACTURA',
      hasPrivateDocsAuth: false,
      hasWarrantyConsultAuth: false,
      hasAssignedServiceRequest: false,
    }),
    true
  );

  // Comercio con solo CONSULTA_GARANTIA NO puede abrir factura privada del consumidor
  assert.equal(
    canAccessDocument({
      roleCode: 'COMERCIO',
      userId: 2,
      companyId: 5,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      uploadedById: 1,
      documentType: 'FACTURA',
      hasPrivateDocsAuth: false,
      hasWarrantyConsultAuth: true,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  // Comercio con DOCUMENTOS_PRIVADOS sí puede acceder
  assert.equal(
    canAccessDocument({
      roleCode: 'COMERCIO',
      userId: 2,
      companyId: 5,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      uploadedById: 1,
      documentType: 'FACTURA',
      hasPrivateDocsAuth: true,
      hasWarrantyConsultAuth: true,
      hasAssignedServiceRequest: false,
    }),
    true
  );

  // Centro de servicio asignado puede ver evidencias/certificados, pero no factura sin permiso explícito
  assert.equal(
    canAccessDocument({
      roleCode: 'CENTRO_SERVICIO',
      userId: 3,
      companyId: 8,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      uploadedById: 1,
      documentType: 'CERTIFICADO_GARANTIA',
      hasPrivateDocsAuth: false,
      hasWarrantyConsultAuth: false,
      hasAssignedServiceRequest: true,
    }),
    true
  );
  assert.equal(
    canAccessDocument({
      roleCode: 'CENTRO_SERVICIO',
      userId: 3,
      companyId: 8,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      uploadedById: 1,
      documentType: 'FACTURA',
      hasPrivateDocsAuth: false,
      hasWarrantyConsultAuth: false,
      hasAssignedServiceRequest: true,
    }),
    false
  );
});

test('canUploadDocument restricts workshop uploads to technical evidence types', () => {
  assert.equal(
    canUploadDocument({
      roleCode: 'CENTRO_SERVICIO',
      userId: 3,
      companyId: 8,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      documentType: 'EVIDENCIA_REPARACION',
      hasActiveCommerceAuth: false,
      hasAssignedServiceRequest: true,
    }),
    true
  );
  assert.equal(
    canUploadDocument({
      roleCode: 'CENTRO_SERVICIO',
      userId: 3,
      companyId: 8,
      productOwnerId: 1,
      productSellerCompanyId: 5,
      documentType: 'FACTURA',
      hasActiveCommerceAuth: false,
      hasAssignedServiceRequest: true,
    }),
    false
  );
});
