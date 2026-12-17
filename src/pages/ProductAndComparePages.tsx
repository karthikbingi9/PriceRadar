import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitCompareArrows,
  Link2,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../shared/catalogData';
import { calculateDiscountPct, formatINR, formatRelativeDate } from '../shared/formatters';
import { areVariantsCompatible } from '../shared/matching';
import { analyzeVariantPricing, getListingTotalCostInPaise, isListingStale } from '../shared/priceAnalysis';
import { GlassPanel, ProductVisual, SkeletonCard } from '../components/LiquidGlassPrimitives';
import { PriceHistoryChart } from '../components/PriceHistoryChart';
import type { ProductRecord } from '../shared/types';

export function ProductDetailPage({
  slug,
  onNavigate,
}: {
  slug: string;
  onNavigate: (path: string) => void;
}) {
  const {
    watchlist,
    addToWatchlist,
    removeFromWatchlist,
    createAlert,
    compareIds,
    toggleCompareVariant,
    evaluateDemoNotification,
    pushToast,
  } = useApp();

  const [product, setProduct] = useState<ProductRecord | null>(null);
  const [variantIdx, setVariantIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(true);
  const [alertType, setAlertType] = useState<'target_price' | 'percentage_drop' | 'historical_low' | 'restock'>('target_price');
  const [targetRupees, setTargetRupees] = useState('');
  const [dropPct, setDropPct] = useState('10');
  const [channels, setChannels] = useState<('in_app' | 'email' | 'push' | 'telegram')[]>(['in_app', 'email']);
  const [recommendations, setRecommendations] = useState<
    {
      productId: string;
      slug: string;
      name: string;
      currentPriceInPaise: number;
      dealScore: number;
      rationale: string;
    }[]
  >([]);

  useEffect(() => {
    setLoading(true);
    setVariantIdx(0);
    fetch(`/api/products/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Not found'))))
      .then((data) => {
        setProduct(data.product);
        setLoading(false);
        const firstVariant = data.product?.variants?.[0];
        if (firstVariant?.analysis?.currentLowestInPaise) {
          setTargetRupees(
            String(Math.round((firstVariant.analysis.currentLowestInPaise / 100) * 0.92))
          );
        }
        return fetch(
          `/api/recommendations?exclude=${encodeURIComponent(data.product.id)}&category=${encodeURIComponent(data.product.category)}`
        );
      })
      .then((r) => r?.json())
      .then((rec) => {
        if (rec?.items) setRecommendations(rec.items);
      })
      .catch(() => {
        setProduct(null);
        setLoading(false);
      });
  }, [slug]);

  const variant = product?.variants[variantIdx] ?? product?.variants[0] ?? null;
  const analysis = useMemo(
    () => (variant ? analyzeVariantPricing(variant, 'all') : null),
    [variant]
  );

  if (loading) {
    return (
      <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!product || !variant || !analysis) {
    return (
      <div className="px-4 sm:px-6 pt-12 max-w-xl mx-auto text-center space-y-4">
        <GlassPanel className="p-8 space-y-3">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Product Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            The requested SKU could not be located in our verified catalog.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/search')}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
          >
            Back to Search
          </button>
        </GlassPanel>
      </div>
    );
  }

  const isSaved = watchlist.some((w) => w.variantId === variant.variantId);
  const isCompared = compareIds.includes(variant.variantId);
  const hasLiveSource = variant.listings.some((l) => l.sourceMode === 'authorized_live_api');
  const warrantyLabel =
    variant.warrantyInfo || variant.listings.find((l) => l.warrantyInfo)?.warrantyInfo;

  const handleOutboundClick = async (retailerId: string) => {
    try {
      await fetch('/api/affiliate/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          variantId: variant.variantId,
          retailerId,
        }),
      });
    } catch {
      // Non-blocking telemetry
    }
  };

  const handleCreateAlert = async (e: FormEvent) => {
    e.preventDefault();
    await createAlert({
      productId: product.id,
      variantId: variant.variantId,
      alertType,
      targetPrice: alertType === 'target_price' ? Number(targetRupees || 0) : undefined,
      dropPercentage: alertType === 'percentage_drop' ? Number(dropPct || 10) : undefined,
      channels: channels.length ? channels : ['in_app'],
      frequency: 'instant',
      active: true,
    });
    if (analysis.currentLowestInPaise) {
      await evaluateDemoNotification(product.id, product.name, analysis.currentLowestInPaise);
    }
  };

  const toggleChannel = (ch: 'in_app' | 'email' | 'push' | 'telegram') => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onNavigate('/')} className="hover:text-slate-900 dark:hover:text-white">
          Home
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => onNavigate(`/search?category=${encodeURIComponent(product.category)}`)}
          className="hover:text-slate-900 dark:hover:text-white"
        >
          {product.categoryLabel}
        </button>
        {product.subcategory && (
          <>
            <span aria-hidden="true">/</span>
            <span>{product.subcategory}</span>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 dark:text-white font-medium">{product.name}</span>
      </nav>

      {/* Top Split: Product Visual + Retailer Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <GlassPanel elevated className="p-4">
            <ProductVisual
              imageUrl={variant.imageUrl}
              svgKind={variant.svgKind}
              alt={`${product.name} ${variant.color}`}
              className="h-72 sm:h-80"
            />
          </GlassPanel>

          {/* Variant Selector (Never mix different variants!) */}
          {product.variants.length > 1 && (
            <GlassPanel className="p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Select Exact Variant (Strict Model &amp; Storage Isolation)
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v, idx) => (
                  <button
                    key={v.variantId}
                    type="button"
                    onClick={() => setVariantIdx(idx)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      idx === variantIdx
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/60 dark:bg-white/5 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/10'
                    }`}
                  >
                    {[v.storage, v.ram, v.size, v.packQuantity, v.color].filter(Boolean).join(' · ')}
                  </button>
                ))}
              </div>
            </GlassPanel>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">{product.brand}</span>
              <span aria-hidden="true">·</span>
              <span>Model {variant.modelNumber}</span>
              {variant.asin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">ASIN {variant.asin}</span>
                </>
              )}
              {variant.fsn && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">FSN {variant.fsn}</span>
                </>
              )}
              {(variant.ean || variant.gtin || variant.upc) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    GTIN/EAN {variant.ean ?? variant.gtin ?? variant.upc}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  analysis.freshnessStatus === 'current'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : analysis.freshnessStatus === 'stale'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                }`}
              >
                <Clock className="w-3 h-3" />
                {analysis.freshnessStatus === 'current'
                  ? 'Fresh (<=24h)'
                  : analysis.freshnessStatus === 'stale'
                    ? 'Stale (>24h)'
                    : 'Unavailable'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{hasLiveSource ? 'Authorized Live API' : 'Demonstration Mode'}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
              {product.name}{' '}
              {[variant.storage, variant.ram, variant.size, variant.packQuantity, variant.color].filter(Boolean).length > 0 && (
                <span>
                  ({[variant.storage, variant.ram, variant.size, variant.packQuantity, variant.color].filter(Boolean).join(', ')})
                </span>
              )}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {product.shortDescription}
            </p>
            {warrantyLabel && (
              <div className="text-xs text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5 pt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Warranty: {warrantyLabel}</span>
              </div>
            )}
          </div>

          {/* Best Price & Quick Actions */}
          <GlassPanel elevated className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Lowest Total Landed Price ({analysis.bestRetailerName})
                </div>
                <div className="flex flex-wrap items-baseline gap-3 mt-1">
                  <span className="font-mono-num text-3xl font-extrabold text-slate-900 dark:text-white">
                    {formatINR(analysis.bestTotalCostInPaise ?? analysis.currentLowestInPaise)}
                  </span>
                  {analysis.discountVsMrpPct > 0 && (
                    <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      ↓ {analysis.discountVsMrpPct}% off MRP ({formatINR(variant.listings[0]?.mrpInPaise)})
                    </span>
                  )}
                </div>
                {analysis.priceDifferenceInPaise !== null && analysis.priceDifferenceInPaise > 0 && (
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1 font-mono-num">
                    Save {formatINR(analysis.priceDifferenceInPaise)} ({analysis.savingsPctVsSecondBest}%) vs next cheapest retailer
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isSaved) {
                      const found = watchlist.find((w) => w.variantId === variant.variantId);
                      if (found) void removeFromWatchlist(found.id);
                    } else {
                      const rupees = analysis.currentLowestInPaise
                        ? Math.round(analysis.currentLowestInPaise / 100)
                        : 0;
                      void addToWatchlist({
                        productId: product.id,
                        variantId: variant.variantId,
                        collectionName: product.categoryLabel,
                        savedPrice: rupees,
                        targetPrice: Math.round(rupees * 0.92),
                      });
                    }
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                    isSaved
                      ? 'bg-emerald-600/15 border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                  {isSaved ? 'In Watchlist' : 'Watchlist'}
                </button>

                <button
                  type="button"
                  onClick={() => toggleCompareVariant(variant.variantId)}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                    isCompared
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white/20'
                      : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <GitCompareArrows className="w-4 h-4" />
                  {isCompared ? 'Comparing' : 'Compare'}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href);
                      setCopiedLink(true);
                      pushToast('Product link copied to clipboard', 'success');
                      setTimeout(() => setCopiedLink(false), 2000);
                    } catch {
                      pushToast('Copy failed — copy the address bar URL instead', 'info');
                    }
                  }}
                  aria-label="Copy product link"
                  className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
                  {copiedLink ? 'Copied' : 'Copy Link'}
                </button>
              </div>
            </div>

            {/* Retailer Comparison Table */}
            <div className="space-y-2.5 pt-2">
              {variant.listings.map((listing) => {
                const totalCostInPaise = getListingTotalCostInPaise(listing);
                const deliveryPaise = Math.max(0, listing.deliveryChargeInPaise ?? 0);
                const isLowest =
                  listing.inStock &&
                  totalCostInPaise !== null &&
                  totalCostInPaise === analysis.bestTotalCostInPaise;
                const disc = calculateDiscountPct(listing.currentPriceInPaise, listing.mrpInPaise);
                const stale = isListingStale(
                  listing.lastUpdated,
                  Math.max(Date.now(), Date.parse('2026-12-17T04:00:00.000Z'))
                );
                return (
                  <div
                    key={listing.retailerId}
                    className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isLowest
                        ? 'bg-emerald-500/10 border-emerald-600/40'
                        : 'bg-white/50 dark:bg-white/5 border-slate-200/70 dark:border-white/10'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {listing.retailerName}
                        </span>
                        {isLowest && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Best Total Price
                          </span>
                        )}
                        {stale && listing.inStock && (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            Stale (&gt;24h)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span>Seller: {listing.sellerName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{listing.stockLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{listing.deliveryEstimate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {deliveryPaise > 0 ? `+ ${formatINR(deliveryPaise)} delivery` : 'Free delivery'}
                        </span>
                        {listing.rating && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {listing.rating} ({listing.reviewCount?.toLocaleString('en-IN')})
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                        <span>Last verified: {formatRelativeDate(listing.lastUpdated)}</span>
                        {listing.officialProductUrl && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={listing.officialProductUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-600 dark:text-slate-300 hover:underline"
                            >
                              Official Listing
                            </a>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-right">
                        <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                          {formatINR(totalCostInPaise)}
                        </div>
                        {deliveryPaise > 0 && listing.currentPriceInPaise !== null && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            Base {formatINR(listing.currentPriceInPaise)}
                          </div>
                        )}
                        {disc > 0 && (
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            Save {disc}% vs MRP
                          </div>
                        )}
                      </div>

                      <a
                        href={listing.productUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => void handleOutboundClick(listing.retailerId)}
                        className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                          listing.inStock
                            ? 'bg-slate-900 dark:bg-emerald-600 text-white hover:opacity-90'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500 pointer-events-none'
                        }`}
                      >
                        {listing.inStock ? 'Buy Now' : 'Out of Stock'}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassPanel>
        </div>
      </div>

      {/* Price History Chart */}
      <GlassPanel elevated className="p-6 sm:p-8 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Historical Price Tracking
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Observed retailer price history across Amazon India and Flipkart with honest missing-observation gaps.
          </p>
        </div>
        <PriceHistoryChart variant={variant} />
      </GlassPanel>

      {/* Deal Score Breakdown & Price Alert Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <GlassPanel className="lg:col-span-7 p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                PriceRadar Deal Analysis
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Transparent scoring formula — never speculative future price guarantees.
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono-num text-3xl font-extrabold text-emerald-700 dark:text-emerald-400">
                {analysis.dealScore}/100
              </div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {analysis.recommendation}
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {analysis.explanation}
          </p>

          <div className="space-y-3">
            {analysis.breakdown.map((factor) => (
              <div key={factor.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {factor.label} ({factor.weight}% weight)
                  </span>
                  <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {factor.score}/100
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{ width: `${factor.score}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{factor.detail}</p>
              </div>
            ))}
          </div>

          {analysis.recentDropDates.length > 0 && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recent Recorded Price Drops
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {analysis.recentDropDates.map((drop) => (
                  <div
                    key={`${drop.date}-${drop.retailerName}`}
                    className="flex items-center justify-between rounded-xl px-3 py-2 bg-white/50 dark:bg-white/5"
                  >
                    <span className="text-slate-600 dark:text-slate-300">
                      {drop.date} · {drop.retailerName}
                    </span>
                    <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                      -{drop.dropPct}% ({formatINR(drop.priceInPaise)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </GlassPanel>

        {/* Inline Alert Configurator */}
        <GlassPanel elevated className="lg:col-span-5 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-emerald-600" />
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Set Price Drop Alert
            </h2>
          </div>

          <form onSubmit={handleCreateAlert} className="space-y-4">
            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Alert Trigger</span>
              <select
                value={alertType}
                onChange={(e) => setAlertType(e.target.value as typeof alertType)}
                className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
              >
                <option value="target_price">Target Price (₹)</option>
                <option value="percentage_drop">Percentage Price Drop (%)</option>
                <option value="historical_low">New Historical Low</option>
                <option value="restock">Back in Stock / Restock</option>
              </select>
            </label>

            {alertType === 'target_price' && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Target Price (INR ₹)
                </span>
                <input
                  type="number"
                  min="1"
                  required
                  value={targetRupees}
                  onChange={(e) => setTargetRupees(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </label>
            )}

            {alertType === 'percentage_drop' && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Minimum Drop Percentage (%)
                </span>
                <input
                  type="number"
                  min="1"
                  max="90"
                  required
                  value={dropPct}
                  onChange={(e) => setDropPct(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </label>
            )}

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                Notification Channels
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['in_app', 'In-App'],
                    ['email', 'Email'],
                    ['push', 'Browser Push'],
                    ['telegram', 'Telegram Bot'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleChannel(key)}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border text-left transition-colors ${
                      channels.includes(key)
                        ? 'bg-emerald-600/15 border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              Activate Price Alert
            </button>
          </form>
        </GlassPanel>
      </div>

      {/* Specifications & Smart Alternatives */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <GlassPanel className="lg:col-span-6 p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Verified Specifications
          </h2>
          <dl className="divide-y divide-slate-200/70 dark:divide-white/10 text-sm">
            {Object.entries(variant.specs).map(([k, v]) => (
              <div key={k} className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-medium text-slate-900 dark:text-white text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </GlassPanel>

        <GlassPanel className="lg:col-span-6 p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Statistical Alternatives
          </h2>
          <div className="space-y-3">
            {recommendations.map((rec) => (
              <button
                key={rec.productId}
                type="button"
                onClick={() => onNavigate(`/product/${rec.slug}`)}
                className="w-full text-left rounded-2xl p-4 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 hover:border-emerald-500/40 transition-colors flex items-center justify-between gap-4"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {rec.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {rec.rationale}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                    {formatINR(rec.currentPriceInPaise)}
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Score {rec.dealScore}/100
                  </div>
                </div>
              </button>
            ))}
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}

export function ComparePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { compareIds, toggleCompareVariant, clearCompare } = useApp();
  const [catalogProducts, setCatalogProducts] = useState<ProductRecord[]>(DEMO_CATALOG);

  useEffect(() => {
    fetch('/api/products?limit=100')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.items) && data.items.length > 0) {
          setCatalogProducts(data.items as ProductRecord[]);
        }
      })
      .catch(() => {
        // Keep initial seed catalog fallback
      });
  }, []);

  const allVariants = useMemo(() => {
    return catalogProducts.flatMap((product) =>
      product.variants.map((variant) => ({
        product,
        variant,
        analysis: analyzeVariantPricing(variant, '90d'),
      }))
    );
  }, [catalogProducts]);

  const selectedItems = useMemo(() => {
    return compareIds
      .map((vid) => allVariants.find((entry) => entry.variant.variantId === vid))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [compareIds, allVariants]);

  const specKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of selectedItems) {
      Object.keys(item.variant.specs).forEach((k) => keys.add(k));
    }
    return Array.from(keys);
  }, [selectedItems]);

  const compatibilityWarnings = useMemo(() => {
    if (selectedItems.length < 2) return [];
    return selectedItems.slice(1).map((item) => ({
      title: `${selectedItems[0].product.name} (${selectedItems[0].variant.storage ?? selectedItems[0].variant.color}) vs ${item.product.name} (${item.variant.storage ?? item.variant.color})`,
      ...areVariantsCompatible(selectedItems[0].variant, item.variant),
    }));
  }, [selectedItems]);

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Side-by-Side Product Comparison
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Compare up to 4 product variants side by side with strict model &amp; variant verification.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Add product variant to comparison"
            value=""
            onChange={(e) => {
              if (e.target.value) toggleCompareVariant(e.target.value);
            }}
            className="rounded-xl liquid-glass px-3 py-2 text-xs font-medium text-slate-900 dark:text-white max-w-xs"
          >
            <option value="">+ Add Variant ({compareIds.length}/4)</option>
            {allVariants.map(({ product, variant }) => (
              <option key={variant.variantId} value={variant.variantId}>
                {product.name} ({[variant.storage, variant.size, variant.packQuantity, variant.color].filter(Boolean).join(', ')})
              </option>
            ))}
          </select>
          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={clearCompare}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {compatibilityWarnings.some((w) => !w.compatible) && (
        <GlassPanel className="p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-semibold block">
              Variant Compatibility Notice (Comparing Distinct Configurations)
            </span>
            {compatibilityWarnings
              .filter((w) => !w.compatible)
              .map((w) => (
                <div key={w.title}>
                  {w.title}: {w.reason}
                </div>
              ))}
          </div>
        </GlassPanel>
      )}

      {selectedItems.length === 0 ? (
        <GlassPanel className="p-10 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            No variants selected for comparison
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Use the selector above or click Compare on any product card to add up to 4 items.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/search')}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
          >
            Browse Products
          </button>
        </GlassPanel>
      ) : (
        <GlassPanel elevated className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-white/10">
                <th className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400 w-44">
                  Attribute
                </th>
                {selectedItems.map(({ product, variant }) => (
                  <th key={variant.variantId} className="p-4 align-top min-w-[200px]">
                    <div className="space-y-2">
                      <ProductVisual
                        imageUrl={variant.imageUrl}
                        svgKind={variant.svgKind}
                        alt={product.name}
                        className="h-32"
                      />
                      <button
                        type="button"
                        onClick={() => onNavigate(`/product/${product.slug}`)}
                        className="font-display text-sm font-bold text-slate-900 dark:text-white hover:text-emerald-600 text-left block"
                      >
                        {product.name}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                        {[variant.storage, variant.size, variant.packQuantity, variant.color].filter(Boolean).join(' · ')}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCompareVariant(variant.variantId)}
                        className="text-[11px] text-red-600 dark:text-red-400 hover:underline font-medium"
                      >
                        Remove
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-sm">
              <tr>
                <td className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Best Landed Price
                </td>
                {selectedItems.map(({ variant, analysis }) => (
                  <td key={variant.variantId} className="p-4 font-mono-num font-bold text-slate-900 dark:text-white">
                    {formatINR(analysis.bestTotalCostInPaise ?? analysis.currentLowestInPaise)}
                    <div className="text-[11px] font-sans font-normal text-emerald-700 dark:text-emerald-400">
                      {analysis.bestRetailerName}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Data Freshness
                </td>
                {selectedItems.map(({ variant, analysis }) => (
                  <td key={variant.variantId} className="p-4 text-xs font-medium capitalize">
                    {analysis.freshnessStatus === 'current'
                      ? 'Fresh (<=24h)'
                      : analysis.freshnessStatus === 'stale'
                        ? 'Stale (>24h)'
                        : 'Unavailable'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Deal Score
                </td>
                {selectedItems.map(({ variant, analysis }) => (
                  <td key={variant.variantId} className="p-4 font-mono-num font-semibold">
                    {analysis.dealScore}/100 ({analysis.recommendation})
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  90-Day Recorded Low
                </td>
                {selectedItems.map(({ variant, analysis }) => (
                  <td key={variant.variantId} className="p-4 font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                    {formatINR(analysis.lowestPriceInPaise)}
                  </td>
                ))}
              </tr>
              {specKeys.map((specKey) => (
                <tr key={specKey}>
                  <td className="p-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {specKey}
                  </td>
                  {selectedItems.map(({ variant }) => (
                    <td key={variant.variantId} className="p-4 text-xs text-slate-700 dark:text-slate-300">
                      {variant.specs[specKey] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </GlassPanel>
      )}
    </div>
  );
}
