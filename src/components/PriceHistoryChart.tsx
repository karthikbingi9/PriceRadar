import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactINR, formatINR } from '../shared/formatters';
import { analyzeVariantPricing, filterHistoryByRange } from '../shared/priceAnalysis';
import type { ProductVariant, TimeRangeKey } from '../shared/types';

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: '180d', label: '180D' },
  { key: '1y', label: '1Y' },
  { key: 'all', label: 'All Time' },
];

export function PriceHistoryChart({
  variant,
  compact = false,
}: {
  variant: ProductVariant;
  compact?: boolean;
}) {
  const [range, setRange] = useState<TimeRangeKey>('90d');
  const [showAmazon, setShowAmazon] = useState(true);
  const [showFlipkart, setShowFlipkart] = useState(true);

  const analysis = useMemo(() => analyzeVariantPricing(variant, range), [variant, range]);

  const chartData = useMemo(() => {
    const sliced = filterHistoryByRange(variant.priceHistory, range);
    return sliced.map((pt) => ({
      date: pt.date,
      label: new Date(`${pt.date}T00:00:00Z`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      }),
      amazon: pt.amazonPriceInPaise,
      flipkart: pt.flipkartPriceInPaise,
      note: pt.observationNote,
    }));
  }, [variant.priceHistory, range]);

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAmazon((v) => !v)}
            aria-pressed={showAmazon}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
              showAmazon
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-400/40'
                : 'bg-transparent text-slate-500 border-slate-200 dark:border-white/10'
            }`}
          >
            Amazon India
          </button>
          <button
            type="button"
            onClick={() => setShowFlipkart((v) => !v)}
            aria-pressed={showFlipkart}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
              showFlipkart
                ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-400/40'
                : 'bg-transparent text-slate-500 border-slate-200 dark:border-white/10'
            }`}
          >
            Flipkart
          </button>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-slate-200/60 dark:bg-white/5 border border-slate-200/80 dark:border-white/10"
          role="group"
          aria-label="Time range selector"
        >
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                range === r.key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Key Historical Stats */}
      {!compact && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">Current Best</div>
            <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {formatINR(analysis.currentLowestInPaise)}
            </div>
          </div>
          <div className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">Recorded Low</div>
            <div className="font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
              {formatINR(analysis.lowestPriceInPaise)}
            </div>
          </div>
          <div className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">Observed Average</div>
            <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {formatINR(analysis.averagePriceInPaise)}
            </div>
          </div>
          <div className="rounded-2xl p-3.5 bg-white/60 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">Recorded High</div>
            <div className="font-mono-num text-lg font-bold text-red-600 dark:text-red-400 mt-0.5">
              {formatINR(analysis.highestPriceInPaise)}
            </div>
          </div>
        </div>
      )}

      {/* Recharts Canvas */}
      <div className={compact ? 'h-56 w-full' : 'h-72 sm:h-80 w-full'}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="prGradFlipkart" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="prGradAmazon" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v) => formatCompactINR(Number(v))}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
              width={64}
              domain={['auto', 'auto']}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof chartData)[number];
                return (
                  <div className="liquid-glass-elevated rounded-2xl p-3 text-xs space-y-1.5 min-w-[190px]">
                    <div className="font-semibold text-slate-900 dark:text-white">{row.date}</div>
                    {row.note ? (
                      <div className="text-amber-600 dark:text-amber-400">{row.note}</div>
                    ) : (
                      <>
                        {showAmazon && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600 dark:text-slate-300">Amazon India</span>
                            <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                              {formatINR(row.amazon)}
                            </span>
                          </div>
                        )}
                        {showFlipkart && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600 dark:text-slate-300">Flipkart</span>
                            <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatINR(row.flipkart)}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              }}
            />
            {showAmazon && (
              <Area
                type="monotone"
                dataKey="amazon"
                name="Amazon India"
                stroke="#2563eb"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#prGradAmazon)"
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            {showFlipkart && (
              <Area
                type="monotone"
                dataKey="flipkart"
                name="Flipkart"
                stroke="#059669"
                strokeWidth={2.2}
                fillOpacity={1}
                fill="url(#prGradFlipkart)"
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {analysis.missingObservationsCount > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Transparency note: {analysis.missingObservationsCount} day(s) in this period had missing provider observations and are intentionally displayed as line breaks rather than interpolated estimates.
        </p>
      )}
    </div>
  );
}
