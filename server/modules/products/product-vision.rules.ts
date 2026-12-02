import { normalizeSerialNumber } from './products.rules.ts';

export const ALLOWED_PRODUCT_VISION_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_VISION_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export type ProductVisionConfidence = 'ALTA' | 'MEDIA' | 'BAJA';
export type ProductVisionSourceType =
  | 'PRODUCTO'
  | 'ETIQUETA_SERIAL'
  | 'FACTURA'
  | 'DESCONOCIDO';

export interface ProductVisionCategoryOption {
  id: number;
  slug: string;
  name: string;
  defaultWarrantyMonths: number;
}

export interface RawProductVisionOutput {
  isValidProductOrInvoice?: boolean | null;
  detectedSourceType?: string | null;
  confidence?: string | null;
  validationSummary?: string | null;
  suggestedCategorySlug?: string | null;
  suggestedCategoryName?: string | null;
  name?: string | null;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  sku?: string | null;
  invoiceNumber?: string | null;
  purchaseDate?: string | null;
  purchasePriceCop?: number | null;
  warnings?: string[] | null;
}

export interface NormalizedProductVisionResult {
  isValidProductOrInvoice: boolean;
  detectedSourceType: ProductVisionSourceType;
  confidence: ProductVisionConfidence;
  validationSummary: string;
  categoryId: number | null;
  categoryName: string | null;
  warrantyMonths: number | null;
  name: string | null;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  sku: string | null;
  invoiceNumber: string | null;
  purchaseDate: string | null;
  purchasePriceCop: number | null;
  warnings: string[];
  matchedFieldsCount: number;
}

const PLACEHOLDER_VALUES = new Set([
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'no visible',
  'no aplica',
  'desconocido',
  'desconocida',
  'sin datos',
  'sin serial',
  '-',
  '--',
]);

export function sanitizeExtractedString(
  value: string | null | undefined,
  maxLength: number
): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed.slice(0, maxLength);
}

export function normalizeExtractedDate(
  value: string | null | undefined,
  referenceDate: Date = new Date()
): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1990 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  const maxAllowed = new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000);
  if (candidate.getTime() > maxAllowed.getTime()) {
    return null;
  }
  return trimmed;
}

export function normalizeExtractedCop(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 500_000_000) {
    return null;
  }
  return Math.round(numeric);
}

export function matchCategoryFromVision(
  suggestedSlug: string | null | undefined,
  suggestedName: string | null | undefined,
  categories: ProductVisionCategoryOption[]
): ProductVisionCategoryOption | null {
  if (categories.length === 0) {
    return null;
  }

  const cleanSlug = sanitizeExtractedString(suggestedSlug, 80)?.toLowerCase();
  if (cleanSlug) {
    const exactSlug = categories.find((c) => c.slug.toLowerCase() === cleanSlug);
    if (exactSlug) {
      return exactSlug;
    }
  }

  const cleanName = sanitizeExtractedString(suggestedName, 80)?.toLowerCase();
  if (cleanName) {
    const byName = categories.find(
      (c) =>
        c.name.toLowerCase() === cleanName ||
        c.name.toLowerCase().includes(cleanName) ||
        cleanName.includes(c.name.toLowerCase())
    );
    if (byName) {
      return byName;
    }
  }

  return null;
}

function normalizeConfidence(raw: string | null | undefined): ProductVisionConfidence {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'ALTA' || upper === 'HIGH') return 'ALTA';
  if (upper === 'MEDIA' || upper === 'MEDIUM') return 'MEDIA';
  return 'BAJA';
}

function normalizeSourceType(raw: string | null | undefined): ProductVisionSourceType {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'PRODUCTO') return 'PRODUCTO';
  if (upper === 'ETIQUETA_SERIAL') return 'ETIQUETA_SERIAL';
  if (upper === 'FACTURA') return 'FACTURA';
  return 'DESCONOCIDO';
}

export function normalizeProductVisionResult(
  raw: RawProductVisionOutput,
  categories: ProductVisionCategoryOption[],
  referenceDate: Date = new Date()
): NormalizedProductVisionResult {
  const isValidProductOrInvoice = Boolean(raw.isValidProductOrInvoice);
  const detectedSourceType = normalizeSourceType(raw.detectedSourceType);
  const confidence = normalizeConfidence(raw.confidence);
  const matchedCategory = matchCategoryFromVision(
    raw.suggestedCategorySlug,
    raw.suggestedCategoryName,
    categories
  );

  const name = sanitizeExtractedString(raw.name, 140);
  const brand = sanitizeExtractedString(raw.brand, 80);
  const model = sanitizeExtractedString(raw.model, 80);
  const serialNumber = normalizeSerialNumber(
    sanitizeExtractedString(raw.serialNumber, 80)
  );
  const sku = sanitizeExtractedString(raw.sku, 60);
  const invoiceNumber = sanitizeExtractedString(raw.invoiceNumber, 60);
  const purchaseDate = normalizeExtractedDate(raw.purchaseDate, referenceDate);
  const purchasePriceCop = normalizeExtractedCop(raw.purchasePriceCop);

  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings
        .map((w) => sanitizeExtractedString(w, 200))
        .filter((w): w is string => Boolean(w))
        .slice(0, 5)
    : [];

  const matchedFieldsCount = [
    matchedCategory?.id,
    name,
    brand,
    model,
    serialNumber,
    sku,
    invoiceNumber,
    purchaseDate,
    purchasePriceCop !== null ? purchasePriceCop : null,
  ].filter((v) => v !== null && v !== undefined).length;

  const defaultSummary = isValidProductOrInvoice
    ? matchedFieldsCount > 0
      ? `Imagen validada (${detectedSourceType.replace(/_/g, ' ').toLowerCase()}). Revisa los campos autocompletados antes de guardar.`
      : 'La imagen fue reconocida, pero no contiene texto o detalles suficientes para autocompletar campos.'
    : 'La imagen no corresponde claramente a un producto, etiqueta técnica o factura legible.';

  return {
    isValidProductOrInvoice,
    detectedSourceType,
    confidence,
    validationSummary:
      sanitizeExtractedString(raw.validationSummary, 260) ?? defaultSummary,
    categoryId: matchedCategory?.id ?? null,
    categoryName: matchedCategory?.name ?? null,
    warrantyMonths: matchedCategory?.defaultWarrantyMonths ?? null,
    name,
    brand,
    model,
    serialNumber,
    sku,
    invoiceNumber,
    purchaseDate,
    purchasePriceCop,
    warnings,
    matchedFieldsCount,
  };
}
