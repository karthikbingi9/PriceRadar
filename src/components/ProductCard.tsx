import { ArrowDownRight, Bookmark, BookmarkCheck, GitCompareArrows } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../shared/formatters';
import { analyzeVariantPricing } from '../shared/priceAnalysis';
import type { ProductRecord } from '../shared/types';
import { DealScoreIndicator, ProductVisual } from './LiquidGlassPrimitives';

function MiniSparkline({ points }: { points: (number | null)[] }) {
  const valid = points.filter((p): p is number => p !== null);
  if (valid.length < 2) return null;
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const span = Math.max(1, max - min);
  const coords = valid
    .map((val, idx) => {
      const x = (idx / (valid.length - 1)) * 100;
      const y = 26 - ((val - min) / span) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox="0 0 100 28" className="w-24 h-7 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-emerald-600 dark:text-emerald-400"
        points={coords}
      />
    </svg>
  );
}

export function ProductCard({
  product,
  variantIndex = 0,
  onOpenProduct,
}: {
  product: ProductRecord;
  variantIndex?: number;
  onOpenProduct: (slug: string) => void;
}) {
  const { watchlist, addToWatchlist, removeFromWatchlist, compareIds, toggleCompareVariant } =
    useApp();

  const variant = product.variants[variantIndex] ?? product.variants[0];
  const analysis = analyzeVariantPricing(variant, '90d');
  const isSaved = watchlist.some((w) => w.variantId === variant.variantId);
  const isCompared = compareIds.includes(variant.variantId);

  const sparklinePoints = variant.priceHistory
    .slice(-24)
    .map((pt) => pt.flipkartPriceInPaise ?? pt.amazonPriceInPaise);

  const handleToggleWatchlist = () => {
    if (isSaved) {
      const found = watchlist.find((w) => w.variantId === variant.variantId);
      if (found) void removeFromWatchlist(found.id);
    } else {
      const currentRupees = analysis.currentLowestInPaise
        ? Math.round(analysis.currentLowestInPaise / 100)
        : 0;
      void addToWatchlist({
        productId: product.id,
        variantId: variant.variantId,
        collectionName: product.categoryLabel,
        savedPrice: currentRupees,
        targetPrice: Math.round(currentRupees * 0.92),
      });
    }
  };

  return (
    <article className="group liquid-glass rounded-3xl p-5 flex flex-col justify-between gap-4 transition-transform duration-200 hover:-translate-y-0.5">
      <div className="space-y-4">
        <a
          href={`/product/${product.slug}`}
          onClick={(e) => {
            e.preventDefault();
            onOpenProduct(product.slug);
          }}
          className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-2xl"
        >
          <ProductVisual
            imageUrl={variant.imageUrl}
            svgKind={variant.svgKind}
            alt={`${product.name} ${variant.storage ?? ''} ${variant.color}`.trim()}
            className="h-48"
          />
        </a>

        {/* Clean Unboxed Metadata */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            <span>{product.categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{product.brand}</span>
            {variant.storage && (
              <>
                <span aria-hidden="true">·</span>
                <span>{variant.storage}</span>
              </>
            )}
          </div>

          <a
            href={`/product/${product.slug}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenProduct(product.slug);
            }}
            className="block font-display text-base font-semibold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors line-clamp-2"
          >
            {product.name} — {variant.color}
          </a>
        </div>
      </div>

      {/* Pricing & Sparkline */}
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {formatINR(analysis.currentLowestInPaise)}
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs">
              {analysis.discountVsMrpPct > 0 && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  {analysis.discountVsMrpPct}% off MRP
                </span>
              )}
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                Best on {analysis.bestRetailerName}
              </span>
            </div>
          </div>
          <MiniSparkline points={sparklinePoints} />
        </div>

        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Low: </span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatINR(analysis.lowestPriceInPaise)}
            </span>
          </div>
          <DealScoreIndicator
            score={analysis.dealScore}
            recommendation={analysis.recommendation}
          />
        </div>

        {/* Interactive Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenProduct(product.slug)}
            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            Compare Prices
          </button>

          <button
            type="button"
            onClick={handleToggleWatchlist}
            aria-label={isSaved ? `Remove ${product.name} from watchlist` : `Save ${product.name} to watchlist`}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
              isSaved
                ? 'bg-emerald-600/15 border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                : 'border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => toggleCompareVariant(variant.variantId)}
            aria-label={isCompared ? `Remove ${product.name} from comparison` : `Add ${product.name} to comparison`}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
              isCompared
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white/20 dark:border-white/30'
                : 'border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            <GitCompareArrows className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
