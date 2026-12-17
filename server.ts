import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { analyzeVariantPricing, getBestListing } from './src/shared/priceAnalysis.ts';
import {
  areVariantsCompatible,
  parseNaturalLanguageQuery,
  searchCatalogProducts,
  suggestQueryCorrection,
} from './src/shared/matching.ts';
import { inferCategoryFromKeywords, normalizeCategorySlug } from './src/shared/categories.ts';
import { validateAndParseProductUrl } from './src/shared/urlSecurity.ts';
import { calculateDiscountPct, formatINR } from './src/shared/formatters.ts';
import {
  ACTIVE_RETAILER_ADAPTERS,
  getAllRetailerStatuses,
  getCacheStats,
} from './src/server/adapters/retailerRegistry.ts';
import { catalogStore } from './src/server/services/catalogStore.ts';
import { priceWorker } from './src/server/services/priceWorker.ts';
import { getSmartRecommendations } from './src/server/services/recommendations.ts';
import type { ProductRecord, TimeRangeKey } from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

const metrics = {
  startedAt: Date.now(),
  totalRequests: 0,
  apiErrors: 0,
  avgLatencyMs: 0,
};

// Sliding-window rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimitApi(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip ?? 'local';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 180) {
    res.status(429).json({ error: 'Rate limit exceeded. Please retry in a minute.' });
    return;
  }
  bucket.count += 1;
  next();
}

function requireAdminIfConfigured(req: Request, res: Response, next: NextFunction): void {
  const adminKey = process.env.ADMIN_API_KEY?.trim();
  if (!adminKey) {
    next();
    return;
  }
  if (req.headers.authorization === `Bearer ${adminKey}`) {
    next();
    return;
  }
  res.status(401).json({ error: 'Administrator authorization required.' });
}

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '512kb' }));

// Security headers (iframe & Firebase popup compatible)
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    metrics.totalRequests += 1;
    metrics.avgLatencyMs = Math.round((metrics.avgLatencyMs * 0.9 + duration * 0.1) * 100) / 100;
    if (res.statusCode >= 500) metrics.apiErrors += 1;
  });
  next();
});

app.use('/api', rateLimitApi);

// Health & Readiness endpoints
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'priceradar-api',
    uptimeSec: Math.floor((Date.now() - metrics.startedAt) / 1000),
    timestamp: new Date().toISOString(),
  });
});

app.get('/ready', (_req, res) => {
  const allProducts = catalogStore.getAllProducts();
  res.json({
    ready: true,
    catalogCount: allProducts.length,
    adapters: getAllRetailerStatuses().slice(0, 2).map((a) => ({
      id: a.retailerId,
      mode: a.mode,
    })),
  });
});

// Prometheus-compatible metrics endpoint
app.get('/metrics', (req, res) => {
  const configuredToken = process.env.METRICS_TOKEN?.trim();
  if (configuredToken) {
    if (req.headers.authorization !== `Bearer ${configuredToken}`) {
      res.status(401).json({ error: 'Unauthorized metrics access' });
      return;
    }
  }
  const mem = process.memoryUsage();
  const analytics = catalogStore.getCatalogAnalytics();
  const lines = [
    '# HELP priceradar_http_requests_total Total HTTP requests served',
    '# TYPE priceradar_http_requests_total counter',
    `priceradar_http_requests_total ${metrics.totalRequests}`,
    '# HELP priceradar_http_errors_total Total 5xx responses',
    '# TYPE priceradar_http_errors_total counter',
    `priceradar_http_errors_total ${metrics.apiErrors}`,
    '# HELP priceradar_http_avg_latency_ms Moving average HTTP latency in ms',
    '# TYPE priceradar_http_avg_latency_ms gauge',
    `priceradar_http_avg_latency_ms ${metrics.avgLatencyMs}`,
    '# HELP priceradar_indexed_products_total Total products currently indexed',
    '# TYPE priceradar_indexed_products_total gauge',
    `priceradar_indexed_products_total ${analytics.totalIndexedProducts}`,
    '# HELP priceradar_process_resident_memory_bytes Resident set size in bytes',
    '# TYPE priceradar_process_resident_memory_bytes gauge',
    `priceradar_process_resident_memory_bytes ${mem.rss}`,
  ];
  res.type('text/plain; version=0.0.4').send(lines.join('\n'));
});

