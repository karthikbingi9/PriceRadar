import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AmazonIndiaAdapter,
  FlipkartAdapter,
  buildAmazonPaApiSignedHeaders,
} from './retailerRegistry';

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

test('buildAmazonPaApiSignedHeaders constructs deterministic AWS SigV4 Authorization headers', () => {
  const headers = buildAmazonPaApiSignedHeaders({
    host: 'webservices.amazon.in',
    region: 'eu-west-1',
    target: 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems',
    payload: JSON.stringify({ Keywords: 'iphone 16' }),
    accessKey: 'AKIAEXAMPLEACCESSKEY',
    secretKey: 'examplesecretkey1234567890',
    amzDate: '20261217T040000Z',
  });

  assert.equal(headers['x-amz-date'], '20261217T040000Z');
  assert.match(
    headers.Authorization,
    /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLEACCESSKEY\/20261217\/eu-west-1\/ProductAdvertisingAPI\/aws4_request, SignedHeaders=content-encoding;content-type;host;x-amz-date;x-amz-target, Signature=[a-f0-9]{64}$/
  );
});
