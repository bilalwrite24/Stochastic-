import { useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import {
  generateStockForecast,
  type ForecastModelId,
} from '../../math/forecastingEngine';
import { formatCurrencyPrice, type MarketDataset } from '../../data/marketCatalog';

interface ForecastingStudioViewProps {
  market: MarketDataset;
  modelId: ForecastModelId;
  horizonDays: number;
  onChangeModel: (id: ForecastModelId) => void;
  onChangeHorizon: (days: number) => void;
}

const HORIZONS = [
  { days: 7, label: '7D' },
  { days: 14, label: '14D' },
  { days: 30, label: '30D' },
  { days: 60, label: '60D' },
  { days: 90, label: '90D' },
  { days: 180, label: '180D' },
  { days: 252, label: '1Y (252D)' },
];

const MODELS: Array<{ id: ForecastModelId; label: string }> = [
  { id: 'gbm_mc', label: 'GBM Monte Carlo' },
  { id: 'hist_vol', label: 'Historical Volatility GBM' },
  { id: 'rolling_ewma', label: 'Rolling EWMA (λ=0.94)' },
  { id: 'holt_damped', label: 'Holt Damped Smoothing' },
  { id: 'ar_ridge', label: 'AR(5)-Ridge Regression' },
];

export function ForecastingStudioView({
  market,
  modelId,
  horizonDays,
  onChangeModel,
  onChangeHorizon,
}: ForecastingStudioViewProps) {
  const [targetPrice, setTargetPrice] = useState<number>(() =>
    Number((market.currentPrice * 1.1).toFixed(2))
  );

  const forecast = useMemo(
    () =>
      generateStockForecast(market.prices, {
        modelId,
        horizonDays,
        numPaths: 1200,
        targetPrice,
        seed: 2026,
      }),
    [market.prices, modelId, horizonDays, targetPrice]
  );

  const allModelComparison = useMemo(
    () =>
      MODELS.map((m) =>
        generateStockForecast(market.prices, {
          modelId: m.id,
          horizonDays,
          numPaths: 800,
          targetPrice,
          seed: 2026,
        })
      ),
    [market.prices, horizonDays, targetPrice]
  );

  const chart = useMemo(() => {
    const recent = market.prices.slice(-45);
    const ser = forecast.series;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of recent) {
      if (p.close < minY) minY = p.close;
      if (p.close > maxY) maxY = p.close;
    }
    for (const s of ser) {
      if (s.p5 < minY) minY = s.p5;
      if (s.p95 > maxY) maxY = s.p95;
    }
    const span = Math.max(1e-4, maxY - minY);
    minY = Math.max(0, minY - span * 0.08);
    maxY += span * 0.08;

    const width = 760;
    const height = 290;
    const padL = 62;
    const padR = 20;
    const padT = 18;
    const plotH = 236;
    const totalX = Math.max(1, recent.length - 1 + ser.length - 1);

    const xOf = (idx: number) => padL + (idx / totalX) * (width - padL - padR);
    const yOf = (val: number) => padT + plotH * (1 - (val - minY) / Math.max(1e-6, maxY - minY));

    const histStart = 0;
    const splitIdx = Math.max(0, recent.length - 1);

    const histPath = recent
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(histStart + i).toFixed(1)} ${yOf(p.close).toFixed(1)}`)
      .join(' ');

    const polyArea = (upper: (d: number) => number, lower: (d: number) => number) => {
      const top = ser.map((_, i) => `${xOf(splitIdx + i).toFixed(1)},${yOf(upper(i)).toFixed(1)}`).join(' ');
      const bot = [...ser]
        .reverse()
        .map((_, rIdx) => {
          const i = ser.length - 1 - rIdx;
          return `${xOf(splitIdx + i).toFixed(1)},${yOf(lower(i)).toFixed(1)}`;
        })
        .join(' ');
      return `${top} ${bot}`;
    };

    const linePath = (acc: (d: number) => number) =>
      ser
        .map((_, i) => `${i === 0 ? 'M' : 'L'} ${xOf(splitIdx + i).toFixed(1)} ${yOf(acc(i)).toFixed(1)}`)
        .join(' ');

    return {
      width,
      height,
      padL,
      padR,
      padT,
      plotH,
      minY,
      maxY,
      splitX: xOf(splitIdx),
      histPath,
      cone90: polyArea((i) => ser[i].p95, (i) => ser[i].p5),
      cone80: polyArea((i) => ser[i].p90, (i) => ser[i].p10),
      cone50: polyArea((i) => ser[i].p75, (i) => ser[i].p25),
      p50Path: linePath((i) => ser[i].p50),
      expectedPath: linePath((i) => ser[i].expected),
      p90Path: linePath((i) => ser[i].p90),
      p10Path: linePath((i) => ser[i].p10),
      xOf,
      yOf,
      recent,
      ser,
    };
  }, [market.prices, forecast]);

  if (market.prices.length < 5) {
    return (
      <InteractiveCard className="p-6 text-center text-xs text-slate-300">
        {market.symbol} has insufficient historical observations ({market.prices.length} bars) to calibrate probabilistic forecast models.
      </InteractiveCard>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Controls */}
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              AI Probabilistic Forecasting Studio — {market.symbol}
            </h2>
            <p className="text-xs text-slate-400">
              {forecast.methodology} · Spot S₀ = {formatCurrencyPrice(forecast.s0, market.currency)}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="fc-target" className="text-slate-400">
              Target Price ({market.currency}):
            </label>
            <input
              id="fc-target"
              type="number"
              min={1}
              step={1}
              value={targetPrice}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) setTargetPrice(v);
              }}
              className="w-24 rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-right font-mono text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7">
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">
              Forecasting Model
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeModel(m.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    modelId === m.id
                      ? 'border-blue-500/60 bg-blue-600/25 text-white'
                      : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">
              Horizon (Trading Days)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {HORIZONS.map((h) => (
                <button
                  key={h.days}
                  type="button"
                  onClick={() => onChangeHorizon(h.days)}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                    horizonDays === h.days
                      ? 'border-violet-500/60 bg-violet-600/25 text-white'
                      : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
                  }`}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </InteractiveCard>

      {/* Scenario KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Median Forecast (P50)</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {formatCurrencyPrice(forecast.medianPrice, market.currency)}
          </div>
          <div className="text-[11px] text-slate-400">
            Expected: {formatCurrencyPrice(forecast.expectedPrice, market.currency)}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Optimistic (P90)</div>
          <div className="mt-1 text-lg font-semibold text-emerald-400">
            {formatCurrencyPrice(forecast.optimisticPrice, market.currency)}
          </div>
          <div className="text-[11px] text-slate-400">
            P95 tail: {formatCurrencyPrice(forecast.p95, market.currency)}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Pessimistic (P10)</div>
          <div className="mt-1 text-lg font-semibold text-red-400">
            {formatCurrencyPrice(forecast.pessimisticPrice, market.currency)}
          </div>
          <div className="text-[11px] text-slate-400">
            P5 tail: {formatCurrencyPrice(forecast.p5, market.currency)}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">P(Return &gt; 0)</div>
          <div className="mt-1 text-lg font-semibold text-blue-300">
            {(forecast.probPositiveReturn * 100).toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400">
            Downside: {(forecast.probNegativeReturn * 100).toFixed(1)}%
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">
            P(Reach {formatCurrencyPrice(targetPrice, market.currency)})
          </div>
          <div className="mt-1 text-lg font-semibold text-violet-300">
            {(forecast.probReachTarget * 100).toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400">
            80% width: {forecast.intervalWidthPct.toFixed(1)}%
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Model μ / σ (Ann.)</div>
          <div className="mt-1 text-base font-semibold text-slate-100">
            {(forecast.annualizedDriftUsed * 100).toFixed(1)}% / {(forecast.annualizedVolatilityUsed * 100).toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400">{horizonDays} trading days</div>
        </InteractiveCard>
      </div>

      {/* Forecast Probability Cone Chart */}
      <InteractiveCard className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Scenario Trajectory &amp; Uncertainty Cones (P5–P95, P10–P90, P25–P75)
          </h3>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-white" /> P50 Median
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-violet-400" /> Mean E[S_t]
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-emerald-400" /> P90
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-red-400" /> P10
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const val = chart.minY + t * (chart.maxY - chart.minY);
            const y = chart.yOf(val);
            return (
              <g key={t}>
                <line
                  x1={chart.padL}
                  x2={chart.width - chart.padR}
                  y1={y}
                  y2={y}
                  stroke="rgba(148,163,184,0.08)"
                />
                <text
                  x={chart.padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {val.toFixed(val >= 500 ? 0 : 2)}
                </text>
              </g>
            );
          })}

          <polygon points={chart.cone90} fill="rgba(59,130,246,0.09)" />
          <polygon points={chart.cone80} fill="rgba(139,92,246,0.12)" />
          <polygon points={chart.cone50} fill="rgba(59,130,246,0.16)" />

          <line
            x1={chart.splitX}
            x2={chart.splitX}
            y1={chart.padT}
            y2={chart.padT + chart.plotH}
            stroke="rgba(96,165,250,0.45)"
            strokeDasharray="4 4"
          />

          <path d={chart.histPath} fill="none" stroke="#60A5FA" strokeWidth={2} />
          <path d={chart.p90Path} fill="none" stroke="rgba(52,211,153,0.75)" strokeWidth={1.3} strokeDasharray="3 3" />
          <path d={chart.p10Path} fill="none" stroke="rgba(248,113,113,0.75)" strokeWidth={1.3} strokeDasharray="3 3" />
          <path d={chart.expectedPath} fill="none" stroke="#A78BFA" strokeWidth={1.6} strokeDasharray="5 4" />
          <path d={chart.p50Path} fill="none" stroke="#F8FAFC" strokeWidth={2.25} />

          <text x={chart.splitX} y={chart.height - 8} textAnchor="middle" className="fill-blue-300 font-mono text-[10px]">
            t = 0
          </text>
          <text
            x={chart.width - chart.padR}
            y={chart.height - 8}
            textAnchor="end"
            className="fill-slate-400 font-mono text-[10px]"
          >
            +{horizonDays}d
          </text>
        </svg>
      </InteractiveCard>

      {/* Cross-Model Comparison Table */}
      <InteractiveCard className="p-5">
        <h3 className="mb-3 font-display text-base font-semibold text-white">
          Cross-Model Scenario Comparison ({horizonDays}-Day Horizon)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-2 font-medium">Model</th>
                <th className="py-2 text-right font-medium">P10 Pessimistic</th>
                <th className="py-2 text-right font-medium">P50 Median</th>
                <th className="py-2 text-right font-medium">Expected E[S_T]</th>
                <th className="py-2 text-right font-medium">P90 Optimistic</th>
                <th className="py-2 text-right font-medium">P(&gt;0)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
              {allModelComparison.map((row) => (
                <tr
                  key={row.modelId}
                  onClick={() => onChangeModel(row.modelId)}
                  className={`h-10 cursor-pointer transition-colors ${
                    row.modelId === modelId ? 'bg-blue-500/10' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <td className="font-sans font-medium text-white">{row.modelName}</td>
                  <td className="text-right text-red-400">
                    {formatCurrencyPrice(row.pessimisticPrice, market.currency)}
                  </td>
                  <td className="text-right font-semibold text-white">
                    {formatCurrencyPrice(row.medianPrice, market.currency)}
                  </td>
                  <td className="text-right text-violet-300">
                    {formatCurrencyPrice(row.expectedPrice, market.currency)}
                  </td>
                  <td className="text-right text-emerald-400">
                    {formatCurrencyPrice(row.optimisticPrice, market.currency)}
                  </td>
                  <td className="text-right text-blue-300">
                    {(row.probPositiveReturn * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </InteractiveCard>

      {/* Probabilistic Uncertainty Disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B1222]/80 px-4 py-3 text-xs text-slate-400">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <p>
          Probabilistic Forecast Disclosure: Quantile cones represent mathematical scenario distributions estimated from historical observations under stationary or local smoothing assumptions. They do not guarantee future market prices and do not constitute investment advice.
        </p>
      </div>
    </div>
  );
}