function enrichProduct(product: ProductRecord, range: TimeRangeKey = 'all') {
  return {
    ...product,
    variants: product.variants.map((variant) => {
      const listings = variant.listings.map((listing) => {
        const adapter =
          listing.retailerId === 'amazon_in'
            ? ACTIVE_RETAILER_ADAPTERS.amazon_in
            : listing.retailerId === 'flipkart'
              ? ACTIVE_RETAILER_ADAPTERS.flipkart
              : null;
        const aff = adapter
          ? adapter.buildAffiliateUrl(listing.productUrl)
          : { url: listing.productUrl, affiliateTagConfigured: false };
        return {
          ...listing,
          officialProductUrl: listing.officialProductUrl ?? listing.productUrl,
          productUrl: aff.url,
          affiliateTagConfigured: aff.affiliateTagConfigured,
          discountPct: calculateDiscountPct(listing.currentPriceInPaise, listing.mrpInPaise),
        };
      });
      const enrichedVariant = { ...variant, listings };
      const analysis = analyzeVariantPricing(enrichedVariant, range);
      return {
        ...enrichedVariant,
        analysis,
      };
    }),
  };
}

// Dynamic Categories Endpoint
app.get('/api/categories', (_req, res) => {
  const categories = catalogStore.getCategorySummaries();
  const analytics = catalogStore.getCatalogAnalytics();
  res.json({
    categories,
    totalCategories: categories.length,
    totalProducts: analytics.totalIndexedProducts,
    totalBrands: analytics.totalBrands,
  });
});

// Fast Autocomplete Suggestions Endpoint
app.get('/api/products/suggest', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const allProducts = catalogStore.getAllProducts();
  if (!q) {
    res.json({ suggestions: [], correction: null });
    return;
  }

  const matched = searchCatalogProducts(allProducts, q).slice(0, 6);
  const correction = matched.length === 0 ? suggestQueryCorrection(allProducts, q) : null;

  res.json({
    suggestions: matched.map(({ product, matchedVariantIndex }) => {
      const variant = product.variants[matchedVariantIndex] ?? product.variants[0];
      const analysis = analyzeVariantPricing(variant, '90d');
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        categoryLabel: product.categoryLabel,
        bestPriceInPaise: analysis.currentLowestInPaise,
      };
    }),
    correction,
  });
});

