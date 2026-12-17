import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndParseProductUrl } from './urlSecurity';

test('validateAndParseProductUrl accepts valid Amazon.in and Flipkart.com URLs and extracts IDs', () => {
  const amz = validateAndParseProductUrl('https://www.amazon.in/Apple-iPhone-16/dp/B0DGJ7TG4Z?ref=123');
  assert.equal(amz.valid, true);
  assert.equal(amz.retailerId, 'amazon_in');
  assert.equal(amz.asin, 'B0DGJ7TG4Z');

  const fk = validateAndParseProductUrl('https://www.flipkart.com/apple-iphone-16/p/itm683c59?pid=MOBH4DQFG5H8X9YZ');
  assert.equal(fk.valid, true);
  assert.equal(fk.retailerId, 'flipkart');
  assert.equal(fk.flipkartId, 'MOBH4DQFG5H8X9YZ');
});

test('validateAndParseProductUrl blocks SSRF private/metadata URLs and unapproved domains', () => {
  assert.equal(validateAndParseProductUrl('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateAndParseProductUrl('http://127.0.0.1:3000/api/metrics').valid, false);
  assert.equal(validateAndParseProductUrl('http://localhost:6379/').valid, false);
  assert.equal(validateAndParseProductUrl('javascript:alert(1)').valid, false);
  assert.equal(validateAndParseProductUrl('https://evil-tracker.example.com/dp/B0DGJ7TG4Z').valid, false);
});
