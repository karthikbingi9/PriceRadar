import fs from 'node:fs';
import path from 'node:path';
import { DEMO_CATALOG } from '../../shared/catalogData.ts';
import {
  MARKETPLACE_CATEGORIES,
  inferCategoryVisualKind,
  normalizeCategorySlug,
} from '../../shared/categories.ts';
import {
  scoreCrossPlatformMatch,
  variantToMatchCandidate,
} from '../../shared/matchingEngine.ts';
import { analyzeVariantPricing, isListingStale } from '../../shared/priceAnalysis.ts';
import type {
  CategoryDefinition,
  CategorySummary,
  PendingMatchReview,
  ProductRecord,
} from '../../shared/types.ts';

interface PersistedCatalogPayload {
  version: number;
  updatedAt: string;
  products: ProductRecord[];
  discoveredCategories: CategoryDefinition[];
  pendingReviews: PendingMatchReview[];
}

export class CatalogRepository {
  private productsById = new Map<string, ProductRecord>();
  private invertedIndex = new Map<string, Set<string>>();
  private discoveredCategories = new Map<string, CategoryDefinition>();
  private pendingReviews: PendingMatchReview[] = [];
  private indexFilePath: string;
  private isProductionNoDemo: boolean;

  constructor(customPath?: string) {
    this.indexFilePath = path.resolve(
      customPath ?? process.env.CATALOG_INDEX_PATH ?? '.priceradar-data/catalog-index.json'
    );
    this.isProductionNoDemo =
      process.env.NODE_ENV === 'production' && process.env.ENABLE_DEMO_CATALOG !== 'true';
    this.initialize();
  }

  private initialize(): void {
    if (fs.existsSync(this.indexFilePath)) {
      try {
        const raw = fs.readFileSync(this.indexFilePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedCatalogPayload;
        for (const cat of parsed.discoveredCategories ?? []) {
          this.discoveredCategories.set(cat.slug, cat);
        }
        this.pendingReviews = parsed.pendingReviews ?? [];
        for (const p of parsed.products ?? []) {
          if (this.isProductionNoDemo && p.variants.every((v) => v.listings.every((l) => l.sourceMode === 'demonstration'))) {
            continue;
          }
          this.productsById.set(p.id, p);
        }
      } catch {
        // Corrupt index fallback handled below
      }
    }

    if (this.productsById.size === 0 && !this.isProductionNoDemo) {
      for (const item of DEMO_CATALOG) {
        const hasAmazon = item.variants.some((v) => v.listings.some((l) => l.retailerId === 'amazon_in'));
        const hasFlipkart = item.variants.some((v) => v.listings.some((l) => l.retailerId === 'flipkart'));
        const enrichedItem: ProductRecord = {
          ...item,
          status: item.status ?? 'active',
          matchStatus: hasAmazon && hasFlipkart ? 'auto_matched' : 'single_retailer',
          matchConfidence: hasAmazon && hasFlipkart ? 96 : 100,
          searchCount: item.searchCount ?? (item.trending ? 420 : 120),
          createdAt: item.createdAt ?? '2026-12-15T10:00:00.000Z',
          updatedAt: item.updatedAt ?? '2026-12-17T03:30:00.000Z',
        };
        this.productsById.set(enrichedItem.id, enrichedItem);
      }
      this.seedSampleReviewCandidate();
      this.persistToDisk();
    }

    this.rebuildInvertedIndex();
  }

  private seedSampleReviewCandidate(): void {
    if (this.pendingReviews.length > 0) return;
    this.pendingReviews.push({
      id: 'rev-pending-01',
      confidence: 74,
      reasons: ['Normalized title similarity (78%)', 'Matching brand Sony, awaiting GTIN confirmation'],
      amazonProductId: 'prod-sony-xm5',
      amazonTitle: 'Sony WH-1000XM5 Wireless ANC Headphones (Black)',
      amazonAsin: 'B09XS7JWHH',
      amazonPriceInPaise: 2499000,
      flipkartTitle: 'Sony WH-1000XM5 Bluetooth Headset with Mic (Midnight Black)',
      flipkartFsn: 'ACCHXM5BLK01',
      flipkartPriceInPaise: 2399000,
      status: 'pending',
      createdAt: '2026-12-17T03:15:00.000Z',
    });
  }

  private tokenizeProduct(product: ProductRecord): string[] {
    const parts: string[] = [
      product.name,
      product.brand,
      product.category,
      product.categoryLabel,
      product.subcategory ?? '',
      ...product.tags,
    ];
    for (const v of product.variants) {
      parts.push(v.sku, v.modelNumber, v.asin ?? '', v.fsn ?? '', v.gtin ?? '', v.ean ?? '', v.color);
      if (v.storage) parts.push(v.storage);
      if (v.ram) parts.push(v.ram);
    }
    return Array.from(
      new Set(
        parts
          .join(' ')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2)
      )
    );
  }

