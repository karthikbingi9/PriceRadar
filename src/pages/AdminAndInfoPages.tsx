import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Bot,
  CalendarDays,
  Calculator,
  CheckCircle2,
  RefreshCw,
  RotateCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_CATALOG } from '../shared/catalogData';
import { formatINR, formatRelativeDate } from '../shared/formatters';
import { analyzeVariantPricing } from '../shared/priceAnalysis';
import { GlassPanel } from '../components/LiquidGlassPrimitives';
import type { BackgroundJobRecord, RetailerAdapterStatus } from '../shared/types';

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
  dataQuality: {
    totalProducts: number;
    totalVariants: number;
    duplicateIssues: number;
    missingObservationDaysDetected: number;
  };
  retailers: RetailerAdapterStatus[];
  jobs: BackgroundJobRecord[];
  affiliateAnalytics: {
    totalRecordedClicks: number;
    byRetailer: Record<string, number>;
  };
}

export function AdminDashboardPage() {
  const { isAdminUser, pushToast } = useApp();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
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
      await fetch('/api/admin/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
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

  return (
    <div className="px-4 sm:px-6 pt-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Admin &amp; Operations Console
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isAdminUser
              ? 'Authorized administrator view — live worker health, retailer adapters, and data quality.'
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
          {/* System Health KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-600" /> System Status
              </div>
              <div className="font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400 capitalize">
                {overview.systemHealth.status} ({overview.systemHealth.uptimeSec}s)
              </div>
            </GlassPanel>
            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">API Avg Latency</div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                {overview.systemHealth.avgLatencyMs} ms
              </div>
            </GlassPanel>
            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate SKU Issues</div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                {overview.dataQuality.duplicateIssues}
              </div>
            </GlassPanel>
            <GlassPanel className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Recorded Affiliate Clicks</div>
              <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                {overview.affiliateAnalytics.totalRecordedClicks}
              </div>
            </GlassPanel>
          </div>

          {/* Retailer Adapters */}
          <GlassPanel elevated className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-emerald-600" /> Retailer Data Adapters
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
                      <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300">
                        {r.rateLimitPerMin}/min
                      </td>
                      <td className="py-3 text-slate-500 dark:text-slate-400">{r.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassPanel>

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
