import { useMemo, useState } from 'react';
import { InteractiveCard } from '../InteractiveCard';
import {
  runWalkForwardBacktest,
  type ForecastModelId,
} from '../../math/forecastingEngine';
import { formatCurrencyPrice, type MarketDataset } from '../../data/marketCatalog';

interface BacktestingLabViewProps {
  market: MarketDataset;
}

export function BacktestingLabView({ market }: BacktestingLabViewProps) {
  const [horizonDays, setHorizonDays] = useState<number>(14);
  const [selectedModel, setSelectedModel] = useState<ForecastModelId>('hist_vol');

  const report = useMemo(
    () =>
      runWalkForwardBacktest(market.prices, {
        horizonDays,
        minTrainBars: 60,
        models: ['hist_vol', 'rolling_ewma', 'holt_damped', 'ar_ridge'],
      }),
    [market.prices, horizonDays]
  );

  const activeModel =
    report.models.find((m) => m.modelId === selectedModel) ?? report.models[0];

  if (market.prices.length < 75) {
    return (
      <InteractiveCard className="p-6 text-center text-xs text-slate-300">
        Zero-leakage walk-forward backtesting requires at least 75 historical observations ({market.symbol} currently has {market.prices.length}). Select a 1Y/2Y history or another symbol.
      </InteractiveCard>
    );
  }

  return (
    <div className="space-y-6">
      <InteractiveCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Walk-Forward Out-of-Sample Backtesting Lab — {market.symbol}
          </h2>
          <p className="text-xs text-slate-400">
            Expanding historical window P[0..t] per step (min train = {report.minTrainBars}d, step = {report.stepSize}d, zero look-ahead leakage)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5">
            {[7, 14, 30].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonDays(h)}
                className={`rounded-md px-3 py-1 font-mono text-xs ${
                  horizonDays === h ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {h}d step horizon
              </button>
            ))}
          </div>
        </div>
      </InteractiveCard>

      {/* Comparison Table */}
      <InteractiveCard className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Out-of-Sample Accuracy &amp; Prediction Interval Calibration ({activeModel?.windowCount ?? 0} rolling origins)
          </h3>
          <span className="text-xs text-slate-400">Click any model row to inspect predictions</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-2 font-medium">Model</th>
                <th className="py-2 text-right font-medium">MAE</th>
                <th className="py-2 text-right font-medium">RMSE</th>
                <th className="py-2 text-right font-medium">MAPE</th>
                <th className="py-2 text-right font-medium">Directional Acc.</th>
                <th className="py-2 text-right font-medium">80% PI Coverage</th>
                <th className="py-2 text-right font-medium">90% PI Coverage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
              {report.models.map((m) => (
                <tr
                  key={m.modelId}
                  onClick={() => setSelectedModel(m.modelId)}
                  className={`h-10 cursor-pointer transition-colors ${
                    m.modelId === activeModel?.modelId ? 'bg-blue-500/12' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <td className="font-sans font-medium text-white">{m.modelName}</td>
                  <td className="text-right text-slate-200">{m.mae.toFixed(2)}</td>
                  <td className="text-right text-slate-200">{m.rmse.toFixed(2)}</td>
                  <td className="text-right text-blue-300">
                    {m.mapePct !== null ? `${m.mapePct.toFixed(2)}%` : 'N/A'}
                  </td>
                  <td className="text-right text-emerald-400">
                    {m.directionalAccuracyPct.toFixed(1)}%
                  </td>
                  <td className="text-right text-violet-300">
                    {m.pi80CoveragePct.toFixed(1)}%
                  </td>
                  <td className="text-right text-slate-200">
                    {m.pi90CoveragePct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </InteractiveCard>

      {/* Actual vs Predicted + [P10, P90] Envelope Chart */}
      {activeModel && activeModel.rows.length > 1 && (
        <InteractiveCard className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                {activeModel.modelName}: Actual Realized vs. Predicted Median &amp; 80% Interval
              </h3>
              <p className="text-xs text-slate-400">
                White = Realized price at t+{horizonDays}d · Blue dashed = Predicted P50 · Shaded = [P10, P90]
              </p>
            </div>
          </div>

          <svg viewBox="0 0 760 260" className="h-auto w-full">
            {(() => {
              const rows = activeModel.rows;
              let minY = Infinity;
              let maxY = -Infinity;
              for (const r of rows) {
                minY = Math.min(minY, r.actualPrice, r.p10);
                maxY = Math.max(maxY, r.actualPrice, r.p90);
              }
              const span = Math.max(1e-3, maxY - minY);
              minY -= span * 0.08;
              maxY += span * 0.08;
              const padL = 56;
              const padR = 16;
              const padT = 16;
              const plotH = 210;
              const xOf = (i: number) => padL + (i / Math.max(1, rows.length - 1)) * (760 - padL - padR);
              const yOf = (v: number) => padT + plotH * (1 - (v - minY) / (maxY - minY));

              const topPts = rows.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r.p90).toFixed(1)}`).join(' ');
              const botPts = [...rows]
                .reverse()
                .map((r, rIdx) => `${xOf(rows.length - 1 - rIdx).toFixed(1)},${yOf(r.p10).toFixed(1)}`)
                .join(' ');
              const actualPath = rows
                .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(r.actualPrice).toFixed(1)}`)
                .join(' ');
              const predPath = rows
                .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(r.predictedMedian).toFixed(1)}`)
                .join(' ');

              return (
                <>
                  <polygon points={`${topPts} ${botPts}`} fill="rgba(59,130,246,0.14)" />
                  <path d={predPath} fill="none" stroke="#60A5FA" strokeWidth={2} strokeDasharray="5 3" />
                  <path d={actualPath} fill="none" stroke="#F8FAFC" strokeWidth={2.25} />
                  {rows.map((r, i) => (
                    <circle
                      key={r.originDate}
                      cx={xOf(i)}
                      cy={yOf(r.actualPrice)}
                      r={2.8}
                      fill={r.actualPrice >= r.p10 && r.actualPrice <= r.p90 ? '#10B981' : '#EF4444'}
                    />
                  ))}
                  <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                    {formatCurrencyPrice(maxY, market.currency)}
                  </text>
                  <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                    {formatCurrencyPrice(minY, market.currency)}
                  </text>
                  <text x={padL} y={248} className="fill-slate-400 font-mono text-[10px]">
                    {rows[0].targetDate}
                  </text>
                  <text x={760 - padR} y={248} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                    {rows[rows.length - 1].targetDate}
                  </text>
                </>
              );
            })()}
          </svg>
        </InteractiveCard>
      )}

      {/* Limitations */}
      <InteractiveCard className="p-5">
        <h3 className="mb-2 font-display text-sm font-semibold text-white">
          Walk-Forward Validation Methodology &amp; Limitations
        </h3>
        <ul className="space-y-1.5 text-xs text-slate-400 list-disc pl-5">
          {report.limitations.map((lim) => (
            <li key={lim}>{lim}</li>
          ))}
        </ul>
      </InteractiveCard>
    </div>
  );
}
