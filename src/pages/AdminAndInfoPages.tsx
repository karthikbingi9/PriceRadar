import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Bot,
  CalendarDays,
  Calculator,
  CheckCircle2,
  Clock,
  Database,
  GitMerge,
  Layers,
  RefreshCw,
  RotateCw,
  Server,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR, formatRelativeDate } from '../shared/formatters';
import { GlassPanel } from '../components/LiquidGlassPrimitives';
import type {
  BackgroundJobRecord,
  PendingMatchReview,
  RetailerAdapterStatus,
} from '../shared/types';

interface AdminOverviewResponse {
  systemHealth: {
    status: string;
    uptimeSec: number;
    avgLatencyMs: number;
    totalRequests: number;
    apiErrors: number;
    memoryRssMb: number;
    queueEngine: string;
    cacheStats: { cachedEntries: number };
  };
  catalogAnalytics: {
    totalIndexedProducts: number;
    totalVariants: number;
    amazonProducts: number;
    flipkartProducts: number;
    matchedProducts: number;
    unmatchedProducts: number;
    pendingReviewCount: number;
    totalCategories: number;
    populatedCategories: number;
    totalBrands: number;
    freshness: {
      current: number;
      stale: number;
      unavailable: number;
    };
    storageSizeKb: number;
    invertedIndexTokens: number;
    recentlyUpdated: {
      id: string;
      slug: string;
      name: string;
      category: string;
      updatedAt: string;
      bestPriceInPaise: number | null;
      freshnessStatus: 'current' | 'stale' | 'unavailable';
    }[];
  };
  dataQuality: {
    totalProducts: number;
    totalVariants: number;
    duplicateIssues: number;
    missingObservationDaysDetected: number;
  };
  pendingReviews: PendingMatchReview[];
  scheduleConfig: {
    intervalMs: number;
    intervalMinutes: number;
    lastCompletedSyncAt: string;
    resumeCursorIndex: number;
    discoveredCategoryFeedsCount: number;
  };
  estimatedMonthlyCost: {
    computeAndStorageInr: number;
    firebaseSparkTierInr: number;
    affiliateApisInr: number;
    optionalProductionEc2Inr: number;
    summary: string;
  };
  retailers: RetailerAdapterStatus[];
  jobs: BackgroundJobRecord[];
  affiliateAnalytics: {
    totalRecordedClicks: number;
    byRetailer: Record<string, number>;
  };
}

const SAMPLE_FEED_PAYLOAD = JSON.stringify(
  {
    items: [
      {
        title: 'Logitech MX Master 3S Wireless Performance Mouse (Graphite)',
        brand: 'Logitech',
        retailerId: 'amazon_in',
        identifier: 'B0B11LJ69K',
        modelNumber: '910-006561',
        ean: '5099206103726',
        category: 'Computers & Laptops',
        sellingPriceInRupees: 8495,
        mrpInRupees: 10995,
        deliveryChargeInRupees: 0,
        productUrl: 'https://www.amazon.in/dp/B0B11LJ69K',
      },
    ],
  },
  null,
  2
);

