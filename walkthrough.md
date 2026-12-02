# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Company Verification Gate | `server/modules/auth/auth.service.ts` | 223 | Newly self-registered business accounts (`COMERCIO` / `CENTRO_SERVICIO`) were created with `status: 'ACTIVA'` before administrator review, bypassing active-company route guards. | High | Fixed | Changed default company status during onboarding to `'PENDIENTE'` and added `companies.status = 'ACTIVA'` checks when consumers link stores or assign service centers. |
| Cross-Product Document Reference | `server/modules/documents/documents.service.ts` | 278 | Document uploads accepted optional `serviceRequestId` or `repairId` values without verifying they belonged to the target `productId`. | Medium | Fixed | Added server-side queries confirming that any supplied `serviceRequestId` or `repairId` belongs to the authorized product before writing metadata. |
| Upload Rate Limit & Download Headers | `server/modules/documents/documents.routes.ts` | 86, 134 | File uploads shared the general API rate limit without a dedicated upload cap, and oversized file rejections fell through to a generic 500 error. | Medium | Fixed | Added `uploadRateLimiter` (30 uploads / 15 min), normalized `MulterError` responses to HTTP `413`/`400` in `error-handler.ts`, and added `Content-Security-Policy: default-src 'none'; sandbox` on downloads. |
| Security Headers | `server/app.ts` | 42 | `helmet` was missing an explicit `referrerPolicy` configuration. | Low | Fixed | Configured `referrerPolicy: { policy: 'strict-origin-when-cross-origin' }` and explicit `xContentTypeOptions: true`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Role Enforcement | `server/middlewares/authenticate.ts`, `server/middlewares/authorize.ts` | Every protected `/api/v1/*` route verifies Firebase ID tokens on the server via `firebase-admin`, resolves roles/company status from PostgreSQL, and enforces `requireRole` and `requireActiveCompany`. |
| Database Queries | `server/modules/**` | All PostgreSQL queries use Drizzle ORM parameterized bindings (`eq`, `and`, `inArray`, `ilike`) with zero raw string-interpolated SQL. |
| Private File Storage & Magic Bytes | `server/lib/storage.ts`, `server/modules/documents/documents.rules.ts` | Filenames/folders are sanitized, local paths enforce `path.resolve` boundary confinement, and uploaded buffers are checked via magic-byte inspection plus XXE/XML entity blocking. |
| Dependency Audit | `package.json`, `bun.lock` | Ran `bun audit`; no direct runtime Express/Multer/Zod/Drizzle vulnerabilities were flagged (remaining transitive advisories are limited to unused Firestore gRPC bindings and `drizzle-kit` dev CLI). |

## PoC Verification

### 1. Unverified Business Onboarding Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Verification Gate on Self-Registered Business Accounts |
| Impact | High |
| Affected File | `server/modules/auth/auth.service.ts:223` |
| Test Scenario | A newly onboarded `COMERCIO` user sends `POST /api/v1/products/store-sale` immediately after registration before an `ADMIN` approves the company. |

#### How It Was Fixed
New self-registered companies in `completeUserOnboarding` now start with `status: 'PENDIENTE'` and `isVerified: false`. Store linking and service-center assignment queries also filter for `companies.status = 'ACTIVA'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/v1/auth/onboarding` creates a `COMERCIO` company in `server/modules/auth/auth.service.ts:223` | Company stored with `status: 'PENDIENTE'` |
| 2 | Subsequent `POST /api/v1/products/store-sale` executes `requireAuth` (`server/middlewares/authenticate.ts:90`) | `req.auth.companyStatus` is populated as `'PENDIENTE'` |
| 3 | `requireActiveCompany` (`server/middlewares/authorize.ts:49`) evaluates `companyStatus !== 'ACTIVA'` | **Blocked with HTTP 403 (`COMPANY_NOT_ACTIVE`)** |

#### Conclusion
**Fix Verified** - Newly registered commercial and service-center tenants cannot perform protected business actions until verified by an administrator.

### 2. Cross-Product Document Attachment Reference

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Resource Association on File Upload |
| Impact | Medium |
| Affected File | `server/modules/documents/documents.service.ts:278` |
| Test Scenario | Authenticated owner of Product A sends `POST /api/v1/documents` with `productId=A` and `serviceRequestId=B` (where `serviceRequestId=B` belongs to Product B). |

#### How It Was Fixed
Before persisting the file or database record, `uploadProductDocument` verifies that any supplied `serviceRequestId` or `repairId` is explicitly linked to `product.id` in PostgreSQL.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/v1/documents` parses `documentUploadMetaSchema` (`server/modules/documents/documents.routes.ts:93`) | Input enters `uploadProductDocument` |
| 2 | `documents.service.ts:278` queries `serviceRequests` filtered by `id = serviceRequestId AND productId = product.id` | Empty result for Product B's ticket |
| 3 | Throws `AppError(400, 'INVALID_SERVICE_REQUEST_REF', ...)` before writing storage | **Handled Safely (HTTP 400)** |

#### Conclusion
**Fix Verified** - Document uploads cannot be linked to service requests or repairs belonging to another product.