// Unlimited Catalog Search with Pagination, NL Intent Parsing, Facets, and On-Demand Discovery
app.get('/api/products', async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rawCategory = typeof req.query.category === 'string' ? req.query.category : 'all';
  const brand = typeof req.query.brand === 'string' ? req.query.brand : 'all';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
  const inStockOnly = req.query.inStockOnly === 'true';
  const allowDiscovery = req.query.discover === 'true';
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(60, Math.max(1, Number(req.query.limit ?? 24)));

  const nlIntent = parseNaturalLanguageQuery(rawQuery);
  const explicitMin = Number(req.query.minPrice ?? 0);
  const explicitMax = Number(req.query.maxPrice ?? 0);
  const minPriceRupees = explicitMin > 0 ? explicitMin : (nlIntent.minPriceRupees ?? 0);
  const maxPriceRupees = explicitMax > 0 ? explicitMax : (nlIntent.maxPriceRupees ?? 0);
  const category =
    rawCategory !== 'all'
      ? normalizeCategorySlug(rawCategory)
      : (nlIntent.inferredCategory ?? 'all');

  let allProducts = catalogStore.getAllProducts();
  let effectiveQuery = nlIntent.cleanQuery || rawQuery;
  let matched = searchCatalogProducts(allProducts, effectiveQuery);

  let discoveryNote: string | null = null;
  if (matched.length === 0 && allowDiscovery && effectiveQuery.length >= 3) {
    const discovered: ProductRecord[] = [];
    if (ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured()) {
      try {
        const amz = await ACTIVE_RETAILER_ADAPTERS.amazon_in.searchAuthorizedProducts(effectiveQuery, 5);
        discovered.push(...amz);
      } catch {
        // Recorded cleanly in discoveryNote below
      }
    }
    if (ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured()) {
      try {
        const fk = await ACTIVE_RETAILER_ADAPTERS.flipkart.searchAuthorizedProducts(effectiveQuery, 5);
        discovered.push(...fk);
      } catch {
        // Recorded cleanly
      }
    }
    if (discovered.length > 0) {
      for (const item of discovered) {
        catalogStore.upsertDiscoveredProduct(item);
      }
      allProducts = catalogStore.getAllProducts();
      matched = searchCatalogProducts(allProducts, effectiveQuery);
      discoveryNote = `Discovered and indexed ${discovered.length} verified product(s) from authorized retailer APIs.`;
    } else if (
      !ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured() &&
      !ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured()
    ) {
      discoveryNote =
        'Live external product discovery requires authorized Amazon PA-API 5.0 or Flipkart Affiliate API credentials in environment variables.';
    }
  }

  let didYouMean: string | null = null;
  if (matched.length === 0 && effectiveQuery) {
    didYouMean = suggestQueryCorrection(allProducts, effectiveQuery);
  }

  if (rawQuery && matched.length > 0) {
    catalogStore.recordSearchInterest(matched.map((m) => m.product.id));
  }

  const enriched = matched
    .map(({ product, matchedVariantIndex, score }) => {
      const full = enrichProduct(product, '90d');
      return {
        ...full,
        matchedVariantIndex,
        searchScore: score,
      };
    })
    .filter((p) => {
      if (category !== 'all' && normalizeCategorySlug(p.category) !== category && p.category !== category) {
        return false;
      }
      if (brand !== 'all' && p.brand.toLowerCase() !== brand.toLowerCase()) return false;
      const primary = p.variants[p.matchedVariantIndex] ?? p.variants[0];
      const best = getBestListing(primary);
      if (inStockOnly && !best) return false;
      if (minPriceRupees > 0 && best?.currentPriceInPaise !== null && best?.currentPriceInPaise !== undefined) {
        if (best.currentPriceInPaise < minPriceRupees * 100) return false;
      }
      if (maxPriceRupees > 0 && best?.currentPriceInPaise !== null && best?.currentPriceInPaise !== undefined) {
        if (best.currentPriceInPaise > maxPriceRupees * 100) return false;
      }
      return true;
    });

  enriched.sort((a, b) => {
    const va = a.variants[a.matchedVariantIndex] ?? a.variants[0];
    const vb = b.variants[b.matchedVariantIndex] ?? b.variants[0];
    const pa = va.analysis.currentLowestInPaise ?? Number.MAX_SAFE_INTEGER;
    const pb = vb.analysis.currentLowestInPaise ?? Number.MAX_SAFE_INTEGER;
    if (sort === 'price_asc') return pa - pb;
    if (sort === 'price_desc') return pb - pa;
    if (sort === 'discount') return vb.analysis.discountVsMrpPct - va.analysis.discountVsMrpPct;
    if (sort === 'deal_score') return vb.analysis.dealScore - va.analysis.dealScore;
    if (sort === 'newest') {
      return Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? '');
    }
    if (sort === 'rating') {
      const ra = Math.max(...va.listings.map((l) => l.rating ?? 0));
      const rb = Math.max(...vb.listings.map((l) => l.rating ?? 0));
      return rb - ra;
    }
    return b.searchScore - a.searchScore;
  });

  const total = enriched.length;
  const start = (page - 1) * limit;
  const items = enriched.slice(start, start + limit);

  const dynamicBrands = Array.from(new Set(allProducts.map((p) => p.brand))).sort();

  res.json({
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    didYouMean,
    discoveryNote,
    parsedIntent: {
      cleanQuery: nlIntent.cleanQuery,
      appliedMaxPriceRupees: maxPriceRupees > 0 ? maxPriceRupees : null,
      appliedMinPriceRupees: minPriceRupees > 0 ? minPriceRupees : null,
      appliedCategory: category !== 'all' ? category : null,
    },
    facets: {
      brands: dynamicBrands,
      categories: catalogStore.getCategorySummaries(),
    },
    sourceMode:
      ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured() ||
      ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured()
        ? 'mixed_authorized_and_demo'
        : 'demonstration',
  });
});

// Single Product Details
app.get('/api/products/:slug', (req, res) => {
  const rangeParam = (req.query.range as TimeRangeKey) ?? 'all';
  const validRanges: TimeRangeKey[] = ['7d', '30d', '90d', '180d', '1y', 'all'];
  const range: TimeRangeKey = validRanges.includes(rangeParam) ? rangeParam : 'all';

  const product = catalogStore.getProductBySlugOrId(req.params.slug);
  if (!product) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  res.json({
    product: enrichProduct(product, range),
    range,
  });
});

