import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { MulterError } from 'multer';
import { onboardingSchema } from '../../shared/schemas/auth.ts';
import {
  type AuthenticatedPrincipal,
  type AuthenticatedRequest,
  verifyFirebaseTokenOnly,
} from '../../server/middlewares/authenticate.ts';
import {
  requireActiveCompany,
  requireRole,
} from '../../server/middlewares/authorize.ts';
import { AppError, errorHandler } from '../../server/middlewares/error-handler.ts';
import { privateStorage } from '../../server/lib/storage.ts';
import {
  canAccessDocument,
  canUploadDocument,
  validateFileSignature,
} from '../../server/modules/documents/documents.rules.ts';
import { canAccessProduct } from '../../server/modules/products/products.rules.ts';
import { canAccessWarranty } from '../../server/modules/warranties/warranties.rules.ts';
import { canTransitionServiceRequest } from '../../server/modules/service-requests/service-requests.rules.ts';

function makePrincipal(
  overrides: Partial<AuthenticatedPrincipal> = {}
): AuthenticatedPrincipal {
  return {
    firebaseToken: {} as AuthenticatedPrincipal['firebaseToken'],
    userId: 10,
    uid: 'uid-test-10',
    email: 'usuario@garantia360.co',
    fullName: 'Usuario Prueba',
    roleCode: 'CONSUMIDOR',
    companyId: null,
    companyStatus: null,
    isActive: true,
    ...overrides,
  };
}

function createMockResponse() {
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

test('verifyFirebaseTokenOnly rejects missing, malformed, or empty Bearer tokens with 401', async () => {
  for (const authHeader of [undefined, 'Basic abc123', 'Bearer   ']) {
    let capturedErr: unknown = null;
    await verifyFirebaseTokenOnly(
      { headers: authHeader ? { authorization: authHeader } : {} } as AuthenticatedRequest,
      {} as Response,
      (err?: unknown) => {
        capturedErr = err;
      }
    );
    assert.ok(capturedErr instanceof AppError);
    assert.equal((capturedErr as AppError).statusCode, 401);
  }
});

test('requireRole enforces RBAC and rejects privilege mismatch with 403', () => {
  const adminGuard = requireRole('ADMIN');

  let errConsumer: unknown = null;
  adminGuard(
    { auth: makePrincipal({ roleCode: 'CONSUMIDOR' }) } as AuthenticatedRequest,
    {} as Response,
    (err?: unknown) => {
      errConsumer = err;
    }
  );
  assert.ok(errConsumer instanceof AppError);
  assert.equal((errConsumer as AppError).statusCode, 403);
  assert.equal((errConsumer as AppError).code, 'FORBIDDEN_ROLE');

  let errAdmin: unknown = null;
  adminGuard(
    { auth: makePrincipal({ roleCode: 'ADMIN' }) } as AuthenticatedRequest,
    {} as Response,
    (err?: unknown) => {
      errAdmin = err;
    }
  );
  assert.equal(errAdmin, undefined);
});

test('requireActiveCompany blocks PENDIENTE or SUSPENDIDA companies from operational routes', () => {
  for (const companyStatus of ['PENDIENTE', 'SUSPENDIDA']) {
    let err: unknown = null;
    requireActiveCompany(
      {
        auth: makePrincipal({
          roleCode: 'COMERCIO',
          companyId: 5,
          companyStatus,
        }),
      } as AuthenticatedRequest,
      {} as Response,
      (e?: unknown) => {
        err = e;
      }
    );
    assert.ok(err instanceof AppError);
    assert.equal((err as AppError).statusCode, 403);
    assert.equal((err as AppError).code, 'COMPANY_NOT_ACTIVE');
  }

  let errActive: unknown = null;
  requireActiveCompany(
    {
      auth: makePrincipal({
        roleCode: 'COMERCIO',
        companyId: 5,
        companyStatus: 'ACTIVA',
      }),
    } as AuthenticatedRequest,
    {} as Response,
    (e?: unknown) => {
      errActive = e;
    }
  );
  assert.equal(errActive, undefined);
});

test('onboardingSchema blocks privilege escalation to ADMIN role', () => {
  const result = onboardingSchema.safeParse({
    roleCode: 'ADMIN',
    fullName: 'Usuario Malicioso',
    documentType: 'CC',
    documentNumber: '1010101010',
    phone: '3001234567',
    department: 'Antioquia',
    city: 'Medellín',
    acceptedDataPolicy: true,
  });
  assert.equal(result.success, false);
});

test('errorHandler converts Multer LIMIT_FILE_SIZE to 413 and hides internal error details', () => {
  const mock1 = createMockResponse();
  errorHandler(
    new MulterError('LIMIT_FILE_SIZE'),
    { headers: { 'x-request-id': 'req-1' } } as unknown as Request,
    mock1.res,
    () => undefined
  );
  assert.equal(mock1.getStatus(), 413);
  assert.equal(
    (mock1.getBody() as { error: { code: string } }).error.code,
    'FILE_TOO_LARGE'
  );

  const mock2 = createMockResponse();
  errorHandler(
    new Error('SQL password detail leak must never appear'),
    { headers: { 'x-request-id': 'req-2' } } as unknown as Request,
    mock2.res,
    () => undefined
  );
  assert.equal(mock2.getStatus(), 500);
  const serialized = JSON.stringify(mock2.getBody());
  assert.equal(serialized.includes('SQL password detail'), false);
});

test('privateStorage rejects path traversal storage keys', async () => {
  await assert.rejects(
    () => privateStorage.readPrivateObject('../../etc/passwd'),
    /fuera del directorio autorizado/i
  );
});

test('file upload signature validation rejects XXE XML and disguised SVG/executables', () => {
  const svgFakePng = validateFileSignature({
    mimeType: 'image/png',
    buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
  });
  assert.equal(svgFakePng.ok, false);

  const xxeXml = validateFileSignature({
    mimeType: 'application/xml',
    buffer: Buffer.from(
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>'
    ),
  });
  assert.equal(xxeXml.ok, false);
});

test('multi-tenant isolation blocks cross-consumer, unverified commerce, and unassigned workshop access', () => {
  assert.equal(
    canAccessProduct({
      roleCode: 'CONSUMIDOR',
      userId: 99,
      companyId: null,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  assert.equal(
    canAccessDocument({
      roleCode: 'COMERCIO',
      userId: 50,
      companyId: 2,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      uploadedById: 10,
      documentType: 'FACTURA',
      hasPrivateDocsAuth: false,
      hasWarrantyConsultAuth: true,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  assert.equal(
    canUploadDocument({
      roleCode: 'CENTRO_SERVICIO',
      userId: 77,
      companyId: 8,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      documentType: 'FACTURA',
      hasActiveCommerceAuth: false,
      hasAssignedServiceRequest: true,
    }),
    false
  );

  assert.equal(
    canAccessWarranty({
      roleCode: 'CENTRO_SERVICIO',
      userId: 77,
      companyId: 8,
      productOwnerId: 10,
      productSellerCompanyId: 2,
      warrantyIssuerCompanyId: 2,
      hasActiveCommerceAuthorization: false,
      hasAssignedServiceRequest: false,
    }),
    false
  );

  assert.equal(
    canTransitionServiceRequest({
      roleCode: 'COMERCIO',
      fromStatus: 'EN_REPARACION',
      toStatus: 'CERRADA',
      isRequester: false,
      isAssignedWorkshop: false,
      isSellerCommerce: true,
    }).allowed,
    false
  );
});
