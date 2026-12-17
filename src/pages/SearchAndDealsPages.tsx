import { useEffect, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Filter,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../shared/formatters';
import { GlassPanel, EmptyState, SkeletonCard } from '../components/LiquidGlassPrimitives';
import { ProductCard } from '../components/ProductCard';
import type { CategorySummary, ProductRecord } from '../shared/types';

export function SearchResultsPage({
  initialQuery,
  initialCategory = 'all',
  onNavigate,
}: {
  initialQuery: string;
  initialCategory?: string;
  onNavigate: (path: string) => void;
}) {
  const { recordSearchQuery, pushToast } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [brand, setBrand] = useState('all');
  const [sort, setSort] = useState('relevance');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [items, setItems] = useState<ProductRecord[]>([]);
  const [dynamicBrands, setDynamicBrands] = useState<string[]>([]);
  const [dynamicCategories, setDynamicCategories] = useState<CategorySummary[]>([]);
  const [didYouMean, setDidYouMean] = useState<string | null>(null);
  const [discoveryNote, setDiscoveryNote] = useState<string | null>(null);
  const [parsedIntentLabel, setParsedIntentLabel] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<
    { id: string; slug: string; name: string; bestPriceInPaise: number | null }[]
  >([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [urlNotice, setUrlNotice] = useState('');

  useEffect(() => {
    setQuery(initialQuery);
    setPage(1);
  }, [initialQuery]);

  useEffect(() => {
    setCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);

  const fetchResults = async (overrideQuery?: string, triggerDiscovery = false, targetPage = page) => {
    setLoading(true);
    setUrlNotice('');
    setDiscoveryNote(null);
    const activeQ = (overrideQuery ?? query).trim();
    try {
      const params = new URLSearchParams();
      if (activeQ) params.set('q', activeQ);
      if (category !== 'all') params.set('category', category);
      if (brand !== 'all') params.set('brand', brand);
      if (sort !== 'relevance') params.set('sort', sort);
      if (inStockOnly) params.set('inStockOnly', 'true');
      if (Number(minPrice) > 0) params.set('minPrice', minPrice);
      if (Number(maxPrice) > 0) params.set('maxPrice', maxPrice);
      if (triggerDiscovery) params.set('discover', 'true');
      params.set('page', String(targetPage));
      params.set('limit', '12');

      const res = await fetch(`/api/products?${params.toString()}`);
      const data = await res.json();
      setItems(data.items ?? []);
      setTotalCount(data.total ?? 0);
      setTotalPages(data.totalPages ?? 1);
      setDidYouMean(data.didYouMean ?? null);
      setDiscoveryNote(data.discoveryNote ?? null);
      if (data.facets?.brands) setDynamicBrands(data.facets.brands);
      if (data.facets?.categories) setDynamicCategories(data.facets.categories);

      const intentParts: string[] = [];
      if (data.parsedIntent?.appliedMaxPriceRupees) {
        intentParts.push(`Under ₹${Number(data.parsedIntent.appliedMaxPriceRupees).toLocaleString('en-IN')}`);
      }
      if (data.parsedIntent?.appliedMinPriceRupees) {
        intentParts.push(`Above ₹${Number(data.parsedIntent.appliedMinPriceRupees).toLocaleString('en-IN')}`);
      }
      if (data.parsedIntent?.appliedCategory && category === 'all') {
        intentParts.push(`Category: ${data.parsedIntent.appliedCategory}`);
      }
      setParsedIntentLabel(intentParts.length > 0 ? intentParts.join(' · ') : null);
    } catch {
      setItems([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchResults(undefined, false, page);
  }, [category, brand, sort, inStockOnly, minPrice, maxPrice, page, initialQuery]);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setShowSuggest(false);
    setPage(1);
    const trimmed = query.trim();
    if (trimmed) {
      await recordSearchQuery(trimmed);
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const res = await fetch('/api/analyze-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setUrlNotice(data.error ?? 'URL validation failed.');
          return;
        }
        if (data.matched && data.product?.slug) {
          onNavigate(`/product/${data.product.slug}`);
          return;
        }
        setUrlNotice(data.message ?? '');
        return;
      }
    }
    void fetchResults(trimmed, true, 1);
  };

  const handleOnDemandDiscover = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setDiscovering(true);
    try {
      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      const data = await res.json();
      setDiscoveryNote(data.message ?? null);
      if (data.discoveredCount > 0) {
        pushToast(`Indexed ${data.discoveredCount} new product(s) into catalog.`, 'success');
        await fetchResults(trimmed, false, 1);
      }
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Universal Product Search
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Full-text search across all indexed categories with natural-language price parsing, typo correction, and authorized URL discovery.
          </p>
        </div>
        <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
          {totalCount} matching SKU{totalCount === 1 ? '' : 's'}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <GlassPanel elevated className="p-5 space-y-4 relative z-20">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 relative">
          <div className="relative flex-1 flex items-center bg-white/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 rounded-xl px-3">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <label htmlFor="search-page-input" className="sr-only">
              Search products
            </label>
            <input
              id="search-page-input"
              type="text"
              value={query}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => setTimeout(() => setShowSuggest(false), 180)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search names, "laptop under 70000", ASIN, GTIN, or Amazon.in / Flipkart URL...'
              className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Search Catalog
          </button>

          {showSuggest && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 liquid-glass-elevated rounded-2xl p-2 space-y-1 z-30">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onMouseDown={() => onNavigate(`/product/${s.slug}`)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-900/5 dark:hover:bg-white/10 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-900 dark:text-white">{s.name}</span>
                  <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                    {formatINR(s.bestPriceInPaise)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        {parsedIntentLabel && (
          <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Natural-language filter active: {parsedIntentLabel}
          </div>
        )}

        {didYouMean && (
          <div className="text-xs text-slate-700 dark:text-slate-300">
            Did you mean:{' '}
            <button
              type="button"
              onClick={() => {
                setQuery(didYouMean);
                setPage(1);
                void fetchResults(didYouMean, false, 1);
              }}
              className="font-semibold text-emerald-700 dark:text-emerald-400 underline"
            >
              {didYouMean}
            </button>
            ?
          </div>
        )}

        {urlNotice && (
          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{urlNotice}</p>
        )}

        {discoveryNote && (
          <p className="text-xs text-slate-600 dark:text-slate-300">{discoveryNote}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1 font-medium">
              <Filter className="w-3.5 h-3.5" /> Category
            </span>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              {dynamicCategories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.title} ({cat.productCount})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium block">Brand</span>
            <select
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Brands</option>
              {dynamicBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium block">Min Price (₹)</span>
            <input
              type="number"
              min="0"
              placeholder="0"
              value={minPrice}
              onChange={(e) => {
                setMinPrice(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium block">Max Price (₹)</span>
            <input
              type="number"
              min="0"
              placeholder="e.g. 50000"
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1 font-medium">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Sort By
            </span>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="relevance">Relevance</option>
              <option value="deal_score">Deal Score (High–Low)</option>
              <option value="price_asc">Price (Low–High)</option>
              <option value="price_desc">Price (High–Low)</option>
              <option value="discount">Discount %</option>
              <option value="newest">Recently Added</option>
              <option value="rating">Customer Rating</option>
            </select>
          </label>

          <label className="flex items-end pb-2 gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => {
                setInStockOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            In Stock Only
          </label>
        </div>
      </GlassPanel>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            title="No matching indexed products"
            description="Reset filters or run an authorized on-demand marketplace discovery query for this product."
            actionLabel="Reset Filters"
            onAction={() => {
              setQuery('');
              setCategory('all');
              setBrand('all');
              setMinPrice('');
              setMaxPrice('');
              setInStockOnly(false);
              setPage(1);
            }}
          />
          {query.trim().length >= 2 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => void handleOnDemandDiscover()}
                disabled={discovering}
                className="px-5 py-2.5 rounded-xl liquid-glass text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-2"
              >
                <Compass className="w-4 h-4" />
                {discovering ? 'Checking Authorized APIs...' : `Run On-Demand Discovery for "${query.trim()}"`}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onOpenProduct={(slug) => onNavigate(`/product/${slug}`)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-4 py-2 rounded-xl liquid-glass text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-4 py-2 rounded-xl liquid-glass text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function DealsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [section, setSection] = useState<
    | 'todaysBest'
    | 'biggestDrops'
    | 'recentlyVerifiedDrops'
    | 'recentlyAdded'
    | 'historicalLows'
    | 'trending'
    | 'under999'
    | 'under4999'
    | 'under9999'
  >('todaysBest');
  const [deals, setDeals] = useState<Record<string, ProductRecord[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/deals')
      .then((r) => r.json())
      .then((data) => {
        setDeals(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const tabs: { key: typeof section; label: string }[] = [
    { key: 'todaysBest', label: "Today's Best Deals" },
    { key: 'biggestDrops', label: 'Biggest Price Drops' },
    { key: 'recentlyVerifiedDrops', label: 'Verified Drops' },
    { key: 'recentlyAdded', label: 'Recently Added' },
    { key: 'historicalLows', label: 'Historical Lows' },
    { key: 'trending', label: 'Trending' },
    { key: 'under999', label: 'Under ₹999' },
    { key: 'under4999', label: 'Under ₹4,999' },
    { key: 'under9999', label: 'Under ₹9,999' },
  ];

  const currentItems = deals[section] ?? [];

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Verified Deals Discovery
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Products qualify for deal collections only when verified against observed historical prices.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSection(tab.key)}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap ${
              section === tab.key
                ? 'bg-emerald-600 text-white'
                : 'liquid-glass text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : currentItems.length === 0 ? (
        <EmptyState
          title="No deals in this tier right now"
          description="PriceRadar refuses to fabricate deals to fill empty tiers. Check back after the next verified price sync."
          actionLabel="View Today's Best Deals"
          onAction={() => setSection('todaysBest')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {currentItems.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onOpenProduct={(slug) => onNavigate(`/product/${slug}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function CategoriesPage({
  onSelectCategory,
}: {
  onSelectCategory: (category: string) => void;
}) {
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [totalBrands, setTotalBrands] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((data) => {
        setCategories(data.categories ?? []);
        setTotalProducts(data.totalProducts ?? 0);
        setTotalBrands(data.totalBrands ?? 0);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Marketplace Categories &amp; Subcategories
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Dynamically synchronized Indian retail taxonomy spanning {categories.length} verticals, {totalBrands} brands, and {totalProducts} tracked products.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className="text-left liquid-glass rounded-3xl p-6 space-y-2.5 hover:-translate-y-0.5 transition-transform flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="text-xs font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                  {cat.productCount} tracked SKU{cat.productCount === 1 ? '' : 's'}
                  {cat.discoveredDynamically ? ' · Auto-Discovered' : ''}
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {cat.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {cat.subtitle}
                </p>
              </div>
              {cat.subcategories.length > 0 && (
                <div className="pt-2 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {cat.subcategories.slice(0, 3).join(' · ')}
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