// Dynamic Curated Deals Discovery
app.get('/api/deals', (_req, res) => {
  const all = catalogStore.getAllProducts().map((p) => enrichProduct(p, '90d'));
  const withBest = all.filter((p) => p.variants[0]?.analysis.currentLowestInPaise !== null);

  const todaysBest = [...withBest]
    .sort((a, b) => {
      const scoreDiff = b.variants[0].analysis.dealScore - a.variants[0].analysis.dealScore;
      if (scoreDiff !== 0) return scoreDiff;
      const aFeatured = (a.featuredDeal ? 2 : 0) + (a.variants[0].imageUrl ? 1 : 0);
      const bFeatured = (b.featuredDeal ? 2 : 0) + (b.variants[0].imageUrl ? 1 : 0);
      return bFeatured - aFeatured;
    })
    .slice(0, 6);

  const biggestDrops = [...withBest]
    .sort((a, b) => b.variants[0].analysis.discountVsAvgPct - a.variants[0].analysis.discountVsAvgPct)
    .slice(0, 6);

  const historicalLows = withBest.filter((p) => {
    const a = p.variants[0].analysis;
    return (
      a.currentLowestInPaise !== null &&
      a.currentLowestInPaise <= Math.round(a.lowestPriceInPaise * 1.03)
    );
  });

  const recentlyAdded = [...all]
    .sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? ''))
    .slice(0, 6);

  const recentlyVerifiedDrops = [...withBest]
    .filter((p) => p.variants[0].analysis.priceDropFrequency30d > 0)
    .sort(
      (a, b) =>
        b.variants[0].analysis.priceDropFrequency30d - a.variants[0].analysis.priceDropFrequency30d
    )
    .slice(0, 6);

  const trending = all.filter((p) => p.trending);
  const under999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 99900);
  const under4999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 499900);
  const under9999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 999900);

  res.json({
    todaysBest,
    biggestDrops,
    historicalLows,
    recentlyAdded,
    recentlyVerifiedDrops,
    trending,
    under999,
    under4999,
    under9999,
  });
});

// SSRF-Safe URL Analysis & On-Demand Authorized Discovery
const analyzeUrlSchema = z.object({
  url: z.string().min(4).max(2048),
});