  rebuildInvertedIndex(): void {
    this.invertedIndex.clear();
    for (const product of this.productsById.values()) {
      for (const token of this.tokenizeProduct(product)) {
        let bucket = this.invertedIndex.get(token);
        if (!bucket) {
          bucket = new Set();
          this.invertedIndex.set(token, bucket);
        }
        bucket.add(product.id);
      }
    }
  }

  persistToDisk(): void {
    try {
      const dir = path.dirname(this.indexFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedCatalogPayload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        products: Array.from(this.productsById.values()),
        discoveredCategories: Array.from(this.discoveredCategories.values()),
        pendingReviews: this.pendingReviews,
      };
      fs.writeFileSync(this.indexFilePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Read-only container path tolerance
    }
  }

  getAllProducts(): ProductRecord[] {
    return Array.from(this.productsById.values());
  }

  getProductBySlugOrId(slugOrId: string): ProductRecord | undefined {
    for (const p of this.productsById.values()) {
      if (p.slug === slugOrId || p.id === slugOrId) return p;
    }
    return undefined;
  }

  recordSearchInterest(productIds: string[]): void {
    for (const id of productIds.slice(0, 5)) {
      const existing = this.productsById.get(id);
      if (existing) {
        existing.searchCount = (existing.searchCount ?? 0) + 1;
      }
    }
  }

  registerDynamicCategory(rawName: string): CategoryDefinition {
    const slug = normalizeCategorySlug(rawName);
    const known = MARKETPLACE_CATEGORIES.find((c) => c.slug === slug);
    if (known) return known;
    const existing = this.discoveredCategories.get(slug);
    if (existing) return existing;

    const created: CategoryDefinition = {
      slug,
      title: rawName.trim(),
      subtitle: `Dynamically discovered marketplace category (${rawName.trim()})`,
      subcategories: [],
      svgKind: inferCategoryVisualKind(slug),
      discoveredDynamically: true,
    };
    this.discoveredCategories.set(slug, created);
    this.persistToDisk();
    return created;
  }

  getCategorySummaries(): CategorySummary[] {
    const allProducts = this.getAllProducts();
    const map = new Map<string, CategoryDefinition>();

    for (const def of MARKETPLACE_CATEGORIES) {
      map.set(def.slug, def);
    }
    for (const dyn of this.discoveredCategories.values()) {
      if (!map.has(dyn.slug)) {
        map.set(dyn.slug, dyn);
      }
    }

    // Also inspect live products for any legacy/custom category slugs not yet listed
    for (const p of allProducts) {
      if (!map.has(p.category)) {
        map.set(p.category, {
          slug: p.category,
          title: p.categoryLabel,
          subtitle: `Verified ${p.categoryLabel} catalog listings`,
          subcategories: p.subcategory ? [p.subcategory] : [],
          svgKind: p.variants[0]?.svgKind ?? inferCategoryVisualKind(p.category),
          discoveredDynamically: true,
        });
      }
    }

    return Array.from(map.values()).map((cat) => {
      const matching = allProducts.filter(
        (p) => p.category === cat.slug || cat.aliases?.includes(p.category)
      );
      const brands = Array.from(new Set(matching.map((m) => m.brand))).sort();
      return {
        ...cat,
        productCount: matching.length,
        brands,
      };
    });
  }

  /**
   * Upserts a newly discovered product from authorized APIs or admin feed ingestion,
   * automatically linking cross-platform Amazon & Flipkart listings when confidence >= 85
   * and quarantining uncertain matches (60-84) for human admin review.
   */
  upsertDiscoveredProduct(incoming: ProductRecord): {
    action: 'created' | 'merged' | 'updated' | 'queued_for_review';
    product: ProductRecord;
    confidence?: number;
  } {
    const nowIso = new Date().toISOString();
    const incomingVar = incoming.variants[0];
    if (!incomingVar) {
      this.productsById.set(incoming.id, incoming);
      this.rebuildInvertedIndex();
      this.persistToDisk();
      return { action: 'created', product: incoming };
    }

    // 1. Direct ID / ASIN / FSN deduplication
    for (const existing of this.productsById.values()) {
      if (existing.id === incoming.id || existing.slug === incoming.slug) {
        const merged = { ...existing, ...incoming, updatedAt: nowIso };
        this.productsById.set(existing.id, merged);
        this.rebuildInvertedIndex();
        this.persistToDisk();
        return { action: 'updated', product: merged };
      }

      for (const v of existing.variants) {
        const sameAsin = incomingVar.asin && v.asin === incomingVar.asin;
        const sameFsn = incomingVar.fsn && v.fsn === incomingVar.fsn;
        if (sameAsin || sameFsn) {
          for (const newListing of incomingVar.listings) {
            const idx = v.listings.findIndex((l) => l.retailerId === newListing.retailerId);
            if (idx >= 0) v.listings[idx] = newListing;
            else v.listings.push(newListing);
          }
          existing.updatedAt = nowIso;
          this.rebuildInvertedIndex();
          this.persistToDisk();
          return { action: 'updated', product: existing, confidence: 100 };
        }
      }
    }

    // 2. Cross-platform match check against existing catalog variants
    const incomingCandidate = variantToMatchCandidate(incoming.name, incoming.brand, incomingVar);
    for (const existing of this.productsById.values()) {
      if (existing.category !== incoming.category && existing.brand.toLowerCase() !== incoming.brand.toLowerCase()) {
        continue;
      }
      for (const v of existing.variants) {
        const result = scoreCrossPlatformMatch(
          variantToMatchCandidate(existing.name, existing.brand, v),
          incomingCandidate
        );
        if (result.status === 'auto_matched') {
          for (const newListing of incomingVar.listings) {
            const idx = v.listings.findIndex((l) => l.retailerId === newListing.retailerId);
            if (idx >= 0) v.listings[idx] = newListing;
            else v.listings.push(newListing);
          }
          existing.matchConfidence = result.score;
          existing.matchStatus = 'auto_matched';
          existing.updatedAt = nowIso;
          this.rebuildInvertedIndex();
          this.persistToDisk();
          return { action: 'merged', product: existing, confidence: result.score };
        }

        if (result.status === 'needs_review') {
          const fkListing = incomingVar.listings.find((l) => l.retailerId === 'flipkart');
          const amzListing = v.listings.find((l) => l.retailerId === 'amazon_in');
          this.pendingReviews.unshift({
            id: `rev-${Date.now()}`,
            confidence: result.score,
            reasons: result.reasons,
            amazonProductId: existing.id,
            amazonTitle: existing.name,
            amazonAsin: v.asin,
            amazonPriceInPaise: amzListing?.currentPriceInPaise ?? null,
            flipkartTitle: incoming.name,
            flipkartFsn: incomingVar.fsn,
            flipkartPriceInPaise: fkListing?.currentPriceInPaise ?? null,
            status: 'pending',
            createdAt: nowIso,
          });
          this.productsById.set(incoming.id, {
            ...incoming,
            matchStatus: 'needs_review',
            matchConfidence: result.score,
            updatedAt: nowIso,
          });
          this.rebuildInvertedIndex();
          this.persistToDisk();
          return { action: 'queued_for_review', product: incoming, confidence: result.score };
        }
      }
    }

    // 3. New standalone catalog record
    const created: ProductRecord = {
      ...incoming,
      status: incoming.status ?? 'active',
      matchStatus: incoming.matchStatus ?? 'single_retailer',
      createdAt: incoming.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    this.registerDynamicCategory(created.categoryLabel || created.category);
    this.productsById.set(created.id, created);
    this.rebuildInvertedIndex();
    this.persistToDisk();
    return { action: 'created', product: created };
  }

  getPendingMatchReviews(): PendingMatchReview[] {
    return this.pendingReviews;
  }

  resolvePendingMatchReview(reviewId: string, decision: 'approved' | 'rejected'): PendingMatchReview | null {
    const rev = this.pendingReviews.find((r) => r.id === reviewId);
    if (!rev) return null;
    rev.status = decision;
    const prod = this.productsById.get(rev.amazonProductId);
    if (prod && decision === 'approved') {
      prod.matchStatus = 'auto_matched';
      prod.matchConfidence = 95;
    }
    this.persistToDisk();
    return rev;
  }

  getCatalogAnalytics() {
    const products = this.getAllProducts();
    let totalVariants = 0;
    let amazonProducts = 0;
    let flipkartProducts = 0;
    let matchedProducts = 0;
    let unmatchedProducts = 0;
    let freshListings = 0;
    let staleListings = 0;
    let unavailableListings = 0;

    const referenceAnchorMs = Math.max(Date.now(), Date.parse('2026-12-17T04:00:00.000Z'));
    const brands = new Set<string>();
    const categories = new Set<string>();

    for (const p of products) {
      brands.add(p.brand);
      categories.add(p.category);
      totalVariants += p.variants.length;

      const hasAmz = p.variants.some((v) => v.listings.some((l) => l.retailerId === 'amazon_in'));
      const hasFk = p.variants.some((v) => v.listings.some((l) => l.retailerId === 'flipkart'));
      if (hasAmz) amazonProducts += 1;
      if (hasFk) flipkartProducts += 1;
      if (hasAmz && hasFk) matchedProducts += 1;
      else unmatchedProducts += 1;

      for (const v of p.variants) {
        for (const l of v.listings) {
          if (!l.inStock || l.currentPriceInPaise === null) {
            unavailableListings += 1;
          } else if (isListingStale(l.lastUpdated, referenceAnchorMs)) {
            staleListings += 1;
          } else {
            freshListings += 1;
          }
        }
      }
    }

    let indexSizeBytes = 0;
    try {
      if (fs.existsSync(this.indexFilePath)) {
        indexSizeBytes = fs.statSync(this.indexFilePath).size;
      }
    } catch {
      indexSizeBytes = 0;
    }

    const recentlyUpdated = [...products]
      .sort((a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? ''))
      .slice(0, 6)
      .map((p) => {
        const analysis = analyzeVariantPricing(p.variants[0], '90d');
        return {
          id: p.id,
          slug: p.slug,
          name: p.name,
          category: p.categoryLabel,
          updatedAt: p.updatedAt ?? p.variants[0]?.listings[0]?.lastUpdated ?? '',
          bestPriceInPaise: analysis.currentLowestInPaise,
          freshnessStatus: analysis.freshnessStatus,
        };
      });

    return {
      totalIndexedProducts: products.length,
      totalVariants,
      amazonProducts,
      flipkartProducts,
      matchedProducts,
      unmatchedProducts,
      pendingReviewCount: this.pendingReviews.filter((r) => r.status === 'pending').length,
      totalCategories: Math.max(categories.size, MARKETPLACE_CATEGORIES.length),
      populatedCategories: categories.size,
      totalBrands: brands.size,
      freshness: {
        current: freshListings,
        stale: staleListings,
        unavailable: unavailableListings,
      },
      storageSizeKb: Math.max(1, Math.round(indexSizeBytes / 1024)),
      invertedIndexTokens: this.invertedIndex.size,
      recentlyUpdated,
    };
  }
}

export const catalogStore = new CatalogRepository();
