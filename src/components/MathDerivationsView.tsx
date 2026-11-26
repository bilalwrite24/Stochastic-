import { Download } from 'lucide-react';
import { InteractiveCard } from './InteractiveCard';
import { MathFormula } from './MathFormula';
import type { HistoricalDiagnostics, SimulationResult } from '../math/gbmEngine';
import { downloadRawPathsCsv, downloadSummaryCsv } from '../utils/csvDownload';

interface MathDerivationsViewProps {
  ticker: string;
  diagnostics: HistoricalDiagnostics;
  simulation: SimulationResult;
}

export function MathDerivationsView({
  ticker,
  diagnostics,
  simulation,
}: MathDerivationsViewProps) {
  return (
    <div className="space-y-6">
      {/* Header Row with CSV Exports */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Stochastic Calculus Framework &amp; Historical Calibration
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Exact Itô discretization, Maximum Likelihood parameter estimators, and empirical log-return diagnostics for {ticker}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => downloadRawPathsCsv(simulation, ticker)}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/15 px-4 py-2 text-xs font-semibold text-blue-200 transition-colors hover:bg-blue-500/25 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Raw Paths CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSummaryCsv(simulation, ticker)}
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Summary CSV</span>
          </button>
        </div>
      </div>

      {/* Mathematical Derivations Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <InteractiveCard className="p-5 space-y-3">
          <div className="text-xs font-medium text-blue-300">
            01. Stochastic Differential Equation
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            Geometric Brownian Motion (GBM)
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            Stock price <MathFormula tex="S_t" /> evolves as a continuous-time Markov process driven by deterministic drift{' '}
            <MathFormula tex="\mu" /> and diffusion volatility <MathFormula tex="\sigma" /> scaled by a standard Wiener process{' '}
            <MathFormula tex="W_t" />:
          </p>
          <div className="rounded-lg bg-[#060A13]/85 px-4 py-3 overflow-x-auto">
            <MathFormula
              displayMode
              tex="dS_t = \mu S_t\,dt + \sigma S_t\,dW_t, \qquad dW_t \sim \mathcal{N}(0, dt)"
            />
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-5 space-y-3">
          <div className="text-xs font-medium text-violet-300">
            02. Exact Closed-Form Solution
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            Itô&apos;s Lemma &amp; Log-Normal Discretization
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            Applying Itô&apos;s Lemma to <MathFormula tex="f(S_t) = \ln(S_t)" /> eliminates the state-dependent diffusion term and yields an exact discretization free of Euler-Maruyama bias:
          </p>
          <div className="rounded-lg bg-[#060A13]/85 px-4 py-3 overflow-x-auto">
            <MathFormula
              displayMode
              tex="S_{t+\Delta t} = S_t \exp\!\left[\left(\mu - \frac{1}{2}\sigma^2\right)\Delta t + \sigma\sqrt{\Delta t}\,Z\right], \quad Z \sim \mathcal{N}(0,1)"
            />
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-5 space-y-3">
          <div className="text-xs font-medium text-emerald-300">
            03. Maximum Likelihood Estimation (MLE)
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            Historical Drift &amp; Volatility Calibration
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            From daily log-returns <MathFormula tex="r_i = \ln(P_i / P_{i-1})" /> over{' '}
            <MathFormula tex="n = 252" /> trading days per year, the annualized estimators incorporate Itô&apos;s{' '}
            <MathFormula tex="+\frac{1}{2}\hat{\sigma}^2" /> convexity adjustment:
          </p>
          <div className="rounded-lg bg-[#060A13]/85 px-4 py-3 overflow-x-auto">
            <MathFormula
              displayMode
              tex="\hat{\sigma} = s_r\sqrt{252}, \qquad \hat{\mu} = 252\,\bar{r} + \frac{1}{2}\hat{\sigma}^2"
            />
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-5 space-y-3">
          <div className="text-xs font-medium text-blue-300">
            04. Monte Carlo Variance Reduction
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            Box-Muller Sampling &amp; Antithetic Variates
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            Standard normal variates are generated from uniform <MathFormula tex="U_1, U_2 \sim \mathcal{U}(0,1)" /> via Box-Muller, and paired negatively as{' '}
            <MathFormula tex="(Z, -Z)" /> when Antithetic Variates are enabled to cancel odd-moment sampling error:
          </p>
          <div className="rounded-lg bg-[#060A13]/85 px-4 py-3 overflow-x-auto">
            <MathFormula
              displayMode
              tex="Z_1 = \sqrt{-2\ln U_1}\cos(2\pi U_2), \qquad \hat{\theta}_{\text{AV}} = \frac{1}{2}\left(g(Z) + g(-Z)\right)"
            />
          </div>
        </InteractiveCard>
      </div>

      {/* Empirical Historical Diagnostics Table */}
      <InteractiveCard className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              {ticker} Historical Log-Return Diagnostics ({diagnostics.sampleCount} observations)
            </h3>
            <p className="text-xs text-slate-400">
              Empirical moments from trailing 1-year daily closing prices used for MLE calibration
            </p>
          </div>
          <div className="font-mono text-xs text-slate-400">
            Simulation runtime: {simulation.executionTimeMs.toFixed(1)} ms
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Daily Mean Log Return</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {(diagnostics.dailyMeanLogReturn * 100).toFixed(4)}%
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Daily Volatility</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {(diagnostics.dailyStdDev * 100).toFixed(4)}%
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Annualized Drift (μ̂)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-blue-300 tabular-nums">
              {(diagnostics.annualizedDrift * 100).toFixed(2)}%
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Annualized Volatility (σ̂)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-violet-300 tabular-nums">
              {(diagnostics.annualizedVolatility * 100).toFixed(2)}%
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Historical Sharpe Ratio</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {diagnostics.sharpeRatio.toFixed(2)}
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Max Trailing Drawdown</div>
            <div className="mt-1 font-mono text-sm font-semibold text-red-400 tabular-nums">
              -{(diagnostics.maxDrawdown * 100).toFixed(2)}%
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Return Skewness</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {diagnostics.skewness.toFixed(3)}
            </div>
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <div className="text-xs text-slate-400">Excess Kurtosis (Gaussian = 0)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {diagnostics.excessKurtosis.toFixed(3)}
            </div>
          </div>
        </div>
      </InteractiveCard>
    </div>
  );
}
