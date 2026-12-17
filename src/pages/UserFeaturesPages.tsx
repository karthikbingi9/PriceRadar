import { useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  Bookmark,
  Check,
  Download,
  LogOut,
  Plus,
  Shield,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../shared/catalogData';
import { formatINR, formatRelativeDate } from '../shared/formatters';
import { analyzeVariantPricing } from '../shared/priceAnalysis';
import { EmptyState, GlassPanel } from '../components/LiquidGlassPrimitives';

function findProductAndVariant(productId: string, variantId: string) {
  const product = DEMO_CATALOG.find((p) => p.id === productId);
  const variant = product?.variants.find((v) => v.variantId === variantId) ?? product?.variants[0];
  return { product, variant };
}

export function WatchlistPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const {
    watchlist,
    addToWatchlist,
    removeFromWatchlist,
    updateWatchlistCollection,
    pushToast,
  } = useApp();
  const [collectionFilter, setCollectionFilter] = useState('All');
  const [quickUrl, setQuickUrl] = useState('');
  const [quickError, setQuickError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCol, setEditCol] = useState('');
  const [editTarget, setEditTarget] = useState('');

  const collections = useMemo(() => {
    const set = new Set<string>(['All']);
    watchlist.forEach((w) => set.add(w.collectionName));
    return Array.from(set);
  }, [watchlist]);

  const filtered = useMemo(() => {
    if (collectionFilter === 'All') return watchlist;
    return watchlist.filter((w) => w.collectionName === collectionFilter);
  }, [watchlist, collectionFilter]);

  const estimatedSavingsRupees = useMemo(() => {
    return watchlist.reduce((sum, item) => {
      const { variant } = findProductAndVariant(item.productId, item.variantId);
      if (!variant) return sum;
      const analysis = analyzeVariantPricing(variant, '90d');
      const currentRupees = analysis.currentLowestInPaise
        ? Math.round(analysis.currentLowestInPaise / 100)
        : item.savedPrice;
      const diff = Math.max(0, item.savedPrice - currentRupees);
      return sum + diff;
    }, 0);
  }, [watchlist]);

  const handleQuickTrackUrl = async (e: FormEvent) => {
    e.preventDefault();
    setQuickError('');
    try {
      const res = await fetch('/api/analyze-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: quickUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickError(data.error ?? 'Invalid URL');
        return;
      }
      if (!data.matched || !data.product) {
        setQuickError(data.message ?? 'Product not yet indexed in demonstration catalog.');
        return;
      }
      const p = data.product;
      const v = p.variants[data.matchedVariantIndex ?? 0];
      const currentRupees = v.analysis?.currentLowestInPaise
        ? Math.round(v.analysis.currentLowestInPaise / 100)
        : 0;
      await addToWatchlist({
        productId: p.id,
        variantId: v.variantId,
        collectionName: p.categoryLabel,
        savedPrice: currentRupees,
        targetPrice: Math.round(currentRupees * 0.92),
      });
      setQuickUrl('');
    } catch {
      setQuickError('Unable to validate product URL.');
    }
  };

  const handleExportCsv = () => {
    const header = 'Product,Variant,Collection,SavedPriceINR,TargetPriceINR,AddedAt\n';
    const rows = watchlist
      .map((item) => {
        const { product, variant } = findProductAndVariant(item.productId, item.variantId);
        return `"${product?.name ?? item.productId}","${variant?.color ?? item.variantId}","${item.collectionName}",${item.savedPrice},${item.targetPrice},"${item.createdAtIso}"`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'priceradar-watchlist.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported watchlist to CSV.', 'success');
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Personal Watchlist
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Organize tracked products into collections, set target rupee prices, and export data.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Estimated Potential Savings
            </div>
            <div className="font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">
              {formatINR(estimatedSavingsRupees * 100)}
            </div>
          </div>
          {watchlist.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-xl liquid-glass text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Quick Track by URL */}
      <GlassPanel className="p-4 space-y-2">
        <form onSubmit={handleQuickTrackUrl} className="flex flex-col sm:flex-row gap-3">
          <label htmlFor="quick-track-url" className="sr-only">
            Paste Amazon India or Flipkart URL
          </label>
          <input
            id="quick-track-url"
            type="url"
            value={quickUrl}
            onChange={(e) => {
              setQuickUrl(e.target.value);
              setQuickError('');
            }}
            placeholder="Paste https://www.amazon.in/dp/B0DGJ7TG4Z or Flipkart URL to track..."
            className="flex-1 rounded-xl bg-white/70 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Track URL
          </button>
        </form>
        {quickError && (
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">{quickError}</p>
        )}
      </GlassPanel>

      {/* Collection Tabs */}
      {watchlist.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {collections.map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => setCollectionFilter(col)}
              className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                collectionFilter === col
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                  : 'liquid-glass text-slate-600 dark:text-slate-300'
              }`}
            >
              {col}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="Your watchlist is empty"
          description="Save products from search or deals to monitor price drops and organize custom collections."
          actionLabel="Discover Deals"
          onAction={() => onNavigate('/deals')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((item) => {
            const { product, variant } = findProductAndVariant(item.productId, item.variantId);
            if (!product || !variant) return null;
            const analysis = analyzeVariantPricing(variant, '90d');
            const currentRupees = analysis.currentLowestInPaise
              ? Math.round(analysis.currentLowestInPaise / 100)
              : 0;
            const targetReached = currentRupees > 0 && currentRupees <= item.targetPrice;

            return (
              <GlassPanel key={item.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.collectionName} · {product.brand} · {variant.color}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/product/${product.slug}`)}
                      className="font-display text-lg font-bold text-slate-900 dark:text-white hover:text-emerald-600 text-left"
                    >
                      {product.name}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeFromWatchlist(item.id)}
                    aria-label={`Remove ${product.name} from watchlist`}
                    className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Current</div>
                    <div className="font-mono-num text-base font-bold text-slate-900 dark:text-white">
                      {formatINR(analysis.currentLowestInPaise)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Saved At</div>
                    <div className="font-mono-num text-base font-semibold text-slate-700 dark:text-slate-300">
                      {formatINR(item.savedPrice * 100)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Target</div>
                    <div
                      className={`font-mono-num text-base font-bold ${
                        targetReached
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatINR(item.targetPrice * 100)}
                    </div>
                  </div>
                </div>

                {editingId === item.id ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <input
                      type="text"
                      value={editCol}
                      onChange={(e) => setEditCol(e.target.value)}
                      placeholder="Collection"
                      className="flex-1 min-w-[120px] rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      value={editTarget}
                      onChange={(e) => setEditTarget(e.target.value)}
                      placeholder="Target ₹"
                      className="w-28 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void updateWatchlistCollection(item.id, editCol, Number(editTarget || 0));
                        setEditingId(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {targetReached ? 'Target reached!' : 'Monitoring active'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditCol(item.collectionName);
                        setEditTarget(String(item.targetPrice));
                      }}
                      className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Edit Target / Collection
                    </button>
                  </div>
                )}
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AlertsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { alerts, createAlert, toggleAlertActive, deleteAlert, evaluateDemoNotification } = useApp();
  const [selectedSlug, setSelectedSlug] = useState(DEMO_CATALOG[0].slug);
  const [alertType, setAlertType] = useState<'target_price' | 'percentage_drop' | 'historical_low' | 'restock'>('target_price');
  const [targetRupees, setTargetRupees] = useState('56000');

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const product = DEMO_CATALOG.find((p) => p.slug === selectedSlug) ?? DEMO_CATALOG[0];
    const variant = product.variants[0];
    await createAlert({
      productId: product.id,
      variantId: variant.variantId,
      alertType,
      targetPrice: alertType === 'target_price' ? Number(targetRupees || 0) : undefined,
      dropPercentage: alertType === 'percentage_drop' ? 10 : undefined,
      channels: ['in_app', 'email'],
      frequency: 'instant',
      active: true,
    });
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Price Drop Alerts
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Automated alerts evaluate incoming observations with deduplication and configurable frequency.
        </p>
      </div>

      <GlassPanel elevated className="p-6">
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Product</span>
            <select
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              {DEMO_CATALOG.map((p) => (
                <option key={p.id} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Trigger Type</span>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as typeof alertType)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="target_price">Target Price (₹)</option>
              <option value="percentage_drop">10% Price Drop</option>
              <option value="historical_low">Historical Lowest Price</option>
              <option value="restock">Restock Notification</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Target (₹)</span>
            <input
              type="number"
              min="1"
              disabled={alertType !== 'target_price'}
              value={targetRupees}
              onChange={(e) => setTargetRupees(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-sm font-mono-num disabled:opacity-50"
            />
          </label>

          <button
            type="submit"
            className="py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Create Alert
          </button>
        </form>
      </GlassPanel>

      {alerts.length === 0 ? (
        <EmptyState
          title="No active price alerts yet"
          description="Create an alert above or from any product page to receive automatic price-drop notifications."
          actionLabel="Explore Products"
          onAction={() => onNavigate('/search')}
        />
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const { product, variant } = findProductAndVariant(alert.productId, alert.variantId);
            const analysis = variant ? analyzeVariantPricing(variant, '90d') : null;
            return (
              <GlassPanel key={alert.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {alert.alertType.replace('_', ' ')} · Channels: {alert.channels.join(', ')}
                  </div>
                  <div className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {product?.name ?? alert.productId} ({variant?.color ?? ''})
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 font-mono-num">
                    {alert.targetPrice ? `Target: ${formatINR(alert.targetPrice * 100)}` : 'Dynamic threshold'} · Current:{' '}
                    {formatINR(analysis?.currentLowestInPaise)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {analysis?.currentLowestInPaise && product && (
                    <button
                      type="button"
                      onClick={() =>
                        void evaluateDemoNotification(
                          product.id,
                          product.name,
                          analysis.currentLowestInPaise!
                        )
                      }
                      className="px-3 py-2 rounded-xl liquid-glass text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      Test Delivery
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleAlertActive(alert.id, !alert.active)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border ${
                      alert.active
                        ? 'bg-emerald-600/15 border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-white/10 text-slate-500'
                    }`}
                  >
                    {alert.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteAlert(alert.id)}
                    aria-label="Delete alert"
                    className="p-2 rounded-xl text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, watchlist, alerts, notifications, preferences } = useApp();

  const estimatedSavings = useMemo(() => {
    return watchlist.reduce((sum, item) => {
      const { variant } = findProductAndVariant(item.productId, item.variantId);
      if (!variant) return sum;
      const current = analyzeVariantPricing(variant, '90d').currentLowestInPaise;
      const currentRupees = current ? Math.round(current / 100) : item.savedPrice;
      return sum + Math.max(0, item.savedPrice - currentRupees);
    }, 0);
  }, [watchlist]);

  const recentDrops = useMemo(() => {
    return DEMO_CATALOG.slice(0, 4).map((p) => ({
      product: p,
      analysis: analyzeVariantPricing(p.variants[0], '30d'),
    }));
  }, []);

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Welcome back, {user?.displayName || preferences.displayName}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {user
              ? `Synced via Google Account (${user.email})`
              : 'Guest Preview Mode — sign in with Google to sync across devices.'}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/alerts')}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
          >
            Manage Alerts
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            className="px-4 py-2 rounded-xl liquid-glass text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            Account Settings
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassPanel className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tracked Products</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {watchlist.length}
          </div>
        </GlassPanel>
        <GlassPanel className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Price Alerts</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {alerts.filter((a) => a.active).length}
          </div>
        </GlassPanel>
        <GlassPanel className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Estimated Potential Savings</div>
          <div className="font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatINR(estimatedSavings * 100)}
          </div>
          <div className="text-[11px] text-slate-400">Estimated (not verified checkout)</div>
        </GlassPanel>
        <GlassPanel className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Unread Notifications</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {notifications.filter((n) => !n.read).length}
          </div>
        </GlassPanel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassPanel className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-emerald-600" /> Recent Price Movements
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/deals')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              View All Deals
            </button>
          </div>
          <div className="space-y-3">
            {recentDrops.map(({ product, analysis }) => (
              <button
                key={product.id}
                type="button"
                onClick={() => onNavigate(`/product/${product.slug}`)}
                className="w-full text-left p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-4 hover:border-emerald-500/40"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {product.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {analysis.bestRetailerName} · Deal Score {analysis.dealScore}/100
                  </div>
                </div>
                <div className="text-right font-mono-num">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {formatINR(analysis.currentLowestInPaise)}
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    {analysis.discountVsMrpPct}% off MRP
                  </div>
                </div>
              </button>
            ))}
          </div>
        </GlassPanel>

        <GlassPanel className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-emerald-600" /> Watchlist Snapshot
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/watchlist')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Open Watchlist
            </button>
          </div>
          {watchlist.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No products saved yet. Bookmark any item to monitor target prices here.
            </p>
          ) : (
            <div className="space-y-2.5">
              {watchlist.slice(0, 5).map((item) => {
                const { product } = findProductAndVariant(item.productId, item.variantId);
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium text-slate-900 dark:text-white">
                      {product?.name ?? item.productId}
                    </span>
                    <span className="font-mono-num text-xs text-emerald-700 dark:text-emerald-400">
                      Target {formatINR(item.targetPrice * 100)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const { notifications, markNotificationRead } = useApp();

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-4xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Notification Centre
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Delivery tracking, deduplication status, and real-time alert history.
        </p>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          title="All caught up"
          description="Triggered price drop alerts and system advisories appear here."
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <GlassPanel
              key={n.id}
              className={`p-5 flex items-start justify-between gap-4 ${
                n.read ? 'opacity-75' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {n.channel.toUpperCase()} · {n.deliveryStatus} · {formatRelativeDate(n.createdAtIso)}
                </div>
                <h2 className="font-semibold text-sm text-slate-900 dark:text-white">{n.title}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.message}
                </p>
              </div>

              {!n.read && (
                <button
                  type="button"
                  onClick={() => void markNotificationRead(n.id)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Check className="w-3.5 h-3.5" /> Mark Read
                </button>
              )}
            </GlassPanel>
          ))}
        </div>
      )}
    </div>
  );
}

export function LoginPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, signIn, signOutUser } = useApp();

  return (
    <div className="px-4 sm:px-6 pt-12 max-w-lg mx-auto">
      <GlassPanel elevated className="p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {user ? 'Your PriceRadar Account' : 'Sign in to PriceRadar'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {user
              ? `Authenticated as ${user.email}`
              : 'Sync watchlists, price drop alerts, and search history securely with Google Sign-In.'}
          </p>
        </div>

        {user ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              Go to Dashboard
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full py-3 rounded-xl liquid-glass text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={async () => {
                await signIn();
                onNavigate('/dashboard');
              }}
              className="w-full py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              Continue with Google
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center leading-relaxed">
              Google Sign-In is configured via Firebase Authentication. To enable additional email/password providers, enable Email/Password sign-in inside your Firebase Console Authentication settings.
            </p>
          </div>
        )}
      </GlassPanel>
    </div>
  );
}

export function SettingsPage() {
  const { user, preferences, savePreferences, watchlist, alerts, pushToast, signOutUser } = useApp();
  const [displayName, setDisplayName] = useState(preferences.displayName);
  const [emailAlerts, setEmailAlerts] = useState(preferences.emailAlerts);
  const [pushAlerts, setPushAlerts] = useState(preferences.pushAlerts);
  const [telegramChatId, setTelegramChatId] = useState(preferences.telegramChatId);
  const [alertFrequency, setAlertFrequency] = useState(preferences.alertFrequency);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    await savePreferences({
      displayName,
      emailAlerts,
      pushAlerts,
      telegramChatId,
      alertFrequency,
    });
  };

  const handleExportAccountData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: user ? { uid: user.uid, email: user.email } : { mode: 'guest_demonstration' },
      preferences,
      watchlist,
      alerts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'priceradar-account-export.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Downloaded personal data export (JSON).', 'success');
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-3xl mx-auto space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Account &amp; Notification Settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage alert channels, frequency caps, Telegram linking, and personal data controls.
        </p>
      </div>

      <GlassPanel elevated className="p-6 sm:p-8">
        <form onSubmit={handleSave} className="space-y-5">
          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Display Name</span>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Notification Digest Frequency
            </span>
            <select
              value={alertFrequency}
              onChange={(e) =>
                setAlertFrequency(e.target.value as typeof alertFrequency)
              }
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
            >
              <option value="instant">Instant (Deduplicated)</option>
              <option value="daily_digest">Daily Digest (09:00 IST)</option>
              <option value="weekly_digest">Weekly Summary</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Telegram Chat ID (Optional Bot Integration)
            </span>
            <input
              type="text"
              maxLength={64}
              placeholder="e.g. 982104512"
              value={telegramChatId}
              onChange={(e) => setTelegramChatId(e.target.value)}
              className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </label>

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between gap-4 text-sm cursor-pointer">
              <span className="text-slate-800 dark:text-slate-200">Email Price Alerts</span>
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="rounded text-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm cursor-pointer">
              <span className="text-slate-800 dark:text-slate-200">Browser Push Notifications</span>
              <input
                type="checkbox"
                checked={pushAlerts}
                onChange={(e) => setPushAlerts(e.target.checked)}
                className="rounded text-emerald-600"
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
          >
            Save Preferences
          </button>
        </form>
      </GlassPanel>

      <GlassPanel className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-sm text-slate-900 dark:text-white">
            Privacy &amp; Data Portability
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export your watchlist, alert rules, and preferences anytime.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportAccountData}
            className="px-4 py-2 rounded-xl liquid-glass text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Export Data
          </button>
          {user && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-4 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold"
            >
              Sign Out
            </button>
          )}
        </div>
      </GlassPanel>
    </div>
  );
}
