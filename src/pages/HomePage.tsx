import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BellRing,
  ChevronDown,
  LineChart,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../shared/catalogData';
import { formatINR } from '../shared/formatters';
import { analyzeVariantPricing } from '../shared/priceAnalysis';
import { GlassPanel, SkeletonCard } from '../components/LiquidGlassPrimitives';
import { ProductCard } from '../components/ProductCard';
import type { ProductRecord } from '../shared/types';

const FAQ_ITEMS = [
  {
    q: 'How does PriceRadar verify discounts across Amazon India and Flipkart?',
    a: 'PriceRadar compares current offers against recorded historical observations rather than inflated seller MRPs. Our Deal Score evaluates historical range position, 90-day average discount, cross-retailer price spread, and volatility.',
  },
  {
    q: 'Why does PriceRadar label some feeds as Demonstration Mode?',
    a: 'We never fabricate live retailer prices or bypass anti-bot protections. When Amazon Creators/PA-API 5.0 or Flipkart Affiliate API credentials are not configured in the environment, PriceRadar clearly displays illustrative demonstration snapshots and disables live external scraping.',
  },
  {
    q: 'Do you compare different storage or color variants together?',
    a: 'No. Variants are matched strictly by model number, RAM/storage capacity, and colorway so a 128GB listing is never misleadingly compared against a 256GB listing.',
  },
  {
    q: 'How do price drop notifications avoid spam?',
    a: 'Alerts use deduplication keys and configurable frequency (instant or daily digest) across in-app notifications, email, browser push, and Telegram.',
  },
];