export function AdminDashboardPage() {
  const { isAdminUser, pushToast } = useApp();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [intervalMinutesInput, setIntervalMinutesInput] = useState('10');
  const [feedJsonInput, setFeedJsonInput] = useState(SAMPLE_FEED_PAYLOAD);
  const [importingFeed, setImportingFeed] = useState(false);
  const [flags, setFlags] = useState({
    radarAi: true,
    priceForecasting: true,
    saleCalendar: true,
    communityDeals: false,
  });

  const loadOverview = async () => {
    try {
      const res = await fetch('/api/admin/overview');
      const data = (await res.json()) as AdminOverviewResponse;
      setOverview(data);
      if (data.scheduleConfig?.intervalMinutes) {
        setIntervalMinutesInput(String(data.scheduleConfig.intervalMinutes));
      }
    } catch {
      pushToast('Failed to load operational metrics.', 'error');
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        pushToast(err.error ?? 'Failed to trigger sync cycle.', 'error');
        return;
      }
      await loadOverview();
      pushToast('Catalog sync cycle completed.', 'success');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    await fetch(`/api/admin/retry-job/${encodeURIComponent(jobId)}`, { method: 'POST' });
    await loadOverview();
    pushToast('Retried dead-letter job.', 'success');
  };

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intervalMinutes: Number(intervalMinutesInput || 10) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      pushToast(data.error ?? 'Schedule update failed.', 'error');
      return;
    }
    await loadOverview();
    pushToast(`Sync schedule updated to every ${data.intervalMinutes} min.`, 'success');
  };

  const handleReviewDecision = async (reviewId: string, decision: 'approved' | 'rejected') => {
    const res = await fetch(`/api/admin/match-review/${encodeURIComponent(reviewId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    if (res.ok) {
      await loadOverview();
      pushToast(`Match review marked as ${decision}.`, 'success');
    }
  };

  const handleImportFeed = async (e: FormEvent) => {
    e.preventDefault();
    setImportingFeed(true);
    try {
      const parsed = JSON.parse(feedJsonInput);
      const res = await fetch('/api/admin/import-feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error ?? 'Feed import rejected.', 'error');
        return;
      }
      await loadOverview();
      pushToast(`Imported ${data.importedCount} authorized feed record(s).`, 'success');
    } catch {
      pushToast('Invalid JSON feed payload.', 'error');
    } finally {
      setImportingFeed(false);
    }
  };

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Admin &amp; Operations Console
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isAdminUser
              ? 'Authorized administrator view — live marketplace index, cross-platform match queue, and scheduler.'
              : 'Read-only preview. Sign in as administrator (karthikbingi9@gmail.com) for privileged production controls.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleManualRefresh()}
          disabled={refreshing}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          Trigger Price Sync
        </button>
      </div>

      {overview && (
        <>
          {/* Marketplace Coverage & Health KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600" /> Indexed Catalog
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                {overview.catalogAnalytics.totalIndexedProducts} Products
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {overview.catalogAnalytics.totalVariants} variants · {overview.catalogAnalytics.totalCategories} categories · {overview.catalogAnalytics.totalBrands} brands
              </div>
            </GlassPanel>

            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <GitMerge className="w-3.5 h-3.5 text-emerald-600" /> Retailer Match Coverage
              </div>
              <div className="font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {overview.catalogAnalytics.matchedProducts} Matched
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                AMZ {overview.catalogAnalytics.amazonProducts} · FK {overview.catalogAnalytics.flipkartProducts} · Single {overview.catalogAnalytics.unmatchedProducts}
              </div>
            </GlassPanel>

            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-600" /> Data Freshness
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                {overview.catalogAnalytics.freshness.current} Fresh
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                Stale (&gt;24h): {overview.catalogAnalytics.freshness.stale} · Unavailable: {overview.catalogAnalytics.freshness.unavailable}
              </div>
            </GlassPanel>

            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600" /> Index &amp; System Health
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white capitalize">
                {overview.systemHealth.status} ({overview.systemHealth.avgLatencyMs}ms)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {overview.catalogAnalytics.storageSizeKb} KB index · {overview.catalogAnalytics.invertedIndexTokens} tokens · {overview.affiliateAnalytics.totalRecordedClicks} clicks
              </div>
            </GlassPanel>
          </div>

          {/* Retailer Adapters & Quota Monitoring */}
          <GlassPanel elevated className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-emerald-600" /> Retailer Data Adapters &amp; Quota Usage
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Queue: {overview.systemHealth.queueEngine}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Retailer</th>
                    <th className="py-2.5 pr-4">Phase</th>
                    <th className="py-2.5 pr-4">Mode</th>
                    <th className="py-2.5 pr-4">Daily Quota</th>
                    <th className="py-2.5 pr-4">Rate Limit</th>
                    <th className="py-2.5">Integration Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {overview.retailers.map((r) => (
                    <tr key={r.retailerId}>
                      <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                        {r.retailerName}
                      </td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                        {r.integrationPhase === 'active_adapter' ? 'Active Adapter' : 'Planned Slot'}
                      </td>
                      <td className="py-3 pr-4 font-mono-num">
                        {r.credentialsConfigured ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Authorized Live
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">Demonstration</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {r.requestsUsedToday ?? 0} / {r.dailyQuotaLimit ?? '—'}
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300">
                        {r.rateLimitPerMin}/min
                      </td>
                      <td className="py-3 text-slate-500 dark:text-slate-400">{r.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl bg-white/50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Estimated Infrastructure Cost:
              </span>
              <span>{overview.estimatedMonthlyCost.summary}</span>
            </div>
          </GlassPanel>

          {/* Pending Cross-Platform Match Review Queue + Recently Updated */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <GlassPanel className="lg:col-span-6 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Cross-Platform Match Review Queue ({overview.catalogAnalytics.pendingReviewCount} Pending)
                </h2>
              </div>
              {overview.pendingReviews.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No borderline matches (60–84% confidence) currently await review. Exact GTIN/model matches auto-merge at &gt;=85%.
                </p>
              ) : (
                <div className="space-y-3">
                  {overview.pendingReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold font-mono-num text-amber-700 dark:text-amber-400">
                          Confidence {rev.confidence}% · {rev.status.toUpperCase()}
                        </span>
                        <span className="text-slate-400">{formatRelativeDate(rev.createdAt)}</span>
                      </div>
                      <div className="text-slate-800 dark:text-slate-200">
                        <div>Amazon: {rev.amazonTitle} ({formatINR(rev.amazonPriceInPaise)})</div>
                        <div>Flipkart: {rev.flipkartTitle} ({formatINR(rev.flipkartPriceInPaise)})</div>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Signals: {rev.reasons.join(' · ')}
                      </div>
                      {rev.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleReviewDecision(rev.id, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                          >
                            Approve Merge
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewDecision(rev.id, 'rejected')}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 font-semibold"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>

            <GlassPanel className="lg:col-span-6 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Recently Updated Products
              </h2>
              <div className="space-y-2.5">
                {overview.catalogAnalytics.recentlyUpdated.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl p-3 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.category} · {formatRelativeDate(item.updatedAt)} ·{' '}
                        <span
                          className={
                            item.freshnessStatus === 'current'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : item.freshnessStatus === 'stale'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {item.freshnessStatus}
                        </span>
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-slate-900 dark:text-white shrink-0">
                      {item.bestPriceInPaise !== null ? formatINR(item.bestPriceInPaise) : 'Unavailable'}
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>
          </div>

          {/* Sync Schedule & Authorized Feed Import */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <GlassPanel className="lg:col-span-5 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Background Sync Schedule &amp; Checkpoint
              </h2>
              <form onSubmit={handleSaveSchedule} className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Refresh Interval (Minutes, 5–1440)
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      value={intervalMinutesInput}
                      onChange={(e) => setIntervalMinutesInput(e.target.value)}
                      className="flex-1 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm font-mono-num"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white font-semibold"
                    >
                      Save
                    </button>
                  </div>
                </label>
                <div className="text-slate-500 dark:text-slate-400 space-y-1 font-mono-num">
                  <div>Last Completed Sync: {formatRelativeDate(overview.scheduleConfig.lastCompletedSyncAt)}</div>
                  <div>Resume Cursor Index: {overview.scheduleConfig.resumeCursorIndex}</div>
                  <div>Discovered Category Feeds: {overview.scheduleConfig.discoveredCategoryFeedsCount}</div>
                </div>
              </form>
            </GlassPanel>

            <GlassPanel className="lg:col-span-7 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-emerald-600" /> Authorized Catalog Feed Ingestion (JSON)
                </h2>
              </div>
              <form onSubmit={handleImportFeed} className="space-y-3">
                <textarea
                  rows={6}
                  value={feedJsonInput}
                  onChange={(e) => setFeedJsonInput(e.target.value)}
                  aria-label="Authorized JSON feed payload"
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-3 font-mono-num text-xs text-slate-800 dark:text-slate-200"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Validates Amazon/Flipkart domain ownership, normalizes categories, and runs cross-platform matching.
                  </span>
                  <button
                    type="submit"
                    disabled={importingFeed}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 disabled:opacity-60"
                  >
                    {importingFeed ? 'Importing…' : 'Ingest Authorized Feed'}
                  </button>
                </div>
              </form>
            </GlassPanel>
          </div>

          {/* Background Jobs & Feature Flags */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <GlassPanel className="lg:col-span-8 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Background Queue &amp; Dead-Letter Recovery
              </h2>
              <div className="space-y-2.5">
                {overview.jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {job.queue} · {job.productId} ({job.status})
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">{job.message}</div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {formatRelativeDate(job.timestamp)} · {job.durationMs}ms · Attempts: {job.attempts}
                      </div>
                    </div>
                    {job.status === 'dead_letter' && (
                      <button
                        type="button"
                        onClick={() => void handleRetryJob(job.id)}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                      >
                        <RotateCw className="w-3.5 h-3.5" /> Retry DLQ
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </GlassPanel>

            <GlassPanel className="lg:col-span-4 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-emerald-600" /> Feature Flags
              </h2>
              <div className="space-y-3 text-sm">
                {(
                  [
                    ['radarAi', 'Radar AI Assistant'],
                    ['priceForecasting', 'Statistical Price Forecasting'],
                    ['saleCalendar', 'Indian Sale Calendar'],
                    ['communityDeals', 'Community Deals (Beta)'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-slate-700 dark:text-slate-200">{label}</span>
                    <input
                      type="checkbox"
                      checked={flags[key]}
                      onChange={(e) => setFlags((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="rounded text-emerald-600"
                    />
                  </label>
                ))}
              </div>
            </GlassPanel>
          </div>
        </>
      )}
    </div>
  );
}

export function SaleCalendarAndAssistantPage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const [budget, setBudget] = useState('65000');
  const [assistantOutput, setAssistantOutput] = useState<{
    summary: string;
    items: { slug: string; name: string; currentPriceInPaise: number; dealScore: number; rationale: string }[];
  } | null>(null);
  const [listedRupees, setListedRupees] = useState('59999');
  const [bankDiscount, setBankDiscount] = useState('3000');
  const [cashback, setCashback] = useState('1500');
  const [platformFee, setPlatformFee] = useState('99');

  const effectiveImmediate =
    Math.max(0, Number(listedRupees || 0) - Number(bankDiscount || 0) + Number(platformFee || 0));
  const netAfterCashback = Math.max(0, effectiveImmediate - Number(cashback || 0));

  const askAssistant = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/recommendations?budget=${encodeURIComponent(budget)}`);
    const data = await res.json();
    setAssistantOutput(data);
  };

  const saleEvents = [
    {
      name: 'Amazon Great Indian Festival & Flipkart Big Billion Days',
      window: 'Historical Window: Late September – October (Unconfirmed for next cycle)',
      categories: 'Smartphones, Laptops, 4K TVs, Appliances',
      status: 'Historical Cycle',
    },
    {
      name: 'Republic Day Sales (Amazon & Flipkart)',
      window: 'Historical Window: Mid-January (14–20 Jan)',
      categories: 'Smartphones, Audio, Winter Appliances',
      status: 'Historical Cycle',
    },
    {
      name: 'Amazon Prime Day India',
      window: 'Historical Window: Mid-July (48-hour member event)',
      categories: 'Electronics, Echo/Kindle, Laptops',
      status: 'Historical Cycle',
    },
  ];

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-10">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Intelligence Tools: Radar AI, Effective Price &amp; Sale Calendar
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Evidence-backed shopping tools grounded strictly in verified catalog pricing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Radar AI Budget Assistant */}
        <GlassPanel elevated className="p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-600" /> Radar AI Budget Finder
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Uses statistical Deal Score ranking (and optional local Ollama when configured). Never fabricates prices.
          </p>
          <form onSubmit={askAssistant} className="flex gap-2">
            <input
              type="number"
              min="500"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              aria-label="Maximum budget in INR"
              className="flex-1 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm font-mono-num"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              Find Best Value
            </button>
          </form>

          {assistantOutput && (
            <div className="space-y-3 pt-2">
              <p className="text-xs text-slate-700 dark:text-slate-300">{assistantOutput.summary}</p>
              {assistantOutput.items.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => onNavigate(`/product/${item.slug}`)}
                  className="w-full text-left p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {item.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.rationale}</div>
                  </div>
                  <div className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    {formatINR(item.currentPriceInPaise)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </GlassPanel>

        {/* Effective Price Calculator */}
        <GlassPanel elevated className="p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-emerald-600" /> Effective Price Calculator
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Separates immediate bank instant discounts from delayed statement cashback and platform fees.
          </p>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold">Listed Price (₹)</span>
              <input
                type="number"
                value={listedRupees}
                onChange={(e) => setListedRupees(e.target.value)}
                className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 font-mono-num"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Bank Instant Discount (₹)</span>
              <input
                type="number"
                value={bankDiscount}
                onChange={(e) => setBankDiscount(e.target.value)}
                className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 font-mono-num"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Delayed Cashback (₹)</span>
              <input
                type="number"
                value={cashback}
                onChange={(e) => setCashback(e.target.value)}
                className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 font-mono-num"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Platform / Packaging Fee (₹)</span>
              <input
                type="number"
                value={platformFee}
                onChange={(e) => setPlatformFee(e.target.value)}
                className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 font-mono-num"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
              <div className="text-[11px] text-slate-500">Immediate Checkout Price</div>
              <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                {formatINR(effectiveImmediate * 100)}
              </div>
            </div>
            <div className="rounded-2xl p-3.5 bg-emerald-500/10 border border-emerald-600/30">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Net Effective After Cashback
              </div>
              <div className="font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {formatINR(netAfterCashback * 100)}
              </div>
            </div>
          </div>
        </GlassPanel>
      </div>

      {/* Sale Calendar */}
      <GlassPanel className="p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-emerald-600" /> Indian E-Commerce Sale Calendar
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {saleEvents.map((ev) => (
            <div
              key={ev.name}
              className="rounded-2xl p-4 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 space-y-1.5"
            >
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                {ev.status}
              </div>
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">{ev.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">{ev.window}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{ev.categories}</p>
            </div>
          ))}
        </div>
      </GlassPanel>
    </div>
  );
}

export function StaticInfoPage({
  page,
  onNavigate,
}: {
  page: 'about' | 'contact' | 'privacy' | 'terms' | 'affiliate-disclosure' | '404';
  onNavigate: (path: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, subject, message }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? 'Failed to submit inquiry.');
      return;
    }
    setSubmittedTicket(data.ticketId);
  };

  if (page === '404') {
    return (
      <div className="px-4 sm:px-6 pt-16 max-w-lg mx-auto text-center">
        <GlassPanel elevated className="p-10 space-y-4">
          <div className="font-mono-num text-4xl font-extrabold text-emerald-600">404</div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            The requested route does not exist on PriceRadar.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
          >
            Return Home
          </button>
        </GlassPanel>
      </div>
    );
  }

  if (page === 'contact') {
    return (
      <div className="px-4 sm:px-6 pt-8 max-w-2xl mx-auto space-y-6">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Contact PriceRadar
        </h1>
        <GlassPanel elevated className="p-6 sm:p-8">
          {submittedTicket ? (
            <div className="space-y-3 text-center py-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h2 className="font-display text-xl font-bold">Ticket {submittedTicket} Received</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Thank you for reaching out. Our team has logged your inquiry.
              </p>
            </div>
          ) : (
            <form onSubmit={handleContactSubmit} className="space-y-4">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Full Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Email Address</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Subject</span>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold">Message</span>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-sm"
                />
              </label>
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
              >
                Send Message
              </button>
            </form>
          )}
        </GlassPanel>
      </div>
    );
  }

  const copyMap = {
    about: {
      title: 'About PriceRadar',
      paragraphs: [
        'PriceRadar is an Indian e-commerce price intelligence platform built to give shoppers transparent historical pricing, genuine discount verification, and multi-channel price drop alerts.',
        'We operate strictly on authorized APIs and affiliate feeds (Amazon PA-API 5.0 / Creators API and Flipkart Affiliate API). When credentials are unconfigured, PriceRadar transparently enters Demonstration Mode and never fabricates live store scrapes or artificial history.',
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      paragraphs: [
        'PriceRadar collects only the minimum account details necessary to persist your watchlists, alert rules, and notification delivery preferences via Firebase Authentication and Firestore.',
        'We never store payment card numbers, banking credentials, or unrelated browsing histories. You can export your personal data or delete saved watchlists and alerts at any time from Account Settings.',
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      paragraphs: [
        'PriceRadar provides historical price analytics and Deal Scores as decision-support tools. Final checkout prices, bank discounts, stock availability, and delivery terms are governed exclusively by the respective retailer at checkout.',
        'Automated abuse, scraping, or attempting to bypass rate limits on PriceRadar APIs is strictly prohibited.',
      ],
    },
    'affiliate-disclosure': {
      title: 'Affiliate Disclosure',
      paragraphs: [
        'PriceRadar participates in authorized retailer affiliate programs including the Amazon Associates India Program and Flipkart Affiliate Program when approved and configured.',
        'Outbound links to retailers may earn a referral commission at zero additional cost to you. Affiliate relationships never influence Deal Scores, historical metrics, or lowest-price highlights.',
      ],
    },
  };

  const docData = copyMap[page];

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-3xl mx-auto space-y-6">
      <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
        {docData.title}
      </h1>
      <GlassPanel elevated className="p-6 sm:p-8 space-y-4">
        {docData.paragraphs.map((p) => (
          <p key={p} className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {p}
          </p>
        ))}
        <div className="pt-2">
          <button
            type="button"
            onClick={() => onNavigate('/intelligence')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            Explore Radar AI, Effective Price Calculator &amp; Sale Calendar →
          </button>
        </div>
      </GlassPanel>
    </div>
  );
}
