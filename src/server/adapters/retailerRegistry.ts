import crypto from 'node:crypto';
import type {
  DataSourceMode,
  ProductRecord,
  RetailerAdapterStatus,
  RetailerId,
} from '../../shared/types.ts';
import { inferCategoryFromKeywords } from '../../shared/categories.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TTLCache<T> {
  private store = new Map<string, CacheEntry<T>>();

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  size(): number {
    return this.store.size;
  }
}

export async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 250
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) break;
      const jitter = Math.floor(Math.random() * 80);
      const waitMs = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

export interface RetailerOfferSnapshot {
  retailerId: RetailerId;
  title?: string;
  brand?: string;
  modelNumber?: string;
  ean?: string;
  imageUrl?: string;
  productUrl?: string;
  currentPriceInPaise: number | null;
  mrpInPaise: number;
  deliveryChargeInPaise?: number | null;
  inStock: boolean;
  lastUpdated: string;
  sourceMode: DataSourceMode;
}

export interface DiscoveredCategoryFeed {
  retailerId: RetailerId;
  categoryName: string;
  feedUrl: string;
}

export interface RetailerAdapter {
  readonly retailerId: RetailerId;
  readonly retailerName: string;
  isConfigured(): boolean;
  getStatus(): RetailerAdapterStatus;
  buildAffiliateUrl(productUrl: string): { url: string; affiliateTagConfigured: boolean };
  fetchAuthorizedOffer(identifier: string): Promise<RetailerOfferSnapshot | null>;
  searchAuthorizedProducts(query: string, maxResults?: number): Promise<ProductRecord[]>;
}

const offerCache = new TTLCache<RetailerOfferSnapshot>();
const searchCache = new TTLCache<ProductRecord[]>();

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

/**
 * Generates AWS Signature Version 4 headers required by Amazon PA-API 5.0 (India marketplace).
 */
