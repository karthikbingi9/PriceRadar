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

export type CategorySlug =
  | 'smartphones'
  | 'laptops'
  | 'audio'
  | 'televisions'
  | 'wearables'
  | 'home-appliances'
  | 'accessories'
  | 'fashion';

export type TimeRangeKey = '7d' | '30d' | '90d' | '180d' | '1y' | 'all';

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
  inStock: boolean;
  stockLabel: string;
  deliveryEstimate: string;
  rating: number | null;
  reviewCount: number | null;
  productUrl: string;
  affiliateTagConfigured: boolean;
  lastUpdated: string; // ISO timestamp
  sourceMode: DataSourceMode;
}

export interface ProductVariant {
  variantId: string;
  sku: string;
  modelNumber: string;
  asin?: string;
  fsn?: string;
  storage?: string;
  ram?: string;
  color: string;
  edition?: string;
  imageUrl?: string;
  svgKind: 'smartphone' | 'laptop' | 'audio' | 'tv' | 'watch' | 'appliance' | 'ssd' | 'fashion';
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
  shortDescription: string;
  tags: string[];
  trending: boolean;
  featuredDeal: boolean;
  sponsored?: boolean;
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

export interface RetailerAdapterStatus {
  retailerId: RetailerId;
  retailerName: string;
  integrationPhase: 'active_adapter' | 'planned_adapter';
  credentialsConfigured: boolean;
  mode: DataSourceMode;
  rateLimitPerMin: number;
  lastSyncAt: string;
  notes: string;
}

export interface BackgroundJobRecord {
  id: string;
  queue: 'price-refresh' | 'alert-evaluator' | 'deal-discovery';
  productId: string;
  status: 'completed' | 'running' | 'retrying' | 'dead_letter';
  attempts: number;
  durationMs: number;
  message: string;
  timestamp: string;
}
