import { useMemo, useState } from 'react';
import { InteractiveCard } from '../InteractiveCard';
import {
  compareMultipleStocks,
  computeHistoricalAnalysis,
} from '../../math/historicalAnalysis';
import {
  STOCK_CATALOG,
  formatCurrencyPrice,
  type MarketDataset,
} from '../../data/marketCatalog';

interface HistoricalAnalysisViewProps {
  market: MarketDataset;
  benchmarkDataset: MarketDataset | null;
  benchmarkSymbol: string;
  onChangeBenchmark: (symbol: string) => void;
  extraDatasets: Record<string, MarketDataset>;
  onEnsureDatasetLoaded: (symbol: string) => void;
  riskFreeRate: number;
}

const COMPARE_CANDIDATES = ['AAPL', 'MSFT', 'NVDA', 'SPY', 'HBL', 'MEBL', 'OGDC', 'LUCK'];
const SERIES_COLORS = ['#60A5FA', '#34D399', '#A78BFA', '#F59E0B', '#F472B6'];

export function HistoricalAnalysisView({
  market,
  benchmarkDataset,
  benchmarkSymbol,
  onChangeBenchmark,
  extraDatasets,
  onEnsureDatasetLoaded,
  riskFreeRate,
}: HistoricalAnalysisViewProps) {
  const [dateWindow, setDateWindow] = useState<'all' | '6m' | '3m' | '1m'>('all');
  const [compareSymbols, setCompareSymbols] = useState<string[]>([market.symbol, 'SPY', 'MSFT']);

  const filteredPrices = useMemo(() => {
    const pts = market.prices;
    if (dateWindow === 'all' || pts.length < 30) return pts;
    const take = dateWindow === '6m' ? 126 : dateWindow === '3m' ? 63 : 22;
    return pts.slice(Math.max(0, pts.length - take));
  }, [market.prices, dateWindow]);

  const report = useMemo(
    () =>
      computeHistoricalAnalysis(filteredPrices, {
        benchmarkPrices: benchmarkDataset?.prices ?? null,
        riskFreeRate,
      }),
    [filteredPrices, benchmarkDataset, riskFreeRate]
  );

  const toggleCompareSymbol = (sym: string) => {
    if (sym === market.symbol) return;
    if (compareSymbols.includes(sym)) {
      setCompareSymbols((prev) => prev.filter((s) => s !== sym));
    } else if (compareSymbols.length < 4) {
      onEnsureDatasetLoaded(sym);
      setCompareSymbols((prev) => [...prev, sym]);
    }
  };

  const activeCompareList = useMemo(() => {
    const set = new Set([market.symbol, ...compareSymbols]);
    return Array.from(set).slice(0, 4);
  }, [market.symbol, compareSymbols]);

  const multiCompare = useMemo(() => {
    const map: Record<string, MarketDataset['prices']> = {};
    for (const sym of activeCompareList) {
      const ds = sym === market.symbol ? market : extraDatasets[sym];
      if (ds && ds.prices.length >= 10) {
        map[sym] = ds.prices;
      }
    }
    return compareMultipleStocks(map, riskFreeRate);
  }, [activeCompareList, market, extraDatasets, riskFreeRate]);

  if (market.prices.length < 5) {
    return (
      <InteractiveCard className="p-6 text-center text-xs text-slate-300">
        Insufficient historical OHLCV observations for {market.symbol} to compute historical statistics. Switch to another ticker or expand the date range.
      </InteractiveCard>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Historical Return, Volatility &amp; Risk Analytics — {market.symbol}
          </h2>
          <p className="text-xs text-slate-400">
            {report.sampleCount} return observations ({report.startDate} to {report.endDate}) ·{' '}
            {market.providerLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="hist-benchmark-sel" className="text-slate-400">
              Benchmark:
            </label>
            <select
              id="hist-benchmark-sel"
              value={benchmarkSymbol}
              onChange={(e) => onChangeBenchmark(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#0B1222] px-2.5 py-1.5 font-mono text-xs text-white"
            >
              {STOCK_CATALOG.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.symbol} ({c.exchange})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5">
            {(['all', '6m', '3m', '1m'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDateWindow(w)}
                className={`rounded-md px-2.5 py-1 font-mono text-xs ${
                  dateWindow === w ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {w.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Cumulative Return</div>
          <div
            className={`mt-1 text-lg font-semibold ${
              report.cumulativeReturn >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {report.cumulativeReturn >= 0 ? '+' : ''}
            {(report.cumulativeReturn * 100).toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            CAGR: {(report.annualizedReturnCagr * 100).toFixed(2)}%
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Annualized Volatility</div>
          <div className="mt-1 text-lg font-semibold text-violet-300">
            {(report.annualizedVolatility * 100).toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            Downside Dev: {(report.downsideDeviationAnn * 100).toFixed(2)}%
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Sharpe / Sortino</div>
          <div className="mt-1 text-lg font-semibold text-blue-300">
            {report.sharpeRatio.toFixed(2)} / {report.sortinoRatio.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">rf = {(riskFreeRate * 100).toFixed(2)}%</div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1 text-lg font-semibold text-red-400">
            -{(report.maxDrawdown * 100).toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {report.maxDrawdownPeakDate} → {report.maxDrawdownTroughDate}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Beta vs {benchmarkSymbol}</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {report.beta !== null ? report.beta.toFixed(2) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            ρ = {report.benchmarkCorrelation !== null ? report.benchmarkCorrelation.toFixed(2) : 'N/A'} ({report.benchmarkOverlapCount}d)
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Daily Hist VaR / CVaR (95%)</div>
          <div className="mt-1 text-lg font-semibold text-amber-300">
            -{report.historicalVar95Pct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            CVaR95: -{report.historicalCvar95Pct.toFixed(2)}% · Skew: {report.skewness.toFixed(2)}
          </div>
        </InteractiveCard>
      </div>

      {/* Charts Grid: Cumulative Return + Rolling Volatility + Drawdown + Return Histogram */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Cumulative Return SVG */}
        <InteractiveCard className="p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Cumulative Return Trajectory (%)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            From {formatCurrencyPrice(report.startPrice, market.currency)} to{' '}
            {formatCurrencyPrice(report.endPrice, market.currency)}
          </p>
          <MiniLineSvg
            values={report.cumulativeReturnSeries.map((d) => d.cumulativePct)}
            stroke="#34D399"
            suffix="%"
            zeroLine
          />
        </InteractiveCard>

        {/* Drawdown Curve SVG */}
        <InteractiveCard className="p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Historical Peak-to-Trough Drawdown (%)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            Maximum drawdown: -{(report.maxDrawdown * 100).toFixed(2)}%
          </p>
          <MiniLineSvg
            values={report.drawdownSeries.map((d) => d.drawdownPct)}
            stroke="#F87171"
            suffix="%"
            fillUnder="rgba(239,68,68,0.16)"
          />
        </InteractiveCard>

        {/* Rolling Volatility SVG */}
        <InteractiveCard className="p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Rolling Annualized Volatility (20-Day &amp; 60-Day)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            Blue = 20d short-term regime · Violet = 60d medium-term baseline
          </p>
          <MiniDualLineSvg
            seriesA={report.rollingVol.map((r) => (r.vol20Ann !== null ? r.vol20Ann : null))}
            seriesB={report.rollingVol.map((r) => (r.vol60Ann !== null ? r.vol60Ann : null))}
            colorA="#60A5FA"
            colorB="#A78BFA"
            suffix="%"
          />
        </InteractiveCard>

        {/* Daily Return Distribution Histogram */}
        <InteractiveCard className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Empirical Daily Return Distribution
              </h3>
              <p className="text-xs text-slate-400">
                Skewness: {report.skewness.toFixed(3)} · Excess Kurtosis: {report.excessKurtosis.toFixed(3)}
              </p>
            </div>
          </div>
          <svg viewBox="0 0 540 190" className="h-auto w-full">
            {(() => {
              const bins = report.returnHistogram;
              const maxCnt = Math.max(1, ...bins.map((b) => b.count));
              const barW = 480 / Math.max(1, bins.length);
              return bins.map((b, idx) => {
                const h = (b.count / maxCnt) * 140;
                return (
                  <rect
                    key={idx}
                    x={30 + idx * barW + 1}
                    y={155 - h}
                    width={Math.max(2, barW - 2)}
                    height={h}
                    rx={1.5}
                    fill={b.midpointPct >= 0 ? 'rgba(52,211,153,0.65)' : 'rgba(248,113,113,0.65)'}
                  />
                );
              });
            })()}
            <text x={30} y={176} className="fill-slate-400 font-mono text-[10px]">
              {report.returnHistogram[0]?.x0Pct.toFixed(1)}%
            </text>
            <text x={270} y={176} textAnchor="middle" className="fill-slate-400 font-mono text-[10px]">
              0.0%
            </text>
            <text x={510} y={176} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
              {report.returnHistogram[report.returnHistogram.length - 1]?.x1Pct.toFixed(1)}%
            </text>
          </svg>
        </InteractiveCard>
      </div>

      {/* Multi-Stock Comparison & Correlation Matrix */}
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Multi-Stock Normalized Performance &amp; Correlation Matrix
            </h3>
            <p className="text-xs text-slate-400">
              Select up to 3 comparison stocks (rebased to 100 over overlapping dates)
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COMPARE_CANDIDATES.map((sym) => {
              const selected = activeCompareList.includes(sym);
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => toggleCompareSymbol(sym)}
                  disabled={sym === market.symbol}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                    selected
                      ? 'border-blue-500/60 bg-blue-500/20 text-white'
                      : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
                  }`}
                >
                  {sym}
                </button>
              );
            })}
          </div>
        </div>

        {!multiCompare || multiCompare.overlapDates.length < 5 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Loading comparison series or insufficient overlapping dates across selected markets…
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7">
              <svg viewBox="0 0 600 220" className="h-auto w-full">
                {(() => {
                  const pts = multiCompare.normalizedSeries;
                  let minY = 100;
                  let maxY = 100;
                  for (const row of pts) {
                    for (const s of multiCompare.symbols) {
                      const v = row.values[s] ?? 100;
                      if (v < minY) minY = v;
                      if (v > maxY) maxY = v;
                    }
                  }
                  const span = Math.max(5, maxY - minY);
                  minY -= span * 0.08;
                  maxY += span * 0.08;
                  const xOf = (i: number) => 46 + (i / Math.max(1, pts.length - 1)) * 538;
                  const yOf = (v: number) => 16 + 174 * (1 - (v - minY) / (maxY - minY));

                  return (
                    <>
                      <line x1={46} x2={584} y1={yOf(100)} y2={yOf(100)} stroke="rgba(148,163,184,0.25)" strokeDasharray="3 3" />
                      {multiCompare.symbols.map((sym, sIdx) => {
                        const d = pts
                          .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(r.values[sym] ?? 100).toFixed(1)}`)
                          .join(' ');
                        return (
                          <path
                            key={sym}
                            d={d}
                            fill="none"
                            stroke={SERIES_COLORS[sIdx % SERIES_COLORS.length]}
                            strokeWidth={2}
                          />
                        );
                      })}
                      <text x={42} y={yOf(maxY)} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                        {maxY.toFixed(0)}
                      </text>
                      <text x={42} y={yOf(minY)} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                        {minY.toFixed(0)}
                      </text>
                      <text x={46} y={208} className="fill-slate-400 font-mono text-[10px]">
                        {multiCompare.overlapDates[0]}
                      </text>
                      <text x={584} y={208} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                        {multiCompare.overlapDates[multiCompare.overlapDates.length - 1]}
                      </text>
                    </>
                  );
                })()}
              </svg>
              <div className="mt-2 flex flex-wrap gap-4 text-xs font-mono">
                {multiCompare.symbols.map((sym, i) => (
                  <span key={sym} className="inline-flex items-center gap-1.5 text-slate-200">
                    <span
                      className="h-2 w-3 rounded-sm"
                      style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }}
                    />
                    {sym}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-1.5 font-sans">Corr ρ</th>
                      {multiCompare.symbols.map((s) => (
                        <th key={s} className="py-1.5 text-right">{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {multiCompare.symbols.map((rowSym, rIdx) => (
                      <tr key={rowSym} className="h-8">
                        <td className="font-semibold text-white">{rowSym}</td>
                        {multiCompare.correlationMatrix[rIdx].map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className={`text-right ${
                              rIdx === cIdx
                                ? 'text-slate-400'
                                : val > 0.5
                                ? 'text-emerald-300'
                                : val < 0
                                ? 'text-amber-300'
                                : 'text-slate-200'
                            }`}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-1.5 font-sans">Symbol</th>
                      <th className="py-1.5 text-right">Cum Ret</th>
                      <th className="py-1.5 text-right">Ann Vol</th>
                      <th className="py-1.5 text-right">Sharpe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {multiCompare.summary.map((s) => (
                      <tr key={s.symbol} className="h-7">
                        <td className="text-white">{s.symbol}</td>
                        <td className={`text-right ${s.cumulativeReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {s.cumulativeReturnPct >= 0 ? '+' : ''}{s.cumulativeReturnPct.toFixed(1)}%
                        </td>
                        <td className="text-right text-slate-300">{s.annualizedVolPct.toFixed(1)}%</td>
                        <td className="text-right text-blue-300">{s.sharpeRatio.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </InteractiveCard>
    </div>
  );
}

function MiniLineSvg({
  values,
  stroke,
  suffix = '',
  zeroLine = false,
  fillUnder,
}: {
  values: number[];
  stroke: string;
  suffix?: string;
  zeroLine?: boolean;
  fillUnder?: string;
}) {
  if (values.length < 2) return null;
  const width = 540;
  const height = 190;
  const padL = 48;
  const padR = 14;
  const padT = 14;
  const plotH = 152;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (zeroLine) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  const span = Math.max(1e-3, max - min);
  min -= span * 0.08;
  max += span * 0.08;
  const xOf = (i: number) => padL + (i / (values.length - 1)) * (width - padL - padR);
  const yOf = (v: number) => padT + plotH * (1 - (v - min) / (max - min));
  const pathD = values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${xOf(values.length - 1).toFixed(1)} ${padT + plotH} L ${xOf(0).toFixed(1)} ${padT + plotH} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      {zeroLine && (
        <line x1={padL} x2={width - padR} y1={yOf(0)} y2={yOf(0)} stroke="rgba(148,163,184,0.25)" strokeDasharray="3 3" />
      )}
      {fillUnder && <path d={areaD} fill={fillUnder} />}
      <path d={pathD} fill="none" stroke={stroke} strokeWidth={2} />
      <text x={padL - 6} y={yOf(max) + 4} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
        {max.toFixed(1)}{suffix}
      </text>
      <text x={padL - 6} y={yOf(min)} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
        {min.toFixed(1)}{suffix}
      </text>
    </svg>
  );
}

function MiniDualLineSvg({
  seriesA,
  seriesB,
  colorA,
  colorB,
  suffix = '',
}: {
  seriesA: Array<number | null>;
  seriesB: Array<number | null>;
  colorA: string;
  colorB: string;
  suffix?: string;
}) {
  const valid = [...seriesA, ...seriesB].filter((v): v is number => v !== null);
  if (valid.length < 2) {
    return <div className="py-12 text-center text-xs text-slate-500">Warming up rolling window…</div>;
  }
  const width = 540;
  const height = 190;
  const padL = 48;
  const padR = 14;
  const padT = 14;
  const plotH = 152;
  const min = Math.max(0, Math.min(...valid) * 0.9);
  const max = Math.max(...valid) * 1.1;
  const xOf = (i: number) => padL + (i / Math.max(1, seriesA.length - 1)) * (width - padL - padR);
  const yOf = (v: number) => padT + plotH * (1 - (v - min) / Math.max(1e-4, max - min));

  const buildPath = (arr: Array<number | null>) => {
    let started = false;
    return arr
      .map((v, i) => {
        if (v === null) return '';
        const cmd = started ? 'L' : 'M';
        started = true;
        return `${cmd} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      <path d={buildPath(seriesA)} fill="none" stroke={colorA} strokeWidth={1.75} />
      <path d={buildPath(seriesB)} fill="none" stroke={colorB} strokeWidth={2} />
      <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
        {max.toFixed(1)}{suffix}
      </text>
      <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
        {min.toFixed(1)}{suffix}
      </text>
    </svg>
  );
}