export function buildAmazonPaApiSignedHeaders(params: {
  host: string;
  region: string;
  target: string;
  payload: string;
  accessKey: string;
  secretKey: string;
  amzDate?: string;
}): Record<string, string> {
  const nowIso = params.amzDate ?? new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = nowIso.slice(0, 8);
  const service = 'ProductAdvertisingAPI';
  const canonicalUri =
    params.target.endsWith('GetItems') ? '/paapi5/getitems' : '/paapi5/searchitems';

  const canonicalHeaders =
    `content-encoding:amz-1.0\n` +
    `content-type:application/json; charset=utf-8\n` +
    `host:${params.host}\n` +
    `x-amz-date:${nowIso}\n` +
    `x-amz-target:${params.target}\n`;

  const signedHeaders = 'content-encoding;content-type;host;x-amz-date;x-amz-target';
  const payloadHash = sha256Hex(params.payload);
  const canonicalRequest = [
    'POST',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    nowIso,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    'content-encoding': 'amz-1.0',
    'content-type': 'application/json; charset=utf-8',
    host: params.host,
    'x-amz-date': nowIso,
    'x-amz-target': params.target,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export class AmazonIndiaAdapter implements RetailerAdapter {
  readonly retailerId = 'amazon_in' as const;
  readonly retailerName = 'Amazon India';
  private requestsToday = 0;
  private readonly dailyQuota = 8640;

  isConfigured(): boolean {
    return Boolean(
      process.env.AMAZON_PARTNER_TAG?.trim() &&
        process.env.AMAZON_ACCESS_KEY?.trim() &&
        process.env.AMAZON_SECRET_KEY?.trim()
    );
  }

  getStatus(): RetailerAdapterStatus {
    const configured = this.isConfigured();
    return {
      retailerId: this.retailerId,
      retailerName: this.retailerName,
      integrationPhase: 'active_adapter',
      credentialsConfigured: configured,
      mode: configured ? 'authorized_live_api' : 'demonstration',
      rateLimitPerMin: 60,
      requestsUsedToday: this.requestsToday,
      dailyQuotaLimit: this.dailyQuota,
      lastSyncAt: new Date().toISOString(),
      notes: configured
        ? 'Authorized Amazon PA-API 5.0 (AWS SigV4) credentials active.'
        : 'Running in Demonstration Mode. Set AMAZON_PARTNER_TAG, AMAZON_ACCESS_KEY, and AMAZON_SECRET_KEY for live Amazon India PA-API 5.0 sync.',
    };
  }

  buildAffiliateUrl(productUrl: string): { url: string; affiliateTagConfigured: boolean } {
    const tag = process.env.AMAZON_PARTNER_TAG?.trim();
    if (!tag) {
      return { url: productUrl, affiliateTagConfigured: false };
    }
    try {
      const u = new URL(productUrl);
      u.searchParams.set('tag', tag);
      return { url: u.toString(), affiliateTagConfigured: true };
    } catch {
      return { url: productUrl, affiliateTagConfigured: false };
    }
  }

  private async callPaApi(
    operation: 'GetItems' | 'SearchItems',
    body: Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    if (!this.isConfigured()) return null;

    const host = process.env.AMAZON_PAAPI_HOST?.trim() || 'webservices.amazon.in';
    const region = process.env.AMAZON_PAAPI_REGION?.trim() || 'eu-west-1';
    const accessKey = process.env.AMAZON_ACCESS_KEY!.trim();
    const secretKey = process.env.AMAZON_SECRET_KEY!.trim();
    const partnerTag = process.env.AMAZON_PARTNER_TAG!.trim();

    const payloadObj = {
      PartnerTag: partnerTag,
      PartnerType: 'Associates',
      Marketplace: 'www.amazon.in',
      ...body,
    };
    const payload = JSON.stringify(payloadObj);
    const target = `com.amazon.paapi5.v1.ProductAdvertisingAPIv1.${operation}`;
    const endpoint =
      operation === 'GetItems'
        ? `https://${host}/paapi5/getitems`
        : `https://${host}/paapi5/searchitems`;

    this.requestsToday += 1;
    const headers = buildAmazonPaApiSignedHeaders({
      host,
      region,
      target,
      payload,
      accessKey,
      secretKey,
    });

    return withExponentialBackoff(async () => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: payload,
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) {
        throw new Error(`Amazon PA-API ${operation} returned HTTP ${response.status}`);
      }
      return (await response.json()) as Record<string, unknown>;
    });
  }

  async fetchAuthorizedOffer(asin: string): Promise<RetailerOfferSnapshot | null> {
    const cacheKey = `amz:${asin}`;
    const cached = offerCache.get(cacheKey);
    if (cached) return cached;
    if (!this.isConfigured()) return null;

    const raw = await this.callPaApi('GetItems', {
      ItemIds: [asin],
      Resources: [
        'ItemInfo.Title',
        'ItemInfo.ByLineInfo',
        'ItemInfo.ExternalIds',
        'ItemInfo.ManufactureInfo',
        'Images.Primary.Large',
        'Offers.Listings.Price',
        'Offers.Listings.SavingBasis',
        'Offers.Listings.Availability.Type',
      ],
    });
    const itemsResult = raw?.ItemsResult as { Items?: Array<Record<string, unknown>> } | undefined;
    const item = itemsResult?.Items?.[0];
    if (!item) return null;

    const offers = item.Offers as { Listings?: Array<Record<string, unknown>> } | undefined;
    const listing = offers?.Listings?.[0];
    const price = (listing?.Price as { Amount?: number } | undefined)?.Amount;
    const mrp = (listing?.SavingBasis as { Amount?: number } | undefined)?.Amount;
    const itemInfo = item.ItemInfo as Record<string, Record<string, unknown>> | undefined;

    const snapshot: RetailerOfferSnapshot = {
      retailerId: 'amazon_in',
      title: String((itemInfo?.Title as { DisplayValue?: string } | undefined)?.DisplayValue ?? asin),
      brand: String(
        ((itemInfo?.ByLineInfo as { Brand?: { DisplayValue?: string } } | undefined)?.Brand
          ?.DisplayValue) ?? ''
      ),
      currentPriceInPaise: typeof price === 'number' ? Math.round(price * 100) : null,
      mrpInPaise: typeof mrp === 'number' ? Math.round(mrp * 100) : 0,
      inStock: Boolean(listing),
      productUrl: String(item.DetailPageURL ?? `https://www.amazon.in/dp/${asin}`),
      lastUpdated: new Date().toISOString(),
      sourceMode: 'authorized_live_api',
    };
    offerCache.set(cacheKey, snapshot, 5 * 60 * 1000);
    return snapshot;
  }

  async searchAuthorizedProducts(query: string, maxResults = 10): Promise<ProductRecord[]> {
    const cacheKey = `amz:search:${query.toLowerCase()}:${maxResults}`;
    const cached = searchCache.get(cacheKey);
    if (cached) return cached;
    if (!this.isConfigured()) return [];

    const raw = await this.callPaApi('SearchItems', {
      Keywords: query,
      ItemCount: Math.min(10, Math.max(1, maxResults)),
      Resources: [
        'ItemInfo.Title',
        'ItemInfo.ByLineInfo',
        'ItemInfo.ExternalIds',
        'ItemInfo.ManufactureInfo',
        'Images.Primary.Large',
        'Offers.Listings.Price',
        'Offers.Listings.SavingBasis',
        'Offers.Listings.Availability.Message',
      ],
    });

    const searchResult = raw?.SearchResult as { Items?: Array<Record<string, unknown>> } | undefined;
    const items = searchResult?.Items ?? [];
    const nowIso = new Date().toISOString();

    const normalized: ProductRecord[] = items.map((item) => {
      const asin = String(item.ASIN ?? '');
      const itemInfo = item.ItemInfo as Record<string, Record<string, unknown>> | undefined;
      const title = String(
        (itemInfo?.Title as { DisplayValue?: string } | undefined)?.DisplayValue ?? `Amazon Item ${asin}`
      );
      const brand = String(
        (itemInfo?.ByLineInfo as { Brand?: { DisplayValue?: string } } | undefined)?.Brand
          ?.DisplayValue ?? 'Generic'
      );
      const modelNumber = String(
        (itemInfo?.ManufactureInfo as { Model?: { DisplayValue?: string } } | undefined)?.Model
          ?.DisplayValue ?? asin
      );
      const eanList = (
        itemInfo?.ExternalIds as { EANs?: { DisplayValues?: string[] } } | undefined
      )?.EANs?.DisplayValues;
      const listingsArr = (item.Offers as { Listings?: Array<Record<string, unknown>> } | undefined)
        ?.Listings;
      const offer = listingsArr?.[0];
      const priceAmt = (offer?.Price as { Amount?: number } | undefined)?.Amount;
      const mrpAmt = (offer?.SavingBasis as { Amount?: number } | undefined)?.Amount;
      const imgUrl = (
        item.Images as { Primary?: { Large?: { URL?: string } } } | undefined
      )?.Primary?.Large?.URL;
      const cat = inferCategoryFromKeywords(title);

      const pricePaise = typeof priceAmt === 'number' ? Math.round(priceAmt * 100) : null;
      const mrpPaise =
        typeof mrpAmt === 'number' ? Math.round(mrpAmt * 100) : (pricePaise ?? 0);

      return {
        id: `prod-amz-${asin.toLowerCase()}`,
        slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${asin.toLowerCase()}`,
        name: title,
        brand,
        category: cat.slug,
        categoryLabel: cat.label,
        shortDescription: `${brand} verified listing discovered via Amazon India PA-API 5.0.`,
        tags: [brand, cat.label],
        trending: false,
        featuredDeal: false,
        status: 'active',
        matchStatus: 'single_retailer',
        createdAt: nowIso,
        updatedAt: nowIso,
        variants: [
          {
            variantId: `var-amz-${asin.toLowerCase()}`,
            sku: asin,
            modelNumber,
            asin,
            ean: eanList?.[0],
            color: 'Standard',
            imageUrl: imgUrl,
            svgKind: 'ssd',
            specs: { ASIN: asin, Model: modelNumber },
            listings: [
              {
                retailerId: 'amazon_in',
                retailerName: 'Amazon India',
                sellerName: 'Amazon India Marketplace',
                currentPriceInPaise: pricePaise,
                mrpInPaise: mrpPaise,
                deliveryChargeInPaise: 0,
                inStock: pricePaise !== null,
                stockLabel: pricePaise !== null ? 'In Stock' : 'Unavailable',
                deliveryEstimate: 'Check Amazon India checkout',
                rating: null,
                reviewCount: null,
                productUrl: String(item.DetailPageURL ?? `https://www.amazon.in/dp/${asin}`),
                officialProductUrl: `https://www.amazon.in/dp/${asin}`,
                affiliateTagConfigured: true,
                lastUpdated: nowIso,
                sourceMode: 'authorized_live_api',
              },
            ],
            priceHistory:
              pricePaise !== null
                ? [
                    {
                      date: nowIso.slice(0, 10),
                      amazonPriceInPaise: pricePaise,
                      flipkartPriceInPaise: null,
                    },
                  ]
                : [],
          },
        ],
      };
    });

    searchCache.set(cacheKey, normalized, 5 * 60 * 1000);
    return normalized;
  }
}