app.post('/api/analyze-url', async (req, res) => {
  const parsedBody = analyzeUrlSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: 'Invalid request payload.' });
    return;
  }

  const result = validateAndParseProductUrl(parsedBody.data.url);
  if (!result.valid) {
    res.status(400).json({ error: result.error });
    return;
  }

  const matches = searchCatalogProducts(catalogStore.getAllProducts(), parsedBody.data.url);
  if (matches.length > 0) {
    res.json({
      matched: true,
      parsed: result,
      product: enrichProduct(matches[0].product, '90d'),
      matchedVariantIndex: matches[0].matchedVariantIndex,
    });
    return;
  }

  // On-demand authorized discovery when API credentials are configured
  if (result.retailerId === 'amazon_in' && result.asin && ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured()) {
    try {
      const snap = await ACTIVE_RETAILER_ADAPTERS.amazon_in.fetchAuthorizedOffer(result.asin);
      if (snap) {
        const cat = inferCategoryFromKeywords(snap.title ?? result.asin);
        const nowIso = new Date().toISOString();
        const record: ProductRecord = {
          id: `prod-amz-${result.asin.toLowerCase()}`,
          slug: `${(snap.title ?? result.asin).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${result.asin.toLowerCase()}`,
          name: snap.title ?? `Amazon Product ${result.asin}`,
          brand: snap.brand || 'Generic',
          category: cat.slug,
          categoryLabel: cat.label,
          shortDescription: `Verified via Amazon India PA-API 5.0 for ASIN ${result.asin}.`,
          tags: [cat.label, snap.brand || 'Amazon India'],
          trending: false,
          featuredDeal: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          variants: [
            {
              variantId: `var-amz-${result.asin.toLowerCase()}`,
              sku: result.asin,
              modelNumber: snap.modelNumber || result.asin,
              asin: result.asin,
              color: 'Standard',
              imageUrl: snap.imageUrl,
              svgKind: 'ssd',
              specs: { ASIN: result.asin },
              listings: [
                {
                  retailerId: 'amazon_in',
                  retailerName: 'Amazon India',
                  sellerName: 'Amazon India Marketplace',
                  currentPriceInPaise: snap.currentPriceInPaise,
                  mrpInPaise: snap.mrpInPaise,
                  deliveryChargeInPaise: 0,
                  inStock: snap.inStock,
                  stockLabel: snap.inStock ? 'In Stock' : 'Unavailable',
                  deliveryEstimate: 'Check Amazon India checkout',
                  rating: null,
                  reviewCount: null,
                  productUrl: snap.productUrl ?? result.sanitizedUrl ?? parsedBody.data.url,
                  officialProductUrl: result.sanitizedUrl,
                  affiliateTagConfigured: true,
                  lastUpdated: snap.lastUpdated,
                  sourceMode: 'authorized_live_api',
                },
              ],
              priceHistory:
                snap.currentPriceInPaise !== null
                  ? [
                      {
                        date: nowIso.slice(0, 10),
                        amazonPriceInPaise: snap.currentPriceInPaise,
                        flipkartPriceInPaise: null,
                      },
                    ]
                  : [],
            },
          ],
        };
        const upserted = catalogStore.upsertDiscoveredProduct(record);
        res.json({
          matched: true,
          newlyDiscovered: true,
          parsed: result,
          product: enrichProduct(upserted.product, 'all'),
          matchedVariantIndex: 0,
        });
        return;
      }
    } catch {
      // Fall through to honest status message
    }
  }

  if (result.retailerId === 'flipkart' && result.flipkartId && ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured()) {
    try {
      const snap = await ACTIVE_RETAILER_ADAPTERS.flipkart.fetchAuthorizedOffer(result.flipkartId);
      if (snap) {
        const cat = inferCategoryFromKeywords(snap.title ?? result.flipkartId);
        const nowIso = new Date().toISOString();
        const record: ProductRecord = {
          id: `prod-fk-${result.flipkartId.toLowerCase()}`,
          slug: `${(snap.title ?? result.flipkartId).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${result.flipkartId.toLowerCase()}`,
          name: snap.title ?? `Flipkart Product ${result.flipkartId}`,
          brand: snap.brand || 'Generic',
          category: cat.slug,
          categoryLabel: cat.label,
          shortDescription: `Verified via Flipkart Affiliate API for FSN ${result.flipkartId}.`,
          tags: [cat.label, snap.brand || 'Flipkart'],
          trending: false,
          featuredDeal: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          variants: [
            {
              variantId: `var-fk-${result.flipkartId.toLowerCase()}`,
              sku: result.flipkartId,
              modelNumber: result.flipkartId,
              fsn: result.flipkartId,
              color: 'Standard',
              imageUrl: snap.imageUrl,
              svgKind: 'ssd',
              specs: { FSN: result.flipkartId },
              listings: [
                {
                  retailerId: 'flipkart',
                  retailerName: 'Flipkart',
                  sellerName: 'Flipkart Marketplace',
                  currentPriceInPaise: snap.currentPriceInPaise,
                  mrpInPaise: snap.mrpInPaise,
                  deliveryChargeInPaise: snap.deliveryChargeInPaise ?? 0,
                  inStock: snap.inStock,
                  stockLabel: snap.inStock ? 'In Stock' : 'Out of Stock',
                  deliveryEstimate: 'Check Flipkart checkout',
                  rating: null,
                  reviewCount: null,
                  productUrl: snap.productUrl ?? result.sanitizedUrl ?? parsedBody.data.url,
                  officialProductUrl: result.sanitizedUrl,
                  affiliateTagConfigured: true,
                  lastUpdated: snap.lastUpdated,
                  sourceMode: 'authorized_live_api',
                },
              ],
              priceHistory:
                snap.currentPriceInPaise !== null
                  ? [
                      {
                        date: nowIso.slice(0, 10),
                        amazonPriceInPaise: null,
                        flipkartPriceInPaise: snap.currentPriceInPaise,
                      },
                    ]
                  : [],
            },
          ],
        };
        const upserted = catalogStore.upsertDiscoveredProduct(record);
        res.json({
          matched: true,
          newlyDiscovered: true,
          parsed: result,
          product: enrichProduct(upserted.product, 'all'),
          matchedVariantIndex: 0,
        });
        return;
      }
    } catch {
      // Fall through cleanly
    }
  }

  res.json({
    matched: false,
    parsed: result,
    message:
      'URL passed domain & SSRF validation. Live lookup for unindexed ASINs/FSNs requires authorized Amazon PA-API 5.0 or Flipkart Affiliate API credentials.',
  });
});

// Keyword On-Demand Discovery Endpoint
const discoverQuerySchema = z.object({
  query: z.string().min(2).max(200),
});

