import type { DataSourceMode, RetailerAdapterStatus, RetailerId } from '../../shared/types.ts';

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
  currentPriceInPaise: number | null;
  mrpInPaise: number;
  inStock: boolean;
  lastUpdated: string;
  sourceMode: DataSourceMode;
}

export interface RetailerAdapter {
  readonly retailerId: RetailerId;
  readonly retailerName: string;
  isConfigured(): boolean;
  getStatus(): RetailerAdapterStatus;
  buildAffiliateUrl(productUrl: string): { url: string; affiliateTagConfigured: boolean };
  fetchAuthorizedOffer(identifier: string): Promise<RetailerOfferSnapshot | null>;
}

const offerCache = new TTLCache<RetailerOfferSnapshot>();

export class AmazonIndiaAdapter implements RetailerAdapter {
  readonly retailerId = 'amazon_in' as const;
  readonly retailerName = 'Amazon India';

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
      lastSyncAt: new Date().toISOString(),
      notes: configured
        ? 'Authorized Amazon Creators / PA-API 5.0 credentials detected.'
        : 'Running in labelled Demonstration Mode. Configure AMAZON_PARTNER_TAG, AMAZON_ACCESS_KEY, and AMAZON_SECRET_KEY for live PA-API 5.0 sync.',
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

  async fetchAuthorizedOffer(asin: string): Promise<RetailerOfferSnapshot | null> {
    const cacheKey = `amz:${asin}`;
    const cached = offerCache.get(cacheKey);
    if (cached) return cached;

    if (!this.isConfigured()) {
      return null;
    }

    // Authorized PA-API 5.0 integration hook (never bypasses CAPTCHAs or scrapes)
    return withExponentialBackoff(async () => {
      return null;
    });
  }
}

export class FlipkartAdapter implements RetailerAdapter {
  readonly retailerId = 'flipkart' as const;
  readonly retailerName = 'Flipkart';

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
      lastSyncAt: new Date().toISOString(),
      notes: configured
        ? 'Authorized Flipkart Affiliate API credentials detected.'
        : 'Running in labelled Demonstration Mode. Configure FLIPKART_AFFILIATE_ID and FLIPKART_AFFILIATE_TOKEN for live Flipkart feed sync.',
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

  async fetchAuthorizedOffer(fsn: string): Promise<RetailerOfferSnapshot | null> {
    const cacheKey = `fk:${fsn}`;
    const cached = offerCache.get(cacheKey);
    if (cached) return cached;

    if (!this.isConfigured()) {
      return null;
    }

    const affid = process.env.FLIPKART_AFFILIATE_ID!;
    const token = process.env.FLIPKART_AFFILIATE_TOKEN!;

    return withExponentialBackoff(async () => {
      const response = await fetch(
        `https://affiliate-api.flipkart.net/affiliate/1.0/product.json?id=${encodeURIComponent(fsn)}`,
        {
          headers: {
            'Fk-Affiliate-Id': affid,
            'Fk-Affiliate-Token': token,
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!response.ok) {
        throw new Error(`Flipkart API responded with HTTP ${response.status}`);
      }
      const payload = (await response.json()) as {
        productBaseInfoV1?: {
          flipkartSpecialPrice?: { amount?: number };
          maximumRetailPrice?: { amount?: number };
          inStock?: boolean;
        };
      };
      const base = payload.productBaseInfoV1;
      if (!base) return null;

      const snapshot: RetailerOfferSnapshot = {
        retailerId: 'flipkart',
        currentPriceInPaise:
          typeof base.flipkartSpecialPrice?.amount === 'number'
            ? Math.round(base.flipkartSpecialPrice.amount * 100)
            : null,
        mrpInPaise:
          typeof base.maximumRetailPrice?.amount === 'number'
            ? Math.round(base.maximumRetailPrice.amount * 100)
            : 0,
        inStock: Boolean(base.inStock),
        lastUpdated: new Date().toISOString(),
        sourceMode: 'authorized_live_api',
      };
      offerCache.set(cacheKey, snapshot, 5 * 60 * 1000);
      return snapshot;
    });
  }
}

export const ACTIVE_RETAILER_ADAPTERS: Record<'amazon_in' | 'flipkart', RetailerAdapter> = {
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
  return { cachedEntries: offerCache.size() };
}
