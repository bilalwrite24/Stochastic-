import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { InteractiveCard } from './InteractiveCard';
import { MathFormula } from './MathFormula';
import {
  normalCDF,
  normalPDF,
  type HistoricalDiagnostics,
  type SimulationResult,
} from '../math/gbmEngine';
import { downloadRawPathsCsv, downloadSummaryCsv } from '../utils/csvDownload';
import { formatCurrencyPrice } from '../data/marketCatalog';

interface MathDerivationsViewProps {
  ticker: string;
  currency?: string;
  diagnostics: HistoricalDiagnostics;
  simulation: SimulationResult;
}

interface MathTopic {
  id: string;
  num: string;
  title: string;
  formulaTex: string;
  explanation: string;
  variables: string;
}

const MATH_TOPICS: MathTopic[] = [
  {
    id: 'gbm',
    num: '01',
    title: 'Geometric Brownian Motion (GBM)',
    formulaTex: 'dS_t = \\mu S_t\\,dt + \\sigma S_t\\,dW_t',
    explanation:
      'Models strictly positive asset prices whose proportional returns follow constant drift μ and diffusion volatility σ.',
    variables: 'S_t: asset price, μ: annualized drift, σ: volatility, dW_t: Wiener increment',
  },
  {
    id: 'wiener',
    num: '02',
    title: 'Brownian Motion / Wiener Process',
    formulaTex: 'W_0 = 0, \\quad W_{t+\\Delta t} - W_t \\sim \\mathcal{N}(0, \\Delta t), \\quad \\mathrm{Var}(W_t) = t',
    explanation:
      'Continuous-time stochastic process with independent Gaussian increments whose variance scales linearly with time Δt (std dev √Δt).',
    variables: 'W_t: standard Brownian path, Δt: time step in years, Z ~ N(0,1): ΔW_t = √Δt·Z',
  },
  {
    id: 'sde',
    num: '03',
    title: 'Stochastic Differential Equations (SDEs)',
    formulaTex: 'dX_t = a(X_t, t)\\,dt + b(X_t, t)\\,dW_t',
    explanation:
      'Differential equations combining deterministic drift a(X_t, t)dt and stochastic noise b(X_t, t)dW_t integrated in the Itô sense.',
    variables: 'a(X_t,t): drift coefficient, b(X_t,t): diffusion coefficient',
  },
  {
    id: 'ito',
    num: '04',
    title: "Itô's Lemma & Exact Discretization",
    formulaTex: 'df = \\left(\\frac{\\partial f}{\\partial t} + \\mu S \\frac{\\partial f}{\\partial S} + \\frac{1}{2}\\sigma^2 S^2 \\frac{\\partial^2 f}{\\partial S^2}\\right)dt + \\sigma S \\frac{\\partial f}{\\partial S}\\,dW_t',
    explanation:
      'Because (dW_t)² = dt in quadratic variation, applying f(S)=ln(S) creates the essential -½σ² convexity correction in the closed-form solution.',
    variables: 'S_{t+Δt} = S_t · exp((μ - ½σ²)Δt + σ√Δt·Z)',
  },
  {
    id: 'mc',
    num: '05',
    title: 'Monte Carlo Simulation & Variance Reduction',
    formulaTex: '\\hat{\\theta}_N = \\frac{1}{N}\\sum_{i=1}^{N} g\\!\\left(S_T^{(i)}\\right), \\qquad \\mathrm{SE}(\\hat{\\theta}_N) = \\frac{s_g}{\\sqrt{N}}',
    explanation:
      'Approximates expectations by simulating N independent (or antithetic Z / -Z) sample trajectories; estimator error decays at O(1/√N).',
    variables: 'N: number of paths, SE: standard error, θ_AV: ½(g(Z)+g(-Z))',
  },
  {
    id: 'dist',
    num: '06',
    title: 'Probability Distributions (Normal vs. Log-Normal)',
    formulaTex: '\\ln\\!\\left(\\frac{S_T}{S_0}\\right) \\sim \\mathcal{N}\\!\\left((\\mu - \\tfrac{1}{2}\\sigma^2)T,\\; \\sigma^2 T\\right)',
    explanation:
      'Log-returns are Gaussian, while future asset prices S_T are right-skewed Log-Normal (bounded below at zero, unbounded upside).',
    variables: 'Median = S_0·exp((μ - ½σ²)T) < Mean = S_0·exp(μT)',
  },
  {
    id: 'expected',
    num: '07',
    title: 'Expected Value (Analytical vs. Median)',
    formulaTex: '\\mathbb{E}[S_T] = S_0 e^{\\mu T}, \\qquad \\mathrm{Med}[S_T] = S_0 e^{(\\mu - \\frac{1}{2}\\sigma^2)T}',
    explanation:
      'Due to Jensen’s inequality on exp(·), the arithmetic mean E[S_T] always exceeds the median compound path whenever σ > 0.',
    variables: 'T = HorizonDays / 252',
  },
  {
    id: 'variance',
    num: '08',
    title: 'Variance & Standard Deviation',
    formulaTex: '\\mathrm{Var}(S_T) = S_0^2 e^{2\\mu T}\\!\\left(e^{\\sigma^2 T} - 1\\right), \\qquad \\hat{\\sigma}_{\\text{ann}} = s_r\\sqrt{252}',
    explanation:
      'Measures dispersion of daily log-returns and scales with √T for diffusion processes.',
    variables: 's_r: sample daily log-return std dev, σ_ann: annualized volatility',
  },
  {
    id: 'cov',
    num: '09',
    title: 'Covariance & Correlation',
    formulaTex: '\\mathrm{Cov}(R_i, R_j) = \\frac{1}{n-1}\\sum_{t=1}^{n}(r_{i,t}-\\bar{r}_i)(r_{j,t}-\\bar{r}_j), \\quad \\rho_{ij} = \\frac{\\mathrm{Cov}(R_i,R_j)}{\\sigma_i \\sigma_j}',
    explanation:
      'Quantifies linear co-movement between assets; correlations strictly less than +1 enable diversification risk reduction.',
    variables: 'ρ ∈ [-1, +1]: Pearson correlation coefficient',
  },
  {
    id: 'markowitz',
    num: '10',
    title: 'Markowitz Portfolio Optimization',
    formulaTex: '\\min_{w \\ge 0,\\; \\sum w_i = 1} \\frac{1}{2} w^\\top \\Sigma w - \\gamma\\, w^\\top \\mu',
    explanation:
      'Balances expected portfolio return wᵀμ against variance wᵀΣw across the long-only probability simplex to trace the Efficient Frontier.',
    variables: 'w: asset weights, Σ: annualized covariance matrix, γ: risk appetite',
  },
  {
    id: 'var',
    num: '11',
    title: 'Value at Risk (VaR)',
    formulaTex: 'P\\!\\left(L \\ge \\mathrm{VaR}_\\alpha\\right) = 1 - \\alpha, \\qquad \\mathrm{VaR}_\\alpha = \\max\\!\\left(0,\\; S_0 - Q_{1-\\alpha}(S_T)\\right)',
    explanation:
      'Loss threshold at confidence level α (e.g., 95% or 99%) over the horizon, capturing normal downside bounds.',
    variables: 'α: confidence (0.95 or 0.99), Q_{1-α}: lower empirical quantile',
  },
  {
    id: 'cvar',
    num: '12',
    title: 'Conditional Value at Risk (CVaR / Expected Shortfall)',
    formulaTex: '\\mathrm{CVaR}_\\alpha = \\mathbb{E}\\!\\left[L \\mid L \\ge \\mathrm{VaR}_\\alpha\\right] = \\frac{1}{1-\\alpha}\\int_0^{1-\\alpha} \\mathrm{VaR}_{1-u}\\,du',
    explanation:
      'Coherent tail-risk measure giving the average loss inside the worst (1−α) tail scenarios—always ≥ VaR_α.',
    variables: 'Tail sample average over worst 5% (α=0.95) or 1% (α=0.99)',
  },
];