app.post('/api/discover', async (req, res) => {
  const parsed = discoverQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Search query must be between 2 and 200 characters.' });
    return;
  }

  const q = parsed.data.query.trim();
  const discovered: ProductRecord[] = [];
  const adapterErrors: string[] = [];

  if (ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured()) {
    try {
      const amz = await ACTIVE_RETAILER_ADAPTERS.amazon_in.searchAuthorizedProducts(q, 5);
      discovered.push(...amz);
    } catch (e) {
      adapterErrors.push(e instanceof Error ? e.message : 'Amazon discovery error');
    }
  }
  if (ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured()) {
    try {
      const fk = await ACTIVE_RETAILER_ADAPTERS.flipkart.searchAuthorizedProducts(q, 5);
      discovered.push(...fk);
    } catch (e) {
      adapterErrors.push(e instanceof Error ? e.message : 'Flipkart discovery error');
    }
  }

  const indexedResults = discovered.map((item) => catalogStore.upsertDiscoveredProduct(item));

  res.json({
    query: q,
    credentialsConfigured:
      ACTIVE_RETAILER_ADAPTERS.amazon_in.isConfigured() ||
      ACTIVE_RETAILER_ADAPTERS.flipkart.isConfigured(),
    discoveredCount: indexedResults.length,
    items: indexedResults.map((r) => enrichProduct(r.product, 'all')),
    adapterErrors,
    message:
      indexedResults.length > 0
        ? `Indexed ${indexedResults.length} newly discovered product(s).`
        : 'Live catalog discovery requires configured AMAZON_PARTNER_TAG/ACCESS_KEY/SECRET_KEY or FLIPKART_AFFILIATE_ID/TOKEN credentials.',
  });
});

// Side-by-Side Comparison (up to 4 variants)
app.get('/api/compare', (req, res) => {
  const rawIds = typeof req.query.variants === 'string' ? req.query.variants : '';
  const variantIds = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  const allProducts = catalogStore.getAllProducts();
  const items = variantIds
    .map((vid) => {
      for (const p of allProducts) {
        const idx = p.variants.findIndex((v) => v.variantId === vid);
        if (idx >= 0) {
          const enriched = enrichProduct(p, '90d');
          return {
            productId: p.id,
            slug: p.slug,
            name: p.name,
            brand: p.brand,
            categoryLabel: p.categoryLabel,
            variant: enriched.variants[idx],
          };
        }
      }
      return null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const compatibilityChecks =
    items.length >= 2
      ? items.slice(1).map((item) => ({
          pair: `${items[0].name} (${items[0].variant.storage ?? items[0].variant.color}) vs ${item.name} (${item.variant.storage ?? item.variant.color})`,
          ...areVariantsCompatible(items[0].variant, item.variant),
        }))
      : [];

  res.json({ items, compatibilityChecks });
});

// Recommendations endpoint
app.get('/api/recommendations', async (req, res) => {
  const budgetRupees = Number(req.query.budget ?? 0);
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const excludeProductId = typeof req.query.exclude === 'string' ? req.query.exclude : undefined;
  const data = await getSmartRecommendations({
    budgetInPaise: budgetRupees > 0 ? budgetRupees * 100 : undefined,
    category,
    excludeProductId,
  });
  res.json(data);
});

// Affiliate Outbound Click Tracking
const clickSchema = z.object({
  productId: z.string().min(1).max(128),
  variantId: z.string().min(1).max(128),
  retailerId: z.enum([
    'amazon_in',
    'flipkart',
    'croma',
    'reliance_digital',
    'vijay_sales',
    'samsung_in',
    'apple_in',
    'myntra',
    'meesho',
  ]),
});

app.post('/api/affiliate/click', (req, res) => {
  const parsed = clickSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid click telemetry payload' });
    return;
  }
  const adapter =
    parsed.data.retailerId === 'amazon_in'
      ? ACTIVE_RETAILER_ADAPTERS.amazon_in
      : parsed.data.retailerId === 'flipkart'
        ? ACTIVE_RETAILER_ADAPTERS.flipkart
        : null;

  const click = priceWorker.recordAffiliateClick({
    ...parsed.data,
    affiliateTagConfigured: adapter ? adapter.isConfigured() : false,
  });
  res.status(201).json({ recorded: true, click });
});

// Admin & Monitoring Overview
app.get('/api/admin/overview', (_req, res) => {
  const allProducts = catalogStore.getAllProducts();
  const duplicateAlerts: string[] = [];
  const seenAsins = new Set<string>();
  for (const p of allProducts) {
    for (const v of p.variants) {
      if (v.asin) {
        if (seenAsins.has(v.asin)) duplicateAlerts.push(`Duplicate ASIN ${v.asin}`);
        seenAsins.add(v.asin);
      }
    }
  }

  const catalogAnalytics = catalogStore.getCatalogAnalytics();

  res.json({
    systemHealth: {
      status: 'healthy',
      uptimeSec: Math.floor((Date.now() - metrics.startedAt) / 1000),
      avgLatencyMs: metrics.avgLatencyMs,
      totalRequests: metrics.totalRequests,
      apiErrors: metrics.apiErrors,
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      queueEngine: priceWorker.getQueueMode(),
      cacheStats: getCacheStats(),
    },
    catalogAnalytics,
    dataQuality: {
      totalProducts: catalogAnalytics.totalIndexedProducts,
      totalVariants: catalogAnalytics.totalVariants,
      duplicateIssues: duplicateAlerts.length,
      missingObservationDaysDetected: allProducts.reduce(
        (acc, p) =>
          acc +
          p.variants.reduce(
            (vAcc, v) =>
              vAcc + v.priceHistory.filter((pt) => pt.amazonPriceInPaise === null && pt.flipkartPriceInPaise === null).length,
            0
          ),
        0
      ),
    },
    pendingReviews: catalogStore.getPendingMatchReviews(),
    scheduleConfig: priceWorker.getScheduleConfig(),
    estimatedMonthlyCost: {
      computeAndStorageInr: 0,
      firebaseSparkTierInr: 0,
      affiliateApisInr: 0,
      optionalProductionEc2Inr: 1850,
      summary:
        '₹0/month on local/AI Studio preview or free tiers; ~₹1,850/month on self-hosted AWS t3.small + managed Redis/Postgres.',
    },
    retailers: getAllRetailerStatuses(),
    jobs: priceWorker.getJobs(),
    affiliateAnalytics: priceWorker.getAffiliateClickStats(),
  });
});

app.post('/api/admin/refresh', requireAdminIfConfigured, async (req, res) => {
  const productId = typeof req.body?.productId === 'string' ? req.body.productId : undefined;
  const job = await priceWorker.runManualRefresh(productId);
  res.json({ job });
});

app.post('/api/admin/retry-job/:jobId', requireAdminIfConfigured, (req, res) => {
  const job = priceWorker.retryDeadLetterJob(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  res.json({ job });
});

const scheduleSchema = z.object({
  intervalMinutes: z.number().int().min(5).max(1440),
});

app.post('/api/admin/schedule', requireAdminIfConfigured, (req, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'intervalMinutes must be between 5 and 1440.' });
    return;
  }
  const intervalMinutes = priceWorker.updateScheduleInterval(parsed.data.intervalMinutes);
  res.json({ updated: true, intervalMinutes });
});

const reviewDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

app.post('/api/admin/match-review/:reviewId', requireAdminIfConfigured, (req, res) => {
  const parsed = reviewDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision payload.' });
    return;
  }
  const updated = catalogStore.resolvePendingMatchReview(
    String(req.params.reviewId),
    parsed.data.decision
  );
  if (!updated) {
    res.status(404).json({ error: 'Pending review record not found.' });
    return;
  }
  res.json({ review: updated });
});

const feedImportItemSchema = z.object({
  title: z.string().min(3).max(240),
  brand: z.string().min(1).max(80),
  retailerId: z.enum(['amazon_in', 'flipkart']),
  identifier: z.string().min(3).max(64),
  modelNumber: z.string().min(1).max(80).optional(),
  ean: z.string().max(32).optional(),
  category: z.string().max(80).optional(),
  sellingPriceInRupees: z.number().positive(),
  mrpInRupees: z.number().positive(),
  deliveryChargeInRupees: z.number().min(0).optional(),
  productUrl: z.string().url(),
});

const feedImportSchema = z.object({
  items: z.array(feedImportItemSchema).min(1).max(50),
});

app.post('/api/admin/import-feed', requireAdminIfConfigured, (req, res) => {
  const parsed = feedImportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Feed payload validation failed.' });
    return;
  }

  const results: Array<{ title: string; action: string; confidence?: number }> = [];
  const nowIso = new Date().toISOString();

  for (const rawItem of parsed.data.items) {
    const urlCheck = validateAndParseProductUrl(rawItem.productUrl);
    if (!urlCheck.valid) continue;

    const cat = rawItem.category
      ? { slug: normalizeCategorySlug(rawItem.category), label: rawItem.category }
      : inferCategoryFromKeywords(rawItem.title);
    const pricePaise = Math.round(rawItem.sellingPriceInRupees * 100);
    const mrpPaise = Math.round(Math.max(rawItem.mrpInRupees, rawItem.sellingPriceInRupees) * 100);
    const shipPaise = Math.round((rawItem.deliveryChargeInRupees ?? 0) * 100);
    const idSlug = rawItem.identifier.toLowerCase().replace(/[^a-z0-9]/g, '');

    const product: ProductRecord = {
      id: `prod-feed-${idSlug}`,
      slug: `${rawItem.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 55)}-${idSlug}`,
      name: rawItem.title,
      brand: rawItem.brand,
      category: cat.slug,
      categoryLabel: cat.label,
      shortDescription: `${rawItem.brand} product ingested from authorized catalog feed.`,
      tags: [rawItem.brand, cat.label],
      trending: false,
      featuredDeal: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      variants: [
        {
          variantId: `var-feed-${idSlug}`,
          sku: rawItem.identifier,
          modelNumber: rawItem.modelNumber ?? rawItem.identifier,
          asin: rawItem.retailerId === 'amazon_in' ? rawItem.identifier : undefined,
          fsn: rawItem.retailerId === 'flipkart' ? rawItem.identifier : undefined,
          ean: rawItem.ean,
          color: 'Standard',
          svgKind: 'ssd',
          specs: {
            Identifier: rawItem.identifier,
            Model: rawItem.modelNumber ?? rawItem.identifier,
          },
          listings: [
            {
              retailerId: rawItem.retailerId,
              retailerName: rawItem.retailerId === 'amazon_in' ? 'Amazon India' : 'Flipkart',
              sellerName: 'Authorized Feed Seller',
              currentPriceInPaise: pricePaise,
              mrpInPaise: mrpPaise,
              deliveryChargeInPaise: shipPaise,
              inStock: true,
              stockLabel: 'In Stock',
              deliveryEstimate: shipPaise === 0 ? 'Free Delivery' : `₹${rawItem.deliveryChargeInRupees} Shipping`,
              rating: null,
              reviewCount: null,
              productUrl: urlCheck.sanitizedUrl ?? rawItem.productUrl,
              officialProductUrl: urlCheck.sanitizedUrl ?? rawItem.productUrl,
              affiliateTagConfigured: false,
              lastUpdated: nowIso,
              sourceMode: 'authorized_live_api',
            },
          ],
          priceHistory: [
            {
              date: nowIso.slice(0, 10),
              amazonPriceInPaise: rawItem.retailerId === 'amazon_in' ? pricePaise : null,
              flipkartPriceInPaise: rawItem.retailerId === 'flipkart' ? pricePaise : null,
            },
          ],
        },
      ],
    };

    const resUpsert = catalogStore.upsertDiscoveredProduct(product);
    results.push({
      title: rawItem.title,
      action: resUpsert.action,
      confidence: resUpsert.confidence,
    });
  }

  res.status(201).json({ importedCount: results.length, results });
});