export function HomePage({
  onNavigate,
  onSearchSubmit,
}: {
  onNavigate: (path: string) => void;
  onSearchSubmit: (q: string) => void;
}) {
  const { searchHistory, recordSearchQuery } = useApp();
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeTab, setActiveTab] = useState<'best' | 'drops' | 'recent' | 'trending'>('best');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [dealsData, setDealsData] = useState<{
    todaysBest: ProductRecord[];
    biggestDrops: ProductRecord[];
    recentlyAdded: ProductRecord[];
    trending: ProductRecord[];
  } | null>(null);
  const [suggestions, setSuggestions] = useState<
    { id: string; slug: string; name: string; bestPriceInPaise: number | null }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [urlError, setUrlError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/deals')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setDealsData({
          todaysBest: data.todaysBest ?? [],
          biggestDrops: data.biggestDrops ?? [],
          recentlyAdded: data.recentlyAdded ?? [],
          trending: data.trending ?? [],
        });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setDealsData({
          todaysBest: DEMO_CATALOG.slice(0, 6),
          biggestDrops: DEMO_CATALOG.slice(0, 6),
          recentlyAdded: DEMO_CATALOG.slice(0, 6),
          trending: DEMO_CATALOG.filter((p) => p.trending),
        });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || trimmed.startsWith('http')) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/products/suggest?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((d) => setSuggestions(d.suggestions ?? []))
        .catch(() => setSuggestions([]));
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  const handleHeroSearch = async (e: FormEvent) => {
    e.preventDefault();
    setUrlError('');
    const trimmed = query.trim();
    if (!trimmed) {
      onSearchSubmit('');
      return;
    }
    await recordSearchQuery(trimmed);

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      try {
        const res = await fetch('/api/analyze-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setUrlError(data.error ?? 'Could not validate product URL.');
          return;
        }
        if (data.matched && data.product?.slug) {
          onNavigate(`/product/${data.product.slug}`);
          return;
        }
      } catch {
        setUrlError('Unable to reach URL validator. Please try searching by name or ASIN.');
        return;
      }
    }

    onSearchSubmit(trimmed);
  };

  const featuredIphone = DEMO_CATALOG[0];
  const iphoneAnalysis = analyzeVariantPricing(featuredIphone.variants[0], '90d');

  const activeProducts =
    activeTab === 'best'
      ? dealsData?.todaysBest ?? []
      : activeTab === 'drops'
        ? dealsData?.biggestDrops ?? []
        : activeTab === 'recent'
          ? dealsData?.recentlyAdded ?? []
          : dealsData?.trending ?? [];

  return (
    <div className="space-y-20">
      {/* 1. Hero Section with Universal Glass Search */}
      <section className="pt-6 sm:pt-10 px-4 sm:px-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>Amazon India &amp; Flipkart Price Intelligence</span>
              <span aria-hidden="true">·</span>
              <span>Illustrative Demonstration Mode</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08] text-balance">
              Stop Overpaying. Start Tracking.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Compare prices, track price history, discover genuine deals, and buy at the right time.
            </p>

            {/* Universal Glass Search Bar */}
            <div className="relative z-20">
              <form onSubmit={handleHeroSearch} className="liquid-glass-elevated rounded-2xl p-2 flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                  <label htmlFor="hero-universal-search" className="sr-only">
                    Search products, ASINs, model numbers, or paste Amazon/Flipkart URLs
                  </label>
                  <input
                    id="hero-universal-search"
                    type="text"
                    value={query}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setUrlError('');
                    }}
                    placeholder="Search products, ASIN, or paste Amazon / Flipkart URL"
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setUrlError('');
                      }}
                      aria-label="Clear search input"
                      className="p-1.5 mr-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : (
                    <kbd className="hidden md:inline-flex items-center px-2 py-0.5 mr-2 rounded-md border border-slate-300/70 dark:border-white/15 text-[11px] font-mono-num text-slate-400">
                      /
                    </kbd>
                  )}
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
                >
                  Track &amp; Compare
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {urlError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400 font-medium" role="alert">
                  {urlError}
                </p>
              )}

              {/* Live Suggestions & Recent History Popover */}
              {showSuggestions && (suggestions.length > 0 || searchHistory.length > 0) && (
                <div className="absolute left-0 right-0 mt-2 liquid-glass-elevated rounded-2xl p-3 space-y-2 z-30">
                  {suggestions.length > 0 ? (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-semibold text-slate-400">
                        Matching Products
                      </div>
                      {suggestions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onMouseDown={() => onNavigate(`/product/${s.slug}`)}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-900/5 dark:hover:bg-white/10 flex items-center justify-between text-sm transition-colors"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">
                            {s.name}
                          </span>
                          <span className="font-mono-num text-xs text-emerald-700 dark:text-emerald-400">
                            {formatINR(s.bestPriceInPaise)}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-semibold text-slate-400">
                        Recent Searches
                      </div>
                      <div className="flex flex-wrap gap-2 px-2 pb-1">
                        {searchHistory.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onMouseDown={() => {
                              setQuery(term);
                              onSearchSubmit(term);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-slate-900/5 dark:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-emerald-600/15"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Supported Retailers Row */}
            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Active Adapters:</span>
              <span>Amazon India</span>
              <span aria-hidden="true">·</span>
              <span>Flipkart</span>
              <span aria-hidden="true">·</span>
              <span>Extensible: Croma, Reliance Digital, Vijay Sales, Samsung, Apple</span>
            </div>
          </div>

          {/* Right Column: Hero Liquid Glass Showcase */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <GlassPanel elevated className="p-4 h-full flex flex-col justify-between gap-4">
              <div className="relative overflow-hidden rounded-2xl h-56 sm:h-64">
                <img
                  src="/src/assets/images/hero_radar_showcase_1797508094739.jpg"
                  alt="PriceRadar hardware tracking showcase featuring smartphone, laptop, and headphones"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                  <div>
                    <div className="text-[11px] text-emerald-300 font-medium">
                      Smartphones · Apple
                    </div>
                    <div className="font-display text-base font-bold">
                      Apple iPhone 16 — 128GB
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num text-lg font-bold">
                      {formatINR(iphoneAnalysis.currentLowestInPaise)}
                    </div>
                    <div className="text-[11px] text-emerald-300">
                      Deal Score {iphoneAnalysis.dealScore}/100
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl p-3 bg-white/50 dark:bg-white/5 border border-slate-200/60 dark:border-white/10">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Lowest</div>
                  <div className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatINR(iphoneAnalysis.lowestPriceInPaise)}
                  </div>
                </div>
                <div className="rounded-2xl p-3 bg-white/50 dark:bg-white/5 border border-slate-200/60 dark:border-white/10">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">90d Avg</div>
                  <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {formatINR(iphoneAnalysis.averagePriceInPaise)}
                  </div>
                </div>
                <div className="rounded-2xl p-3 bg-white/50 dark:bg-white/5 border border-slate-200/60 dark:border-white/10">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Highest</div>
                  <div className="font-mono-num text-sm font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                    {formatINR(iphoneAnalysis.highestPriceInPaise)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(`/product/${featuredIphone.slug}`)}
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Inspect Live History &amp; Retailer Split
              </button>
            </GlassPanel>
          </div>
        </div>
      </section>

      {/* 2. Featured Curated Deals / Drops / Trending Grid */}
      <section className="px-4 sm:px-6 max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Verified Market Highlights
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Ranked strictly by PriceRadar Deal Score against observed historical averages.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-2xl liquid-glass"
            role="tablist"
            aria-label="Deal highlight categories"
          >
            {[
              { key: 'best', label: "Today's Best" },
              { key: 'drops', label: 'Biggest Drops' },
              { key: 'recent', label: 'Recently Added' },
              { key: 'trending', label: 'Trending' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key as typeof activeTab)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading
            ? Array.from({ length: 3 }).map((_, idx) => <SkeletonCard key={idx} />)
            : activeProducts.slice(0, 6).map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenProduct={(slug) => onNavigate(`/product/${slug}`)}
                />
              ))}
        </div>

        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => onNavigate('/deals')}
            className="px-6 py-3 rounded-2xl liquid-glass text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/10 transition-colors inline-flex items-center gap-2"
          >
            Explore All Deals &amp; Price Tiers
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* 3. How PriceRadar Works + Categories */}
      <section className="px-4 sm:px-6 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassPanel className="p-6 space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            01. Exact Variant Matching
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Listings are matched by model number, storage, RAM, and color so Apple and Samsung variants are never cross-compared inaccurately.
          </p>
        </GlassPanel>

        <GlassPanel className="p-6 space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <LineChart className="w-5 h-5" />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            02. Transparent Deal Score
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Every 0–100 score discloses its 4 weighted inputs and exposes missing observation days openly rather than interpolating fake history.
          </p>
        </GlassPanel>

        <GlassPanel className="p-6 space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <BellRing className="w-5 h-5" />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            03. Multi-Channel Price Alerts
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Trigger alerts on target rupee thresholds, percentage drops, historical lows, or restocks across in-app, email, push, and Telegram.
          </p>
        </GlassPanel>
      </section>

      {/* 4. Price Alert Introduction Banner */}
      <section className="px-4 sm:px-6 max-w-7xl mx-auto">
        <GlassPanel elevated className="p-8 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Sparkles className="w-4 h-4" />
              Automated Monitoring &amp; Deduplicated Alerts
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Never miss a genuine festival or lightning price drop.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Save products to organized watchlist collections, set custom rupee targets, and monitor estimated potential savings in real time.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/alerts')}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Configure Price Alerts
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/watchlist')}
              className="px-5 py-3 rounded-xl liquid-glass text-sm font-semibold text-slate-900 dark:text-white hover:bg-white/90 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              Open Watchlist
            </button>
          </div>
        </GlassPanel>
      </section>

      {/* 5. FAQ Section */}
      <section className="px-4 sm:px-6 max-w-4xl mx-auto space-y-6">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white text-center">
          Frequently Asked Questions
        </h2>
        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <GlassPanel key={item.q} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4"
                >
                  <span className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </GlassPanel>
            );
          })}
        </div>
      </section>
    </div>
  );
}
