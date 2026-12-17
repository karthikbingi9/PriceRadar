import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { DEMO_CATALOG } from './src/shared/catalogData.ts';
import { analyzeVariantPricing, getBestListing } from './src/shared/priceAnalysis.ts';
import { areVariantsCompatible, searchCatalogProducts } from './src/shared/matching.ts';
import { validateAndParseProductUrl } from './src/shared/urlSecurity.ts';
import { calculateDiscountPct, formatINR } from './src/shared/formatters.ts';
import {
  ACTIVE_RETAILER_ADAPTERS,
  getAllRetailerStatuses,
  getCacheStats,
} from './src/server/adapters/retailerRegistry.ts';
import { priceWorker } from './src/server/services/priceWorker.ts';
import { getSmartRecommendations } from './src/server/services/recommendations.ts';
import type { TimeRangeKey } from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

// Basic request metrics for /metrics endpoint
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

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '100kb' }));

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
  res.json({
    ready: true,
    catalogCount: DEMO_CATALOG.length,
    adapters: getAllRetailerStatuses().slice(0, 2).map((a) => ({
      id: a.retailerId,
      mode: a.mode,
    })),
  });
});

// Prometheus-compatible metrics endpoint (protected when METRICS_TOKEN is configured)
app.get('/metrics', (req, res) => {
  const configuredToken = process.env.METRICS_TOKEN?.trim();
  if (configuredToken) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${configuredToken}`) {
      res.status(401).json({ error: 'Unauthorized metrics access' });
      return;
    }
  }
  const mem = process.memoryUsage();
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
    '# HELP priceradar_process_resident_memory_bytes Resident set size in bytes',
    '# TYPE priceradar_process_resident_memory_bytes gauge',
    `priceradar_process_resident_memory_bytes ${mem.rss}`,
  ];
  res.type('text/plain; version=0.0.4').send(lines.join('\n'));
});

// Helper to enrich product variants with affiliate URLs and DealAnalysis
function enrichProduct(product: (typeof DEMO_CATALOG)[number], range: TimeRangeKey = 'all') {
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

// Product Search & Catalog Listing
app.get('/api/products', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const brand = typeof req.query.brand === 'string' ? req.query.brand : 'all';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
  const inStockOnly = req.query.inStockOnly === 'true';
  const minPriceRupees = Number(req.query.minPrice ?? 0);
  const maxPriceRupees = Number(req.query.maxPrice ?? 0);
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 24)));

  const matched = searchCatalogProducts(DEMO_CATALOG, q);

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
      if (category !== 'all' && p.category !== category) return false;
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

  res.json({
    items,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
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

  const product = DEMO_CATALOG.find(
    (p) => p.slug === req.params.slug || p.id === req.params.slug
  );
  if (!product) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  res.json({
    product: enrichProduct(product, range),
    range,
  });
});

// Curated Deals Discovery
app.get('/api/deals', (_req, res) => {
  const all = DEMO_CATALOG.map((p) => enrichProduct(p, '90d'));

  const withBest = all.filter((p) => p.variants[0].analysis.currentLowestInPaise !== null);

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

  const trending = all.filter((p) => p.trending);
  const under999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 99900);
  const under4999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 499900);
  const under9999 = withBest.filter((p) => (p.variants[0].analysis.currentLowestInPaise ?? Infinity) <= 999900);

  res.json({
    todaysBest,
    biggestDrops,
    historicalLows,
    trending,
    under999,
    under4999,
    under9999,
  });
});

// SSRF-Safe URL Analysis Endpoint
const analyzeUrlSchema = z.object({
  url: z.string().min(4).max(2048),
});

app.post('/api/analyze-url', (req, res) => {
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

  const matches = searchCatalogProducts(DEMO_CATALOG, parsedBody.data.url);
  if (matches.length > 0) {
    res.json({
      matched: true,
      parsed: result,
      product: enrichProduct(matches[0].product, '90d'),
      matchedVariantIndex: matches[0].matchedVariantIndex,
    });
    return;
  }

  res.json({
    matched: false,
    parsed: result,
    message:
      'URL passed domain & SSRF validation. Live lookup for unindexed ASINs/FSNs requires authorized Amazon PA-API 5.0 or Flipkart Affiliate API credentials.',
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

  const items = variantIds
    .map((vid) => {
      for (const p of DEMO_CATALOG) {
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
  const allVariantsCount = DEMO_CATALOG.reduce((acc, p) => acc + p.variants.length, 0);
  const duplicateAlerts: string[] = [];
  const seenAsins = new Set<string>();
  for (const p of DEMO_CATALOG) {
    for (const v of p.variants) {
      if (v.asin) {
        if (seenAsins.has(v.asin)) duplicateAlerts.push(`Duplicate ASIN ${v.asin}`);
        seenAsins.add(v.asin);
      }
    }
  }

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
    dataQuality: {
      totalProducts: DEMO_CATALOG.length,
      totalVariants: allVariantsCount,
      duplicateIssues: duplicateAlerts.length,
      missingObservationDaysDetected: DEMO_CATALOG.reduce(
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
    retailers: getAllRetailerStatuses(),
    jobs: priceWorker.getJobs(),
    affiliateAnalytics: priceWorker.getAffiliateClickStats(),
  });
});

app.post('/api/admin/refresh', async (req, res) => {
  const productId = typeof req.body?.productId === 'string' ? req.body.productId : undefined;
  const job = await priceWorker.runManualRefresh(productId);
  res.json({ job });
});

app.post('/api/admin/retry-job/:jobId', (req, res) => {
  const job = priceWorker.retryDeadLetterJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  res.json({ job });
});

// Contact form endpoint (validated, rate-limited)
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

// SEO: sitemap.xml and robots.txt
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
    '/about',
    '/contact',
    '/privacy',
    '/terms',
    '/affiliate-disclosure',
  ];
  const productPaths = DEMO_CATALOG.map((p) => `/product/${p.slug}`);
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
