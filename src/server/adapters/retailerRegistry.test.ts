import test from 'node:test';
import assert from 'node:assert/strict';
import { AmazonIndiaAdapter, FlipkartAdapter } from './retailerRegistry';

test('Retailer adapters enter labelled Demonstration Mode when API credentials are unset', () => {
  const prevAmz = process.env.AMAZON_PARTNER_TAG;
  const prevFk = process.env.FLIPKART_AFFILIATE_ID;
  delete process.env.AMAZON_PARTNER_TAG;
  delete process.env.FLIPKART_AFFILIATE_ID;

  const amz = new AmazonIndiaAdapter();
  const fk = new FlipkartAdapter();

  assert.equal(amz.isConfigured(), false);
  assert.equal(amz.getStatus().mode, 'demonstration');
  assert.equal(fk.isConfigured(), false);
  assert.equal(fk.getStatus().mode, 'demonstration');

  if (prevAmz) process.env.AMAZON_PARTNER_TAG = prevAmz;
  if (prevFk) process.env.FLIPKART_AFFILIATE_ID = prevFk;
});

test('Affiliate URL builders attach partner tags only when configured', () => {
  const amz = new AmazonIndiaAdapter();
  process.env.AMAZON_PARTNER_TAG = 'priceradar-21';
  const tagged = amz.buildAffiliateUrl('https://www.amazon.in/dp/B0DGJ7TG4Z');
  assert.equal(tagged.affiliateTagConfigured, true);
  assert.match(tagged.url, /tag=priceradar-21/);
  delete process.env.AMAZON_PARTNER_TAG;
});
