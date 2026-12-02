import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colombianDocumentNumberSchema,
  colombianNitSchema,
  colombianPhoneSchema,
  copAmountSchema,
  formatCop,
  normalizeNit,
} from '../../shared/schemas/common.ts';

test('colombianNitSchema accepts valid 9-digit NITs with or without check digit', () => {
  assert.equal(colombianNitSchema.safeParse('900123456-7').success, true);
  assert.equal(colombianNitSchema.safeParse('890900608').success, true);
  assert.equal(colombianNitSchema.safeParse('12345').success, false);
  assert.equal(colombianNitSchema.safeParse('900123456-AB').success, false);
});

test('colombianPhoneSchema validates Colombian mobile and landline numbers', () => {
  assert.equal(colombianPhoneSchema.safeParse('3104567890').success, true);
  assert.equal(colombianPhoneSchema.safeParse('+573001112233').success, true);
  assert.equal(colombianPhoneSchema.safeParse('6015551234').success, true);
  assert.equal(colombianPhoneSchema.safeParse('123').success, false);
});

test('colombianDocumentNumberSchema accepts CC and alphanumeric passports', () => {
  assert.equal(colombianDocumentNumberSchema.safeParse('1020304050').success, true);
  assert.equal(colombianDocumentNumberSchema.safeParse('AB123456').success, true);
  assert.equal(colombianDocumentNumberSchema.safeParse('12$%').success, false);
});

test('copAmountSchema enforces integer non-negative Colombian pesos', () => {
  assert.equal(copAmountSchema.parse('1850000'), 1850000);
  assert.equal(copAmountSchema.safeParse(-100).success, false);
  assert.equal(copAmountSchema.safeParse(1500.5).success, false);
});

test('formatCop and normalizeNit format Colombian commercial strings cleanly', () => {
  const formatted = formatCop(1250000);
  assert.ok(formatted.includes('1.250.000'));
  assert.equal(normalizeNit(' 900123456-7 '), '900123456-7');
});
