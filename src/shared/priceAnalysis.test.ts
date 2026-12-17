import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVariantPricing, filterHistoryByRange } from './priceAnalysis';
import { DEMO_CATALOG } from './catalogData';
import type { ProductVariant } from './types';

test('analyzeVariantPricing returns calibrated Deal Score and skips missing observations', () => {
  const iphone128 = DEMO_CATALOG[0].variants[0];
  const analysis = analyzeVariantPricing(iphone128, 'all');

  assert.equal(analysis.bestRetailerId, 'flipkart');
  assert.equal(analysis.currentLowestInPaise, 5999900);
  assert.equal(analysis.missingObservationsCount, 2);
  assert.ok(analysis.dealScore >= 0 && analysis.dealScore <= 100);
  assert.equal(analysis.breakdown.length, 4);
});

test('analyzeVariantPricing flags Insufficient Historical Data when observations < 7', () => {
  const sparseVariant: ProductVariant = {
    ...DEMO_CATALOG[0].variants[0],
    priceHistory: DEMO_CATALOG[0].variants[0].priceHistory.slice(-3),
  };
  const analysis = analyzeVariantPricing(sparseVariant, 'all');
  assert.equal(analysis.recommendation, 'Insufficient Historical Data');
  assert.equal(analysis.validObservationsCount, 3);
});

test('filterHistoryByRange slices to requested days window', () => {
  const history = DEMO_CATALOG[0].variants[0].priceHistory;
  assert.equal(filterHistoryByRange(history, '7d').length, 7);
  assert.equal(filterHistoryByRange(history, '30d').length, 30);
  assert.equal(filterHistoryByRange(history, '90d').length, 90);
});