export class FlipkartAdapter implements RetailerAdapter {
  readonly retailerId = 'flipkart' as const;
  readonly retailerName = 'Flipkart';
  private requestsToday = 0;
  private readonly dailyQuota = 50000;

  isConfigured(): boolean {
    return Boolean(
      process.env.FLIPKART_AFFILIATE_ID?.trim() && process.env.FLIPKART_AFFILIATE_TOKEN?.trim()
    );
  }

  getStatus(): RetailerAdapterStatus {
    const configured = this.isConfigured();
    return {
      retailerId: this.retailerId,
      retailerName: this.retailerName,
      integrationPhase: 'active_adapter',
      credentialsConfigured: configured,
      mode: configured ? 'authorized_live_api' : 'demonstration',
      rateLimitPerMin: 100,
      requestsUsedToday: this.requestsToday,
      dailyQuotaLimit: this.dailyQuota,
      lastSyncAt: new Date().toISOString(),
      notes: configured
        ? 'Authorized Flipkart Affiliate API & Category Feed credentials active.'
        : 'Running in Demonstration Mode. Set FLIPKART_AFFILIATE_ID and FLIPKART_AFFILIATE_TOKEN for live Flipkart feed sync.',
    };
  }

  buildAffiliateUrl(productUrl: string): { url: string; affiliateTagConfigured: boolean } {
    const affid = process.env.FLIPKART_AFFILIATE_ID?.trim();
    if (!affid) {
      return { url: productUrl, affiliateTagConfigured: false };
    }
    try {
      const u = new URL(productUrl);
      u.searchParams.set('affid', affid);
      return { url: u.toString(), affiliateTagConfigured: true };
    } catch {
      return { url: productUrl, affiliateTagConfigured: false };
    }
  }

