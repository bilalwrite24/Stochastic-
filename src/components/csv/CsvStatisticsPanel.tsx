import { useMemo, useState } from 'react';
import { InteractiveCard } from '../InteractiveCard';
import {
  computeNumericColumnStats,
  type ColumnProfile,
  type FinancialSeriesMetrics,
} from '../../math/csvIntelligence';

interface CsvStatisticsPanelProps {
  rows: string[][];
  profiles: ColumnProfile[];
  financialMetrics: FinancialSeriesMetrics | null;
  riskFreeRate: number;
  onChangeRiskFreeRate: (rate: number) => void;
}

function fmtNum(val: number): string {
  if (!Number.isFinite(val)) return '—';
  if (Math.abs(val) >= 10_000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (Math.abs(val) < 0.01 && val !== 0) return val.toExponential(3);
  return val.toFixed(4);
}

export function CsvStatisticsPanel({
  rows,
  profiles,
  financialMetrics,
  riskFreeRate,
  onChangeRiskFreeRate,
}: CsvStatisticsPanelProps) {
  const numericCols = useMemo(
    () => profiles.filter((p) => p.dataType === 'number'),
    [profiles]
  );

  const defaultNumericCol = useMemo(
    () =>
      numericCols.find((c) => !/(^|_)id$/i.test(c.name) && !/recordid/i.test(c.name)) ??
      numericCols[0] ??
      null,
    [numericCols]
  );

  const [selectedColName, setSelectedColName] = useState<string>(
    () => defaultNumericCol?.name ?? ''
  );

  const activeCol =
    numericCols.find((c) => c.name === selectedColName) ?? defaultNumericCol;

  const stats = useMemo(
    () => (activeCol ? computeNumericColumnStats(activeCol.name, activeCol.index, rows) : null),
    [activeCol, rows]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Numeric Descriptive Statistics */}
      <InteractiveCard className={`p-5 ${financialMetrics ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Descriptive Statistical Analysis
            </h3>
            <p className="text-xs text-slate-400">
              Parametric &amp; quantile distribution diagnostics for numeric columns
            </p>
          </div>

          {numericCols.length > 0 && (
            <select
              aria-label="Select numeric column for descriptive statistics"
              value={activeCol?.name ?? ''}
              onChange={(e) => setSelectedColName(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-1.5 text-xs text-white focus:border-blue-500 focus:outline-none"
            >
              {numericCols.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {!stats ? (
          <p className="text-xs text-slate-400">No numeric columns detected in this CSV.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 text-xs">
            {[
              ['Mean', fmtNum(stats.mean)],
              ['Median (Q50)', fmtNum(stats.median)],
              ['Std Deviation', fmtNum(stats.stdDev)],
              ['Variance', fmtNum(stats.variance)],
              ['Minimum', fmtNum(stats.min)],
              ['Maximum', fmtNum(stats.max)],
              ['Range (Max−Min)', fmtNum(stats.range)],
              ['25th Percentile', fmtNum(stats.q25)],
              ['75th Percentile', fmtNum(stats.q75)],
              ['IQR (Q75−Q25)', fmtNum(stats.iqr)],
              ['Skewness', stats.skewness.toFixed(4)],
              ['Excess Kurtosis', stats.excessKurtosis.toFixed(4)],
            ].map(([label, val]) => (
              <div key={label} className="border-t border-white/[0.06] pt-2.5">
                <div className="text-slate-400">{label}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                  {val}
                </div>
              </div>
            ))}
          </div>
        )}
      </InteractiveCard>

      {/* Financial Return & Risk Diagnostics (only rendered for confirmed financial series) */}
      {financialMetrics && (
        <InteractiveCard className="p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Financial Return &amp; Risk Metrics
              </h3>
              <p className="text-xs text-slate-400">
                Calibrated from {financialMetrics.observationCount} chronological observations ({financialMetrics.sourceType === 'price' ? 'historical prices' : 'return series'})
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="csv-rf-input" className="text-slate-400">
                Assumed r_f (%):
              </label>
              <input
                id="csv-rf-input"
                type="number"
                step={0.1}
                min={0}
                max={25}
                value={Number((riskFreeRate * 100).toFixed(2))}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0 && v <= 25) {
                    onChangeRiskFreeRate(v / 100);
                  }
                }}
                className="w-20 rounded-md border border-white/[0.1] bg-[#060A13] px-2 py-1 text-right font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 text-xs">
            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Cumulative Return</div>
              <div
                className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                  financialMetrics.cumulativeReturn >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {financialMetrics.cumulativeReturn >= 0 ? '+' : ''}
                {(financialMetrics.cumulativeReturn * 100).toFixed(2)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Daily Mean Return</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                {(financialMetrics.dailyMeanReturn * 100).toFixed(4)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Daily Log Return</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                {(financialMetrics.dailyMeanLogReturn * 100).toFixed(4)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Annualized Volatility (σ̂)</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-violet-300 tabular-nums">
                {(financialMetrics.annualizedVolatility * 100).toFixed(2)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Estimated Drift (μ̂)</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-blue-300 tabular-nums">
                {(financialMetrics.annualizedDrift * 100).toFixed(2)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-slate-400">Max Drawdown</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-red-400 tabular-nums">
                -{(financialMetrics.maxDrawdown * 100).toFixed(2)}%
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5 col-span-2 sm:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-slate-400">Annualized Sharpe Ratio</span>
                  <span className="ml-2 text-[11px] text-slate-500">
                    (Disclosed risk-free rate r_f = {(riskFreeRate * 100).toFixed(2)}%, 252 trading days/yr)
                  </span>
                </div>
                <span className="font-mono text-sm font-semibold text-emerald-300 tabular-nums">
                  {financialMetrics.sharpeRatio.toFixed(3)}
                </span>
              </div>
            </div>
          </div>
        </InteractiveCard>
      )}
    </div>
  );
}
