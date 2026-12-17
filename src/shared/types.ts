export type RetailerId =
  | 'amazon_in'
  | 'flipkart'
  | 'croma'
  | 'reliance_digital'
  | 'vijay_sales'
  | 'samsung_in'
  | 'apple_in'
  | 'myntra'
  | 'meesho';

export type DataSourceMode = 'authorized_live_api' | 'demonstration';

/**
 * Open string type supporting canonical 16+ retail verticals as well as
 * newly discovered categories from Amazon India & Flipkart API feeds.
 */
export type CategorySlug = string;

export type TimeRangeKey = '7d' | '30d' | '90d' | '180d' | '1y' | 'all';

export type VisualKind =
  | 'smartphone'
  | 'laptop'
  | 'audio'
  | 'tv'
  | 'watch'
  | 'appliance'
  | 'ssd'
  | 'fashion'
  | 'furniture'
  | 'kitchen'
  | 'beauty'
  | 'grocery'
  | 'book'
  | 'gaming'
  | 'sports'
  | 'automotive'
  | 'toy'
  | 'jewellery'
  | 'office';

export interface PricePoint {
  date: string; // YYYY-MM-DD
  amazonPriceInPaise: number | null; // null = missing observation (never fabricated)
  flipkartPriceInPaise: number | null;
  observationNote?: string;
}

export interface RetailerListing {
  retailerId: RetailerId;
  retailerName: string;
  sellerName: string;
  currentPriceInPaise: number | null; // null if unavailable/discontinued
  mrpInPaise: number;
  deliveryChargeInPaise?: number | null; // 0 = free delivery, null = unknown
  inStock: boolean;
  stockLabel: string;
  deliveryEstimate: string;
  rating: number | null;
  reviewCount: number | null;
  productUrl: string;
  officialProductUrl?: string;
  affiliateTagConfigured: boolean;
  lastUpdated: string; // ISO timestamp
  sourceMode: DataSourceMode;
  warrantyInfo?: string;
}

export interface ProductVariant {
  variantId: string;
  sku: string;
  modelNumber: string;
  asin?: string;
  fsn?: string;
  gtin?: string;
  ean?: string;
  upc?: string;
  storage?: string;
  ram?: string;
  size?: string;
  packQuantity?: string;
  color: string;
  edition?: string;
  warrantyInfo?: string;
  imageUrl?: string;
  images?: string[];
  svgKind: VisualKind;
  specs: Record<string, string>;
  listings: RetailerListing[];
  priceHistory: PricePoint[];
}

export interface ProductRecord {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: CategorySlug;
  categoryLabel: string;
  subcategory?: string;
  shortDescription: string;
  tags: string[];
  trending: boolean;
  featuredDeal: boolean;
  sponsored?: boolean;
  status?: 'active' | 'discontinued';
  matchConfidence?: number;
  matchStatus?: 'auto_matched' | 'needs_review' | 'single_retailer' | 'rejected';
  searchCount?: number;
  createdAt?: string;
  updatedAt?: string;
  variants: ProductVariant[];
}

export type DealRecommendation =
  | 'Excellent Deal'
  | 'Good Deal'
  | 'Average Price'
  | 'Consider Waiting'
  | 'Insufficient Historical Data';

export interface DealScoreFactor {
  label: string;
  weight: number;
  score: number;
  detail: string;
}

export interface DropEvent {
  date: string;
  dropPct: number;
  retailerName: string;
  priceInPaise: number;
}

export interface DealAnalysis {
  dealScore: number;
  recommendation: DealRecommendation;
  lowestPriceInPaise: number;
  highestPriceInPaise: number;
  averagePriceInPaise: number;
  currentLowestInPaise: number | null;
  bestTotalCostInPaise: number | null;
  priceDifferenceInPaise: number | null;
  savingsPctVsSecondBest: number;
  freshnessStatus: 'current' | 'stale' | 'unavailable';
  bestRetailerId: RetailerId | null;
  bestRetailerName: string;
  discountVsMrpPct: number;
  discountVsAvgPct: number;
  volatilityPct: number;
  priceDropFrequency30d: number;
  validObservationsCount: number;
  missingObservationsCount: number;
  recentDropDates: DropEvent[];
  breakdown: DealScoreFactor[];
  explanation: string;
}

export interface CategoryDefinition {
  slug: string;
  title: string;
  subtitle: string;
  subcategories: string[];
  svgKind: VisualKind;
  aliases?: string[];
  discoveredDynamically?: boolean;
}

export interface CategorySummary extends CategoryDefinition {
  productCount: number;
  brands: string[];
}

export interface RetailerAdapterStatus {
  retailerId: RetailerId;
  retailerName: string;
  integrationPhase: 'active_adapter' | 'planned_adapter';
  credentialsConfigured: boolean;
  mode: DataSourceMode;
  rateLimitPerMin: number;
  requestsUsedToday?: number;
  dailyQuotaLimit?: number;
  lastSyncAt: string;
  notes: string;
}

export interface BackgroundJobRecord {
  id: string;
  queue: 'price-refresh' | 'alert-evaluator' | 'deal-discovery' | 'category-discovery';
  priority?: 'high' | 'normal' | 'low';
  productId: string;
  status: 'completed' | 'running' | 'retrying' | 'dead_letter';
  attempts: number;
  durationMs: number;
  message: string;
  timestamp: string;
}

export interface PendingMatchReview {
  id: string;
  confidence: number;
  reasons: string[];
  amazonProductId: string;
  amazonTitle: string;
  amazonAsin?: string;
  amazonPriceInPaise: number | null;
  flipkartTitle: string;
  flipkartFsn?: string;
  flipkartPriceInPaise: number | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}