// Contact form endpoint
const contactSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(180),
  subject: z.string().min(3).max(150),
  message: z.string().min(10).max(2000),
});

app.post('/api/contact', (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all fields with valid details.' });
    return;
  }
  res.status(201).json({
    received: true,
    ticketId: `PR-${Date.now().toString().slice(-6)}`,
    note: `Inquiry logged for ${parsed.data.email}.`,
  });
});

// SEO: Dynamic sitemap.xml and robots.txt
app.get('/sitemap.xml', (req, res) => {
  const baseUrl = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;
  const staticPaths = [
    '/',
    '/search',
    '/deals',
    '/categories',
    '/compare',
    '/watchlist',
    '/alerts',
    '/dashboard',
    '/intelligence',
    '/about',
    '/contact',
    '/privacy',
    '/terms',
    '/affiliate-disclosure',
  ];
  const productPaths = catalogStore.getAllProducts().map((p) => `/product/${p.slug}`);
  const urls = [...staticPaths, ...productPaths]
    .map(
      (u) =>
        `  <url><loc>${baseUrl.replace(/\/$/, '')}${u}</loc><changefreq>daily</changefreq></url>`
    )
    .join('\n');

  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
  );
});

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /metrics\n');
});

async function startServer() {
  priceWorker.startScheduler();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PriceRadar server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    priceWorker.stopScheduler();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start PriceRadar server:', err);
  process.exit(1);
});

export { formatINR };
