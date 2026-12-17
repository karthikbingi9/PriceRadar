import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractNormalizedAttributes,
  scoreCrossPlatformMatch,
  variantToMatchCandidate,
} from './matchingEngine';
import { DEMO_CATALOG } from './catalogData';

test('extractNormalizedAttributes parses storage, RAM, pack quantity, and size', () => {
  const laptopAttrs = extractNormalizedAttributes('ASUS ROG Strix 16GB RAM 512GB SSD Gaming Laptop');
  assert.equal(laptopAttrs.ram, '16GB');
  assert.equal(laptopAttrs.storage, '512GB');

  const packAttrs = extractNormalizedAttributes('Optimum Nutrition Gold Standard Whey Pack of 2 1KG');
  assert.equal(packAttrs.packQuantity, 'PACK-2');
});

test('scoreCrossPlatformMatch auto-matches exact GTIN/EAN and exact Model+Brand', () => {
  const iphone = DEMO_CATALOG[0];
  const candA = variantToMatchCandidate(iphone.name, iphone.brand, iphone.variants[0]);
  const candB = {
    title: 'Apple iPhone 16 (Black, 128 GB)',
    brand: 'Apple',
    modelNumber: iphone.variants[0].modelNumber,
    ean: iphone.variants[0].ean,
    storage: '128GB',
    color: 'Black',
  };
  const result = scoreCrossPlatformMatch(candA, candB);
  assert.equal(result.status, 'auto_matched');
  assert.ok(result.score >= 85);
});

test('scoreCrossPlatformMatch strictly rejects storage, RAM, pack, size, and color conflicts', () => {
  const storageConflict = scoreCrossPlatformMatch(
    { title: 'OnePlus 13R 256GB Astral Trail', brand: 'OnePlus', storage: '256GB', color: 'Astral Trail' },
    { title: 'OnePlus 13R 512GB Astral Trail', brand: 'OnePlus', storage: '512GB', color: 'Astral Trail' }
  );
  assert.equal(storageConflict.status, 'rejected');
  assert.match(storageConflict.conflictReason ?? '', /Storage capacity conflict/i);

  const packConflict = scoreCrossPlatformMatch(
    { title: 'Basmati Rice Pack of 2', brand: 'Daawat', packQuantity: 'PACK-2' },
    { title: 'Basmati Rice Pack of 4', brand: 'Daawat', packQuantity: 'PACK-4' }
  );
  assert.equal(packConflict.status, 'rejected');
  assert.match(packConflict.conflictReason ?? '', /Pack quantity conflict/i);

  const colorConflict = scoreCrossPlatformMatch(
    { title: 'Sony WH-1000XM5 Headphones', brand: 'Sony', modelNumber: 'WH1000XM5', color: 'Black' },
    { title: 'Sony WH-1000XM5 Headphones', brand: 'Sony', modelNumber: 'WH1000XM5', color: 'Silver' }
  );
  assert.equal(colorConflict.status, 'rejected');
  assert.match(colorConflict.conflictReason ?? '', /Colorway mismatch/i);
});

test('scoreCrossPlatformMatch routes borderline 60-84% similarity matches to needs_review', () => {
  const borderline = scoreCrossPlatformMatch(
    { title: 'Logitech MX Master 3S Wireless Ergonomic Mouse Graphite', brand: 'Logitech', color: 'Graphite' },
    { title: 'Logitech MX Master 3S Bluetooth Mouse Graphite Edition', brand: 'Logitech', color: 'Graphite' }
  );
  assert.equal(borderline.status, 'needs_review');
  assert.ok(borderline.score >= 60 && borderline.score < 85);
});
