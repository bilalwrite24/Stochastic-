import { InteractiveCard } from './InteractiveCard';
import { DistributionChart } from './DistributionChart';
import { ConvergenceChart } from './ConvergenceChart';
import { MathFormula } from './MathFormula';
import type { SimulationResult } from '../math/gbmEngine';
import { formatCurrencyPrice } from '../data/marketCatalog';

interface DistributionRiskViewProps {
  ticker: string;
  currency?: string;
  targetPrice: number;
  onChangeTargetPrice: (next: number) => void;
  simulation: SimulationResult;
}

export function DistributionRiskView({
  ticker,
  currency = 'USD',
  targetPrice,
  onChangeTargetPrice,
  simulation,
}: DistributionRiskViewProps) {
  const { config, empirical, theoretical } = simulation;
  const minTarget = Math.max(1, Math.round(config.s0 * 0.4));
  const maxTarget = Math.max(minTarget + 10, Math.round(config.s0 * 2.2));
  const fmt = (val: number) => formatCurrencyPrice(val, currency);

  return (
    <div className="space-y-6">
      {/* Row 1: Distribution & Convergence */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <InteractiveCard className="p-5 xl:col-span-7">
          <DistributionChart simulation={simulation} currency={currency} />
        </InteractiveCard>

        <InteractiveCard className="p-5 xl:col-span-5">
          <ConvergenceChart simulation={simulation} currency={currency} />

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-4 text-xs">
            <div>
              <div className="text-slate-400">Empirical Mean</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                {fmt(empirical.mean)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                Rel. error: {empirical.meanRelativeErrorPct >= 0 ? '+' : ''}
                {empirical.meanRelativeErrorPct.toFixed(3)}%
              </div>
            </div>
            <div>
              <div className="text-slate-400">Analytical E[S_T]</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-violet-300 tabular-nums">
                {fmt(theoretical.expectedPrice)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                Std Dev: {fmt(theoretical.stdDevPrice)}
              </div>
            </div>
          </div>
        </InteractiveCard>
      </div>

      {/* Row 2: Tail Risk Matrix + Target / Black-Scholes Option Pricer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <InteractiveCard className="p-5 lg:col-span-6">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-white">
              Downside Tail Risk (VaR &amp; Expected Shortfall)
            </h3>
            <p className="text-xs text-slate-400">
              Loss exposure relative to {ticker} initial spot price S₀ = {fmt(config.s0)} over{' '}
              {config.horizonDays} trading days
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2.5 font-medium">Risk Metric</th>
                  <th className="py-2.5 text-right font-medium">Confidence</th>
                  <th className="py-2.5 text-right font-medium">Loss ({currency})</th>
                  <th className="py-2.5 text-right font-medium">% of Spot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                <tr className="h-10 hover:bg-white/[0.02]">
                  <td className="font-sans font-medium text-slate-200">Value at Risk (VaR)</td>
                  <td className="text-right text-slate-400">95%</td>
                  <td className="text-right text-red-400">-{fmt(empirical.var95)}</td>
                  <td className="text-right text-red-400">-{empirical.var95Pct.toFixed(2)}%</td>
                </tr>
                <tr className="h-10 hover:bg-white/[0.02]">
                  <td className="font-sans font-medium text-slate-200">Conditional VaR (CVaR)</td>
                  <td className="text-right text-slate-400">95%</td>
                  <td className="text-right text-red-400">-{fmt(empirical.cvar95)}</td>
                  <td className="text-right text-red-400">-{empirical.cvar95Pct.toFixed(2)}%</td>
                </tr>
                <tr className="h-10 hover:bg-white/[0.02]">
                  <td className="font-sans font-medium text-slate-200">Value at Risk (VaR)</td>
                  <td className="text-right text-slate-400">99%</td>
                  <td className="text-right text-red-400">-{fmt(empirical.var99)}</td>
                  <td className="text-right text-red-400">-{empirical.var99Pct.toFixed(2)}%</td>
                </tr>
                <tr className="h-10 hover:bg-white/[0.02]">
                  <td className="font-sans font-medium text-slate-200">Conditional VaR (CVaR)</td>
                  <td className="text-right text-slate-400">99%</td>
                  <td className="text-right text-red-400">-{fmt(empirical.cvar99)}</td>
                  <td className="text-right text-red-400">-{empirical.cvar99Pct.toFixed(2)}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4 text-xs font-mono tabular-nums">
            <div>
              <div className="font-sans text-slate-400">Min Simulated</div>
              <div className="mt-0.5 font-semibold text-red-400">{fmt(empirical.min)}</div>
            </div>
            <div>
              <div className="font-sans text-slate-400">Median (P50)</div>
              <div className="mt-0.5 font-semibold text-white">{fmt(empirical.median)}</div>
            </div>
            <div>
              <div className="font-sans text-slate-400">Max Simulated</div>
              <div className="mt-0.5 font-semibold text-emerald-400">{fmt(empirical.max)}</div>
            </div>
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Target Price &amp; Black-Scholes Valuation
              </h3>
              <p className="text-xs text-slate-400">
                Compare Monte Carlo risk-neutral payoff vs. closed-form Black-Scholes-Merton
              </p>
            </div>
            <div className="font-mono text-xs text-violet-300">
              <MathFormula tex="r_f =" /> {(config.riskFreeRate * 100).toFixed(2)}%
            </div>
          </div>

          <div className="space-y-3 border-b border-white/[0.06] pb-4">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="target-strike-slider" className="text-xs font-medium text-slate-300">
                Target / Strike Price (K)
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-400">{currency}</span>
                <input
                  aria-label="Target or Strike Price numeric value"
                  type="number"
                  min={1}
                  step={1}
                  value={Number(targetPrice.toFixed(2))}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onChangeTargetPrice(val);
                    }
                  }}
                  className="w-24 rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-right font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
            <input
              id="target-strike-slider"
              type="range"
              min={minTarget}
              max={maxTarget}
              step={1}
              value={Math.min(maxTarget, Math.max(minTarget, targetPrice))}
              onChange={(e) => onChangeTargetPrice(Number(e.target.value))}
              className="quant-slider w-full"
            />
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 font-medium">Valuation / Probability</th>
                  <th className="py-2 text-right font-medium">Monte Carlo</th>
                  <th className="py-2 text-right font-medium">Analytical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                <tr className="h-10">
                  <td className="font-sans text-slate-200">
                    Probability <MathFormula tex="P(S_T \ge K)" />
                  </td>
                  <td className="text-right text-blue-300">
                    {(empirical.probabilityAboveTarget * 100).toFixed(2)}%
                  </td>
                  <td className="text-right text-violet-300">
                    {(theoretical.probabilityAboveTarget * 100).toFixed(2)}%
                  </td>
                </tr>
                <tr className="h-10">
                  <td className="font-sans text-slate-200">European Call Option C(S₀, K)</td>
                  <td className="text-right text-emerald-400">
                    {fmt(empirical.mcCallPrice)}
                  </td>
                  <td className="text-right text-emerald-300">
                    {fmt(theoretical.blackScholesCall)}
                  </td>
                </tr>
                <tr className="h-10">
                  <td className="font-sans text-slate-200">European Put Option P(S₀, K)</td>
                  <td className="text-right text-red-400">
                    {fmt(empirical.mcPutPrice)}
                  </td>
                  <td className="text-right text-red-300">
                    {fmt(theoretical.blackScholesPut)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </InteractiveCard>
      </div>
    </div>
  );
}
