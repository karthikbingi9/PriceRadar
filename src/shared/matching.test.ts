import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areVariantsCompatible,
  parseNaturalLanguageQuery,
  searchCatalogProducts,
  suggestQueryCorrection,
} from './matching';
import { DEMO_CATALOG } from './catalogData';

test('areVariantsCompatible rejects differing model numbers and differing storage configurations', () => {
  const v128 = DEMO_CATALOG[0].variants[0];
  const v256 = DEMO_CATALOG[0].variants[1];
  const modelDiff = areVariantsCompatible(v128, v256);
  assert.equal(modelDiff.compatible, false);
  assert.match(modelDiff.reason, /Model mismatch/i);

  const sameModelDiffStorage = { ...v128, storage: '256GB' };
  const storageDiff = areVariantsCompatible(v128, sameModelDiffStorage);
  assert.equal(storageDiff.compatible, false);
  assert.match(storageDiff.reason, /Storage configuration mismatch/i);
});

test('searchCatalogProducts matches ASIN and fuzzy product typos', () => {
  const asinMatch = searchCatalogProducts(DEMO_CATALOG, 'B0DGJ7TG4Z');
  assert.equal(asinMatch.length, 1);
  assert.equal(asinMatch[0].product.id, 'prod-iphone-16');

  const fuzzyMatch = searchCatalogProducts(DEMO_CATALOG, 'Macbok Air');
  assert.ok(fuzzyMatch.length >= 1);
  assert.equal(fuzzyMatch[0].product.id, 'prod-macbook-air-m3');
});

test('searchCatalogProducts matches approved Amazon product URL', () => {
  const urlMatch = searchCatalogProducts(DEMO_CATALOG, 'https://www.amazon.in/dp/B09XS7JWHH');
  assert.equal(urlMatch.length, 1);
  assert.equal(urlMatch[0].product.id, 'prod-sony-xm5');
});

test('parseNaturalLanguageQuery extracts max/min price constraints and inferred categories', () => {
  const parsed = parseNaturalLanguageQuery('best laptop under 85000');
  assert.equal(parsed.maxPriceRupees, 85000);
  assert.equal(parsed.inferredCategory, 'laptops');
  assert.equal(parsed.cleanQuery, 'best laptop');
});

test('suggestQueryCorrection suggests closest vocabulary correction for typos', () => {
  const suggestion = suggestQueryCorrection(DEMO_CATALOG, 'iphne');
  assert.equal(suggestion, 'iphone');
});
