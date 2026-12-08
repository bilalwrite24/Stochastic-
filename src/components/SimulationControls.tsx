import { RotateCcw } from 'lucide-react';
import { formatCurrencyPrice } from '../data/marketCatalog';

export interface SimulationParamsState {
  mode: 'historical' | 'custom';
  s0Override: number | null;
  mu: number;
  sigma: number;
  horizonDays: number;
  stepsPerDay: number;
  numPaths: number;
  riskFreeRate: number;
  antithetic: boolean;
  seed: number;
}

interface SimulationControlsProps {
  params: SimulationParamsState;
  spotPrice: number;
  currency: string;
  historicalMu: number;
  historicalSigma: number;
  onChange: (next: SimulationParamsState) => void;
  onResetToHistorical: () => void;
}

const HORIZON_OPTIONS = [
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: '180d', days: 180 },
  { label: '1Y (252d)', days: 252, shortLabel: '1Y' },
  { label: '2Y (504d)', days: 504, shortLabel: '2Y' },
];

const PATH_OPTIONS = [500, 1000, 2500, 5000, 10000];
const STEP_MULTIPLIERS = [
  { steps: 1, label: '1x (Daily)' },
  { steps: 2, label: '2x (Half-day)' },
  { steps: 4, label: '4x (Quarter-day)' },
];

