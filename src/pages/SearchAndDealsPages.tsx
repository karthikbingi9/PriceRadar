import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Filter, Search, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../shared/catalogData';
import { GlassPanel, EmptyState, SkeletonCard } from '../components/LiquidGlassPrimitives';
import { ProductCard } from '../components/ProductCard';
import type { ProductRecord } from '../shared/types';

export function SearchResultsPage({
  initialQuery,
  initialCategory = 'all',
  onNavigate,
}: {
  initialQuery: string;
  initialCategory?: string;
  onNavigate: (path: string) => void;
}) {
  const { recordSearchQuery } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [brand, setBrand] = useState('all');
  const [sort, setSort] = useState('relevance');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [items, setItems] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [urlNotice, setUrlNotice] = useState('');

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  const brands = useMemo(() => {
    return Array.from(new Set(DEMO_CATALOG.map((p) => p.brand))).sort();
  }, []);

  const fetchResults = async () => {
    setLoading(true);
    setUrlNotice('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (category !== 'all') params.set('category', category);
      if (brand !== 'all') params.set('brand', brand);
      if (sort !== 'relevance') params.set('sort', sort);
      if (inStockOnly) params.set('inStockOnly', 'true');
      if (Number(maxPrice) > 0) params.set('maxPrice', maxPrice);

      const res = await fetch(`/api/products?${params.toString()}`);
      const data = await res.json();
      setItems(data.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchResults();
  }, [category, brand, sort, inStockOnly, maxPrice, initialQuery]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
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
      }
    }
    void fetchResults();
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Universal Product Search
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Search by product name, brand, model number, ASIN, or validated Amazon.in / Flipkart.com URL.
        </p>
      </div>

      {/* Filter & Search Bar */}
      <GlassPanel elevated className="p-5 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 flex items-center bg-white/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 rounded-xl px-3">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <label htmlFor="search-page-input" className="sr-only">
              Search products
            </label>
            <input
              id="search-page-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, model numbers, ASINs, or product URLs..."
              className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Search Catalog
          </button>
        </form>

        {urlNotice && (
          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{urlNotice}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1 font-medium">
              <Filter className="w-3.5 h-3.5" /> Category
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              <option value="smartphones">Smartphones</option>
              <option value="laptops">Laptops</option>
              <option value="audio">Audio</option>
              <option value="televisions">Televisions</option>
              <option value="wearables">Wearables</option>
              <option value="home-appliances">Home Appliances</option>
              <option value="accessories">Storage &amp; Accessories</option>
              <option value="fashion">Fashion &amp; Footwear</option>
            </select>
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium block">Brand</span>
            <select
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium block">Max Price (₹)</span>
            <input
              type="number"
              min="0"
              placeholder="e.g. 50000"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1 font-medium">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Sort By
            </span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="relevance">Relevance</option>
              <option value="deal_score">Deal Score (High–Low)</option>
              <option value="price_asc">Price (Low–High)</option>
              <option value="price_desc">Price (High–Low)</option>
              <option value="discount">Discount %</option>
              <option value="rating">Customer Rating</option>
            </select>
          </label>

          <label className="flex items-end pb-2 gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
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
        <EmptyState
          title="No matching tracked products"
          description="Try broadening your price ceiling, clearing category filters, or pasting an Amazon.in / Flipkart.com product URL."
          actionLabel="Reset Filters"
          onAction={() => {
            setQuery('');
            setCategory('all');
            setBrand('all');
            setMaxPrice('');
            setInStockOnly(false);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((product) => (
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

export function DealsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [section, setSection] = useState<
    'todaysBest' | 'biggestDrops' | 'historicalLows' | 'trending' | 'under999' | 'under4999' | 'under9999'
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
  const categories = [
    { slug: 'smartphones', title: 'Smartphones', subtitle: 'Flagship & 5G phones across Amazon & Flipkart' },
    { slug: 'laptops', title: 'Laptops', subtitle: 'Ultrabooks, creator machines & MacBooks' },
    { slug: 'audio', title: 'Audio & ANC', subtitle: 'Noise-cancelling headphones & TWS earbuds' },
    { slug: 'televisions', title: '4K & OLED TVs', subtitle: 'Large-screen OLED evo & QLED panels' },
    { slug: 'wearables', title: 'Wearables', subtitle: 'AMOLED GPS smartwatches & fitness trackers' },
    { slug: 'home-appliances', title: 'Home Appliances', subtitle: 'Air fryers, kitchen tech & smart home' },
    { slug: 'accessories', title: 'Storage & Accessories', subtitle: 'NVMe SSDs, GaN chargers & cables' },
    { slug: 'fashion', title: 'Fashion & Footwear', subtitle: 'Running shoes & everyday essentials' },
  ];

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Product Categories
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Browse tracked Indian product verticals with variant-verified price histories.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {categories.map((cat) => {
          const count = DEMO_CATALOG.filter((p) => p.category === cat.slug).length;
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className="text-left liquid-glass rounded-3xl p-6 space-y-2 hover:-translate-y-0.5 transition-transform"
            >
              <div className="text-xs font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                {count} tracked SKU{count === 1 ? '' : 's'}
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {cat.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {cat.subtitle}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