export function MathDerivationsView({
  ticker,
  currency = 'USD',
  diagnostics,
  simulation,
}: MathDerivationsViewProps) {
  const [selectedId, setSelectedId] = useState<string>('gbm');
  const [labS0, setLabS0] = useState<number>(Math.round(simulation.config.s0));
  const [labMu, setLabMu] = useState<number>(0.12);
  const [labSigma, setLabSigma] = useState<number>(0.26);
  const [labDays, setLabDays] = useState<number>(252);
  const [labRho, setLabRho] = useState<number>(0.35);

  const activeTopic = MATH_TOPICS.find((t) => t.id === selectedId) ?? MATH_TOPICS[0];

  const calc = useMemo(() => {
    const T = labDays / 252;
    const volSqrtT = labSigma * Math.sqrt(T);
    const itoLogDrift = (labMu - 0.5 * labSigma * labSigma) * T;
    const expMean = labS0 * Math.exp(labMu * T);
    const medPrice = labS0 * Math.exp(itoLogDrift);
    const varPrice = labS0 * labS0 * Math.exp(2 * labMu * T) * (Math.exp(labSigma * labSigma * T) - 1);
    const stdPrice = Math.sqrt(Math.max(0, varPrice));
    const p5Price = labS0 * Math.exp(itoLogDrift - 1.6448536 * volSqrtT);
    const var95Loss = Math.max(0, labS0 - p5Price);
    const zProfit = itoLogDrift / Math.max(1e-6, volSqrtT);
    const probProfit = normalCDF(zProfit);
    // Two-asset equal weight volatility with labRho and second asset sigma2 = 0.22
    const sig2 = 0.22;
    const portVar = 0.25 * labSigma * labSigma + 0.25 * sig2 * sig2 + 0.5 * labRho * labSigma * sig2;
    const portVol = Math.sqrt(Math.max(0, portVar));
    // Parametric Gaussian CVaR multiplier: phi(z_alpha)/(1 - alpha)
    const esMult = normalPDF(1.6448536) / 0.05; // ~2.0627
    const cvarApprox = Math.max(var95Loss, labS0 * (esMult * labSigma * Math.sqrt(T) - labMu * T) * 0.45);
    return {
      T,
      itoLogDrift,
      expMean,
      medPrice,
      stdPrice,
      p5Price,
      var95Loss,
      cvarApprox,
      probProfit,
      portVol,
    };
  }, [labS0, labMu, labSigma, labDays, labRho]);

  return (
    <div className="space-y-6">
      {/* Header Row with CSV Exports */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Quantitative Mathematics Lab &amp; Historical Calibration
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Interactive stochastic derivations, worked numerical calculators across 12 topics, and MLE diagnostics for {ticker}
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

      {/* Interactive 12-Topic Explorer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Topic Selector List */}
        <InteractiveCard className="p-3 lg:col-span-4 space-y-1">
          <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
            12 Quantitative Finance Modules
          </div>
          {MATH_TOPICS.map((topic) => (
            <button
              key={topic.id}
              type="button"
              onClick={() => setSelectedId(topic.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                topic.id === activeTopic.id
                  ? 'border border-blue-500/40 bg-blue-500/15 text-white'
                  : 'border border-transparent text-slate-300 hover:bg-white/[0.04]'
              }`}
            >
              <span className="font-mono text-[11px] text-blue-400">{topic.num}</span>
              <span className="truncate font-medium">{topic.title}</span>
            </button>
          ))}
        </InteractiveCard>

        {/* Active Topic Lesson + Interactive Parameter Calculator */}
        <div className="space-y-6 lg:col-span-8">
          <InteractiveCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs text-blue-300">Topic {activeTopic.num} / 12</div>
              <button
                type="button"
                onClick={() => {
                  setLabS0(Math.round(simulation.config.s0));
                  setLabMu(Number(diagnostics.annualizedDrift.toFixed(3)));
                  setLabSigma(Number(diagnostics.annualizedVolatility.toFixed(3)));
                  setLabDays(simulation.config.horizonDays);
                }}
                className="rounded-md border border-white/[0.1] px-2.5 py-1 text-[11px] text-slate-300 hover:border-blue-400/40 hover:text-white"
              >
                Sync {ticker} Live Parameters
              </button>
            </div>

            <h3 className="font-display text-lg font-semibold text-white">
              {activeTopic.title}
            </h3>

            <p className="text-xs leading-relaxed text-slate-300">{activeTopic.explanation}</p>

            <div className="rounded-lg bg-[#060A13]/90 px-4 py-3 overflow-x-auto">
              <MathFormula displayMode tex={activeTopic.formulaTex} />
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 font-mono text-[11px] text-slate-300">
              Variables: {activeTopic.variables}
            </div>
          </InteractiveCard>

          {/* Interactive Sliders + Live Worked Calculation */}
          <InteractiveCard className="p-5 space-y-4">
            <h4 className="font-display text-sm font-semibold text-white">
              Interactive Parameter Playground &amp; Worked Example
            </h4>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <label htmlFor="ml-s0" className="text-slate-300">Spot Price S₀</label>
                  <span className="font-mono text-white">{formatCurrencyPrice(labS0, currency)}</span>
                </div>
                <input
                  id="ml-s0"
                  type="range"
                  min={20}
                  max={1000}
                  step={5}
                  value={Math.min(1000, Math.max(20, labS0))}
                  onChange={(e) => setLabS0(Number(e.target.value))}
                  className="quant-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <label htmlFor="ml-mu" className="text-slate-300">Drift μ</label>
                  <span className="font-mono text-blue-300">{(labMu * 100).toFixed(1)}%</span>
                </div>
                <input
                  id="ml-mu"
                  type="range"
                  min={-0.3}
                  max={0.5}
                  step={0.01}
                  value={labMu}
                  onChange={(e) => setLabMu(Number(e.target.value))}
                  className="quant-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <label htmlFor="ml-sig" className="text-slate-300">Volatility σ</label>
                  <span className="font-mono text-violet-300">{(labSigma * 100).toFixed(1)}%</span>
                </div>
                <input
                  id="ml-sig"
                  type="range"
                  min={0.05}
                  max={0.8}
                  step={0.01}
                  value={labSigma}
                  onChange={(e) => setLabSigma(Number(e.target.value))}
                  className="quant-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <label htmlFor="ml-days" className="text-slate-300">Horizon (Days)</label>
                  <span className="font-mono text-white">{labDays}d (T={calc.T.toFixed(2)}y)</span>
                </div>
                <input
                  id="ml-days"
                  type="range"
                  min={21}
                  max={504}
                  step={21}
                  value={labDays}
                  onChange={(e) => setLabDays(Number(e.target.value))}
                  className="quant-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <label htmlFor="ml-rho" className="text-slate-300">Pair Correlation ρ</label>
                  <span className="font-mono text-emerald-300">{labRho.toFixed(2)}</span>
                </div>
                <input
                  id="ml-rho"
                  type="range"
                  min={-0.9}
                  max={0.95}
                  step={0.05}
                  value={labRho}
                  onChange={(e) => setLabRho(Number(e.target.value))}
                  className="quant-slider w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-3 font-mono text-xs tabular-nums">
              <div>
                <div className="font-sans text-slate-400">Itô Log Drift (μ − ½σ²)T</div>
                <div className="mt-0.5 text-sm font-semibold text-white">
                  {(calc.itoLogDrift * 100).toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">Expected E[S_T] / Median</div>
                <div className="mt-0.5 text-sm font-semibold text-blue-300">
                  {formatCurrencyPrice(calc.expMean, currency)} / {formatCurrencyPrice(calc.medPrice, currency)}
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">Log-Normal Std Dev</div>
                <div className="mt-0.5 text-sm font-semibold text-violet-300">
                  {formatCurrencyPrice(calc.stdPrice, currency)}
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">Analytical 95% VaR Loss</div>
                <div className="mt-0.5 text-sm font-semibold text-red-400">
                  -{formatCurrencyPrice(calc.var95Loss, currency)} (P5: {formatCurrencyPrice(calc.p5Price, currency)})
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">P(S_T &gt; S₀)</div>
                <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                  {(calc.probProfit * 100).toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">50/50 Portfolio σ (vs 22% asset)</div>
                <div className="mt-0.5 text-sm font-semibold text-amber-300">
                  {(calc.portVol * 100).toFixed(2)}%
                </div>
              </div>
            </div>
          </InteractiveCard>
        </div>
      </div>

      {/* Empirical Historical Diagnostics Table */}
      <InteractiveCard className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              {ticker} Historical Log-Return Diagnostics ({diagnostics.sampleCount} observations)
            </h3>
            <p className="text-xs text-slate-400">
              Empirical moments from trailing daily closing prices used for MLE calibration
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