  async discoverCategoryFeeds(): Promise<DiscoveredCategoryFeed[]> {
    if (!this.isConfigured()) return [];
    const affid = process.env.FLIPKART_AFFILIATE_ID!.trim();
    const token = process.env.FLIPKART_AFFILIATE_TOKEN!.trim();
    this.requestsToday += 1;

    return withExponentialBackoff(async () => {
      const response = await fetch(
        `https://affiliate-api.flipkart.net/affiliate/api/${encodeURIComponent(affid)}.json`,
        {
          headers: { 'Fk-Affiliate-Id': affid, 'Fk-Affiliate-Token': token },
          signal: AbortSignal.timeout(6500),
        }
      );
      if (!response.ok) {
        throw new Error(`Flipkart directory API returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        apiGroups?: {
          affiliate?: {
            apiListings?: Record<
              string,
              { availableVariants?: { 'v1.1.0'?: { get?: string } } }
            >;
          };
        };
      };
      const listings = data.apiGroups?.affiliate?.apiListings ?? {};
      return Object.entries(listings)
        .map(([categoryName, meta]) => ({
          retailerId: 'flipkart' as const,
          categoryName,
          feedUrl: meta.availableVariants?.['v1.1.0']?.get ?? '',
        }))
        .filter((item) => Boolean(item.feedUrl));
    });
  }

  async fetchAuthorizedOffer(fsn: string): Promise<RetailerOfferSnapshot | null> {
    const cacheKey = `fk:${fsn}`;
    const cached = offerCache.get(cacheKey);
    if (cached) return cached;
    if (!this.isConfigured()) return null;

    const affid = process.env.FLIPKART_AFFILIATE_ID!.trim();
    const token = process.env.FLIPKART_AFFILIATE_TOKEN!.trim();
    this.requestsToday += 1;

    return withExponentialBackoff(async () => {
      const response = await fetch(
        `https://affiliate-api.flipkart.net/affiliate/1.0/product.json?id=${encodeURIComponent(fsn)}`,
        {
          headers: {
            'Fk-Affiliate-Id': affid,
            'Fk-Affiliate-Token': token,
          },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!response.ok) {
        throw new Error(`Flipkart API responded with HTTP ${response.status}`);
      }
      const payload = (await response.json()) as {
        productBaseInfoV1?: {
          title?: string;
          productBrand?: string;
          productUrl?: string;
          flipkartSpecialPrice?: { amount?: number };
          maximumRetailPrice?: { amount?: number };
          inStock?: boolean;
          imageUrls?: { '400x400'?: string };
        };
        productShippingInfoV1?: {
          shippingCharges?: { amount?: number };
        };
      };
      const base = payload.productBaseInfoV1;
      if (!base) return null;

      const ship = payload.productShippingInfoV1?.shippingCharges?.amount;
      const snapshot: RetailerOfferSnapshot = {
        retailerId: 'flipkart',
        title: base.title,
        brand: base.productBrand,
        imageUrl: base.imageUrls?.['400x400'],
        productUrl: base.productUrl,
        currentPriceInPaise:
          typeof base.flipkartSpecialPrice?.amount === 'number'
            ? Math.round(base.flipkartSpecialPrice.amount * 100)
            : null,
        mrpInPaise:
          typeof base.maximumRetailPrice?.amount === 'number'
            ? Math.round(base.maximumRetailPrice.amount * 100)
            : 0,
        deliveryChargeInPaise: typeof ship === 'number' ? Math.round(ship * 100) : 0,
        inStock: Boolean(base.inStock),
        lastUpdated: new Date().toISOString(),
        sourceMode: 'authorized_live_api',
      };
      offerCache.set(cacheKey, snapshot, 5 * 60 * 1000);
      return snapshot;
    });
  }

  async searchAuthorizedProducts(query: string, maxResults = 10): Promise<ProductRecord[]> {
    const cacheKey = `fk:search:${query.toLowerCase()}:${maxResults}`;
    const cached = searchCache.get(cacheKey);
    if (cached) return cached;
    if (!this.isConfigured()) return [];

    const affid = process.env.FLIPKART_AFFILIATE_ID!.trim();
    const token = process.env.FLIPKART_AFFILIATE_TOKEN!.trim();
    this.requestsToday += 1;

    return withExponentialBackoff(async () => {
      const response = await fetch(
        `https://affiliate-api.flipkart.net/affiliate/1.0/search.json?query=${encodeURIComponent(query)}&resultCount=${Math.min(10, Math.max(1, maxResults))}`,
        {
          headers: {
            'Fk-Affiliate-Id': affid,
            'Fk-Affiliate-Token': token,
          },
          signal: AbortSignal.timeout(6500),
        }
      );
      if (!response.ok) {
        throw new Error(`Flipkart Search API returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        products?: Array<{
          productBaseInfoV1?: {
            productId?: string;
            title?: string;
            productDescription?: string;
            productBrand?: string;
            categoryPath?: string;
            productUrl?: string;
            flipkartSpecialPrice?: { amount?: number };
            maximumRetailPrice?: { amount?: number };
            inStock?: boolean;
            imageUrls?: { '400x400'?: string; '800x800'?: string };
            attributes?: { color?: string; storage?: string; size?: string };
          };
          productShippingInfoV1?: {
            shippingCharges?: { amount?: number };
            estimatedDeliveryTime?: string;
          };
        }>;
      };

      const nowIso = new Date().toISOString();
      const results: ProductRecord[] = (data.products ?? []).map((p) => {
        const b = p.productBaseInfoV1 ?? {};
        const pid = b.productId ?? `${Date.now()}`;
        const title = b.title ?? `Flipkart Product ${pid}`;
        const brand = b.productBrand ?? 'Generic';
        const pricePaise =
          typeof b.flipkartSpecialPrice?.amount === 'number'
            ? Math.round(b.flipkartSpecialPrice.amount * 100)
            : null;
        const mrpPaise =
          typeof b.maximumRetailPrice?.amount === 'number'
            ? Math.round(b.maximumRetailPrice.amount * 100)
            : (pricePaise ?? 0);
        const shipAmt = p.productShippingInfoV1?.shippingCharges?.amount;
        const cat = inferCategoryFromKeywords(`${title} ${b.categoryPath ?? ''}`);

        return {
          id: `prod-fk-${pid.toLowerCase()}`,
          slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${pid.toLowerCase()}`,
          name: title,
          brand,
          category: cat.slug,
          categoryLabel: cat.label,
          subcategory: b.categoryPath?.split('>').pop()?.trim(),
          shortDescription: b.productDescription || `${brand} listing from Flipkart Affiliate API.`,
          tags: [brand, cat.label],
          trending: false,
          featuredDeal: false,
          status: 'active',
          matchStatus: 'single_retailer',
          createdAt: nowIso,
          updatedAt: nowIso,
          variants: [
            {
              variantId: `var-fk-${pid.toLowerCase()}`,
              sku: pid,
              modelNumber: pid,
              fsn: pid,
              storage: b.attributes?.storage || undefined,
              size: b.attributes?.size || undefined,
              color: b.attributes?.color || 'Standard',
              imageUrl: b.imageUrls?.['800x800'] || b.imageUrls?.['400x400'],
              svgKind: 'ssd',
              specs: { FSN: pid, CategoryPath: b.categoryPath ?? cat.label },
              listings: [
                {
                  retailerId: 'flipkart',
                  retailerName: 'Flipkart',
                  sellerName: 'Flipkart Marketplace',
                  currentPriceInPaise: pricePaise,
                  mrpInPaise: mrpPaise,
                  deliveryChargeInPaise: typeof shipAmt === 'number' ? Math.round(shipAmt * 100) : 0,
                  inStock: Boolean(b.inStock),
                  stockLabel: b.inStock ? 'In Stock' : 'Out of Stock',
                  deliveryEstimate:
                    p.productShippingInfoV1?.estimatedDeliveryTime || 'Check Flipkart checkout',
                  rating: null,
                  reviewCount: null,
                  productUrl: b.productUrl || `https://www.flipkart.com/p/itm?pid=${pid}`,
                  officialProductUrl: `https://www.flipkart.com/p/itm?pid=${pid}`,
                  affiliateTagConfigured: true,
                  lastUpdated: nowIso,
                  sourceMode: 'authorized_live_api',
                },
              ],
              priceHistory:
                pricePaise !== null
                  ? [
                      {
                        date: nowIso.slice(0, 10),
                        amazonPriceInPaise: null,
                        flipkartPriceInPaise: pricePaise,
                      },
                    ]
                  : [],
            },
          ],
        };
      });

      searchCache.set(cacheKey, results, 5 * 60 * 1000);
      return results;
    });
  }
}

export const ACTIVE_RETAILER_ADAPTERS: {
  amazon_in: AmazonIndiaAdapter;
  flipkart: FlipkartAdapter;
} = {
  amazon_in: new AmazonIndiaAdapter(),
  flipkart: new FlipkartAdapter(),
};

export const PLANNED_RETAILER_STATUSES: RetailerAdapterStatus[] = [
  {
    retailerId: 'croma',
    retailerName: 'Croma',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 30,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Adapter slot ready for authorized Tata Digital / Croma partner feed.',
  },
  {
    retailerId: 'reliance_digital',
    retailerName: 'Reliance Digital',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 30,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Adapter slot ready for authorized Reliance Retail feed.',
  },
  {
    retailerId: 'vijay_sales',
    retailerName: 'Vijay Sales',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 30,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Planned electronics partner integration.',
  },
  {
    retailerId: 'samsung_in',
    retailerName: 'Samsung India',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 40,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Planned official brand store catalog feed.',
  },
  {
    retailerId: 'apple_in',
    retailerName: 'Apple Store India',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 40,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Planned MRP & educational pricing feed.',
  },
  {
    retailerId: 'myntra',
    retailerName: 'Myntra',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 45,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Planned fashion & lifestyle affiliate feed.',
  },
  {
    retailerId: 'meesho',
    retailerName: 'Meesho',
    integrationPhase: 'planned_adapter',
    credentialsConfigured: false,
    mode: 'demonstration',
    rateLimitPerMin: 45,
    lastSyncAt: '2026-12-17T03:30:00.000Z',
    notes: 'Planned value commerce feed.',
  },
];

export function getAllRetailerStatuses(): RetailerAdapterStatus[] {
  return [
    ACTIVE_RETAILER_ADAPTERS.amazon_in.getStatus(),
    ACTIVE_RETAILER_ADAPTERS.flipkart.getStatus(),
    ...PLANNED_RETAILER_STATUSES,
  ];
}

export function getCacheStats() {
  return {
    cachedEntries: offerCache.size() + searchCache.size(),
  };
}
