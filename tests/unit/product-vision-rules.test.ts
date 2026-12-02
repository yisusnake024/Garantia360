import test from 'node:test';
import assert from 'node:assert/strict';
import {
  type ProductVisionCategoryOption,
  matchCategoryFromVision,
  normalizeExtractedCop,
  normalizeExtractedDate,
  normalizeProductVisionResult,
  sanitizeExtractedString,
} from '../../server/modules/products/product-vision.rules.ts';

const SAMPLE_CATEGORIES: ProductVisionCategoryOption[] = [
  {
    id: 1,
    slug: 'electrodomesticos-mayores',
    name: 'Electrodomésticos mayores',
    defaultWarrantyMonths: 12,
  },
  {
    id: 2,
    slug: 'tecnologia-computo',
    name: 'Tecnología y Cómputo',
    defaultWarrantyMonths: 12,
  },
  {
    id: 3,
    slug: 'celulares-dispositivos-moviles',
    name: 'Celulares y Dispositivos Móviles',
    defaultWarrantyMonths: 12,
  },
];

test('sanitizeExtractedString strips placeholder strings and whitespace', () => {
  assert.equal(sanitizeExtractedString('  N/A ', 80), null);
  assert.equal(sanitizeExtractedString('No visible', 80), null);
  assert.equal(sanitizeExtractedString('  Samsung   Galaxy S24  ', 80), 'Samsung Galaxy S24');
});

test('normalizeExtractedDate validates real calendar dates and rejects future dates', () => {
  const ref = new Date('2026-06-15T12:00:00Z');
  assert.equal(normalizeExtractedDate('2026-05-20', ref), '2026-05-20');
  assert.equal(normalizeExtractedDate('2026-02-30', ref), null);
  assert.equal(normalizeExtractedDate('2027-01-01', ref), null);
  assert.equal(normalizeExtractedDate('20/05/2026', ref), null);
});

test('normalizeExtractedCop enforces non-negative COP integers', () => {
  assert.equal(normalizeExtractedCop(2499900.4), 2499900);
  assert.equal(normalizeExtractedCop(-100), null);
  assert.equal(normalizeExtractedCop('abc'), null);
});

test('matchCategoryFromVision matches exact slug and fallback category names', () => {
  const bySlug = matchCategoryFromVision('tecnologia-computo', null, SAMPLE_CATEGORIES);
  assert.equal(bySlug?.id, 2);

  const byName = matchCategoryFromVision(
    'unknown-slug',
    'Celulares y Dispositivos Móviles',
    SAMPLE_CATEGORIES
  );
  assert.equal(byName?.id, 3);
});

test('normalizeProductVisionResult maps valid product plate and computes matchedFieldsCount', () => {
  const result = normalizeProductVisionResult(
    {
      isValidProductOrInvoice: true,
      detectedSourceType: 'ETIQUETA_SERIAL',
      confidence: 'ALTA',
      validationSummary: 'Etiqueta técnica legible de lavadora.',
      suggestedCategorySlug: 'electrodomesticos-mayores',
      name: 'Lavadora Carga Frontal 18kg',
      brand: 'LG',
      model: 'WM18WV6',
      serialNumber: ' sn-99887766 ',
      sku: 'N/A',
      invoiceNumber: null,
      purchaseDate: null,
      purchasePriceCop: null,
      warnings: ['No se observa factura para extraer precio en COP.'],
    },
    SAMPLE_CATEGORIES,
    new Date('2026-06-15T12:00:00Z')
  );

  assert.equal(result.isValidProductOrInvoice, true);
  assert.equal(result.detectedSourceType, 'ETIQUETA_SERIAL');
  assert.equal(result.categoryId, 1);
  assert.equal(result.serialNumber, 'SN-99887766');
  assert.equal(result.sku, null);
  assert.equal(result.matchedFieldsCount, 5);
  assert.equal(result.warnings.length, 1);
});

test('normalizeProductVisionResult handles invalid non-product photos cleanly', () => {
  const result = normalizeProductVisionResult(
    {
      isValidProductOrInvoice: false,
      detectedSourceType: 'DESCONOCIDO',
      confidence: 'BAJA',
      validationSummary: 'La fotografía no muestra un producto ni factura legible.',
      warnings: ['Sube una foto más enfocada del producto o etiqueta.'],
    },
    SAMPLE_CATEGORIES
  );

  assert.equal(result.isValidProductOrInvoice, false);
  assert.equal(result.matchedFieldsCount, 0);
  assert.equal(result.categoryId, null);
});