export function SimulationControls({
  params,
  spotPrice,
  currency,
  historicalMu,
  historicalSigma,
  onChange,
  onResetToHistorical,
}: SimulationControlsProps) {
  const activeS0 = params.s0Override ?? spotPrice;

  return (
    <div className="flex flex-col space-y-4 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Model Parameters
          </h2>
          <p className="text-xs text-slate-400">
            Configure spot, drift, volatility &amp; Monte Carlo resolution
          </p>
        </div>
        <button
          type="button"
          onClick={onResetToHistorical}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-blue-400/40 hover:text-white whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset MLE</span>
        </button>
      </div>

      {/* Calibration Mode Switch */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-300">
          Parameter Calibration
        </span>
        <div
          role="group"
          aria-label="Parameter calibration mode"
          className="grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-1"
        >
          <button
            type="button"
            onClick={() =>
              onChange({
                ...params,
                mode: 'historical',
                s0Override: null,
                mu: historicalMu,
                sigma: historicalSigma,
              })
            }
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              params.mode === 'historical'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Historical MLE
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...params, mode: 'custom' })}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              params.mode === 'custom'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Custom Override
          </button>
        </div>
      </div>

      {/* Initial Price S0 Override */}
      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <label htmlFor="s0-input" className="font-medium text-slate-300">
            Initial Price S₀ ({currency})
          </label>
          <span className="font-mono text-[11px] text-slate-400">
            Spot: {formatCurrencyPrice(spotPrice, currency)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="s0-input"
            type="number"
            min={0.01}
            step="any"
            value={Number(activeS0.toFixed(2))}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val) && val > 0) {
                onChange({ ...params, mode: 'custom', s0Override: val });
              }
            }}
            className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-1.5 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
          {params.s0Override !== null && (
            <button
              type="button"
              onClick={() => onChange({ ...params, s0Override: null })}
              className="rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white whitespace-nowrap"
            >
              Use Spot
            </button>
          )}
        </div>
      </div>

      {/* Horizon Selector */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Simulation Horizon (T)</span>
          <span className="font-mono text-blue-300 tabular-nums">
            {params.horizonDays} trading days
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {HORIZON_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => onChange({ ...params, horizonDays: opt.days })}
              className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                params.horizonDays === opt.days
                  ? 'border-blue-500/60 bg-blue-500/20 text-white'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.shortLabel ?? opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Time Steps Resolution */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Time Steps Resolution</span>
          <span className="font-mono text-violet-300 tabular-nums">
            {(params.horizonDays * params.stepsPerDay).toLocaleString()} steps
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {STEP_MULTIPLIERS.map((m) => (
            <button
              key={m.steps}
              type="button"
              onClick={() => onChange({ ...params, stepsPerDay: m.steps })}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                params.stepsPerDay === m.steps
                  ? 'border-violet-500/60 bg-violet-500/20 text-white'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Path Count Selector */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Monte Carlo Paths (N)</span>
          <span className="font-mono text-blue-300 tabular-nums">
            {params.numPaths.toLocaleString()}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {PATH_OPTIONS.map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => onChange({ ...params, numPaths: count })}
              className={`rounded-md border px-1.5 py-1.5 text-[11px] font-mono font-medium transition-colors whitespace-nowrap ${
                params.numPaths === count
                  ? 'border-blue-500/60 bg-blue-500/20 text-white'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
              }`}
            >
              {count >= 1000 ? `${count / 1000}k` : count}
            </button>
          ))}
        </div>
      </div>

      {/* Drift Slider */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <label htmlFor="slider-mu" className="font-medium text-slate-300">
            Annualized Drift (μ)
          </label>
          <span className="font-mono font-semibold text-white tabular-nums">
            {(params.mu * 100).toFixed(2)}%
          </span>
        </div>
        <input
          id="slider-mu"
          type="range"
          min={-0.4}
          max={0.6}
          step={0.005}
          value={params.mu}
          onChange={(e) =>
            onChange({
              ...params,
              mode: 'custom',
              mu: Number(e.target.value),
            })
          }
          className="quant-slider w-full"
        />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>-40%</span>
          <span>MLE: {(historicalMu * 100).toFixed(1)}%</span>
          <span>+60%</span>
        </div>
      </div>

      {/* Volatility Slider */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <label htmlFor="slider-sigma" className="font-medium text-slate-300">
            Annualized Volatility (σ)
          </label>
          <span className="font-mono font-semibold text-white tabular-nums">
            {(params.sigma * 100).toFixed(2)}%
          </span>
        </div>
        <input
          id="slider-sigma"
          type="range"
          min={0.05}
          max={1.0}
          step={0.005}
          value={params.sigma}
          onChange={(e) =>
            onChange({
              ...params,
              mode: 'custom',
              sigma: Number(e.target.value),
            })
          }
          className="quant-slider w-full"
        />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
          <span>5%</span>
          <span>MLE: {(historicalSigma * 100).toFixed(1)}%</span>
          <span>100%</span>
        </div>
      </div>

      {/* Risk-Free Rate Slider */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <label htmlFor="slider-rf" className="font-medium text-slate-300">
            Risk-Free Rate (r)
          </label>
          <span className="font-mono font-semibold text-white tabular-nums">
            {(params.riskFreeRate * 100).toFixed(2)}%
          </span>
        </div>
        <input
          id="slider-rf"
          type="range"
          min={0}
          max={0.22}
          step={0.0025}
          value={params.riskFreeRate}
          onChange={(e) =>
            onChange({ ...params, riskFreeRate: Number(e.target.value) })
          }
          className="quant-slider w-full"
        />
      </div>

      {/* Variance Reduction & Seed */}
      <div className="border-t border-white/[0.06] pt-4 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span>
            <span className="block text-xs font-medium text-slate-200">
              Antithetic Variates (Z, -Z)
            </span>
            <span className="block text-[11px] text-slate-400">
              Reduces Monte Carlo estimator variance
            </span>
          </span>
          <input
            type="checkbox"
            checked={params.antithetic}
            onChange={(e) =>
              onChange({ ...params, antithetic: e.target.checked })
            }
            className="h-4 w-4 rounded border-white/20 bg-[#060A13] accent-blue-500"
          />
        </label>

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="prng-seed-input" className="text-xs font-medium text-slate-300">
            PRNG Seed
          </label>
          <input
            id="prng-seed-input"
            type="number"
            min={1}
            max={9999999}
            value={params.seed}
            onChange={(e) => {
              const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
              onChange({ ...params, seed: val });
            }}
            className="w-28 rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-right font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
