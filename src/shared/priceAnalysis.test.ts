import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVariantPricing,
  filterHistoryByRange,
  getListingTotalCostInPaise,
  isListingStale,
} from './priceAnalysis';
import { DEMO_CATALOG } from './catalogData';
import type { ProductVariant } from './types';

test('analyzeVariantPricing returns calibrated Deal Score and skips missing observations', () => {
  const iphone128 = DEMO_CATALOG[0].variants[0];
  const analysis = analyzeVariantPricing(iphone128, 'all');

  assert.equal(analysis.bestRetailerId, 'flipkart');
  assert.equal(analysis.currentLowestInPaise, 5999900);
  assert.equal(analysis.bestTotalCostInPaise, 5999900);
  assert.equal(analysis.priceDifferenceInPaise, 200000);
  assert.equal(analysis.missingObservationsCount, 2);
  assert.ok(analysis.dealScore >= 0 && analysis.dealScore <= 100);
  assert.equal(analysis.breakdown.length, 4);
});

test('analyzeVariantPricing incorporates delivery charges into best total landed cost', () => {
  const chair = DEMO_CATALOG.find((p) => p.id === 'prod-sleepycat-ergo-chair');
  assert.ok(chair, 'Green Soul Zodiac chair product should exist in demo catalog');
  const chairAnalysis = analyzeVariantPricing(chair.variants[0], 'all');
  assert.equal(chairAnalysis.bestRetailerId, 'amazon_in');
  assert.equal(chairAnalysis.bestTotalCostInPaise, 949000);
  assert.equal(getListingTotalCostInPaise(chair.variants[0].listings[1]), 998900);
  assert.equal(chairAnalysis.priceDifferenceInPaise, 49900);

  // Verify delivery fee can flip the winner when base price is lower but shipping makes total higher
  const shippingFlipVariant: ProductVariant = {
    ...chair.variants[0],
    listings: [
      {
        ...chair.variants[0].listings[0],
        retailerId: 'amazon_in',
        retailerName: 'Amazon India',
        currentPriceInPaise: 105000,
        deliveryChargeInPaise: 0,
      },
      {
        ...chair.variants[0].listings[1],
        retailerId: 'flipkart',
        retailerName: 'Flipkart',
        currentPriceInPaise: 99900,
        deliveryChargeInPaise: 19900, // 119800 total
      },
    ],
  };
  const flipped = analyzeVariantPricing(shippingFlipVariant, 'all');
  assert.equal(flipped.bestRetailerId, 'amazon_in');
  assert.equal(flipped.bestTotalCostInPaise, 105000);
  assert.equal(flipped.priceDifferenceInPaise, 14800);
});

test('isListingStale flags timestamps older than 24 hours', () => {
  const refNow = Date.parse('2026-12-17T04:00:00.000Z');
  assert.equal(isListingStale('2026-12-14T10:00:00.000Z', refNow), true);
  assert.equal(isListingStale('2026-12-17T03:00:00.000Z', refNow), false);

  const yonex = DEMO_CATALOG.find((p) => p.id === 'prod-yonex-astrox-99');
  assert.ok(yonex, 'Yonex Astrox 99 should exist in demo catalog');
  const analysis = analyzeVariantPricing(yonex.variants[0], 'all');
  assert.equal(analysis.freshnessStatus, 'stale');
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
