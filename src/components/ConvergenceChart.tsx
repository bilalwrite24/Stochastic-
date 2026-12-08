import type { SimulationResult } from '../math/gbmEngine';

interface ConvergenceChartProps {
  simulation: SimulationResult;
  currency?: string;
}

export function ConvergenceChart({ simulation, currency = 'USD' }: ConvergenceChartProps) {
  const sym = currency === 'USD' ? '$' : `${currency} `;
  const { convergence, theoretical } = simulation;
  const width = 680;
  const height = 250;
  const padLeft = 60;
  const padRight = 34;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  if (convergence.length < 2) return null;

  const minN = convergence[0].n;
  const maxN = convergence[convergence.length - 1].n;
  let minY = theoretical.expectedPrice;
  let maxY = theoretical.expectedPrice;

  for (const pt of convergence) {
    if (pt.ciLower < minY) minY = pt.ciLower;
    if (pt.ciUpper > maxY) maxY = pt.ciUpper;
  }
  const span = Math.max(1, maxY - minY);
  minY -= span * 0.12;
  maxY += span * 0.12;

  const xToPx = (n: number) =>
    padLeft + ((n - minN) / Math.max(1, maxN - minN)) * plotW;
  const yToPx = (val: number) =>
    padTop + plotH * (1 - (val - minY) / Math.max(1e-6, maxY - minY));

  const meanPath = convergence
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xToPx(pt.n).toFixed(1)} ${yToPx(pt.runningMean).toFixed(1)}`)
    .join(' ');

  const upperPts = convergence
    .map((pt) => `${xToPx(pt.n).toFixed(1)},${yToPx(pt.ciUpper).toFixed(1)}`)
    .join(' ');
  const lowerPts = [...convergence]
    .reverse()
    .map((pt) => `${xToPx(pt.n).toFixed(1)},${yToPx(pt.ciLower).toFixed(1)}`)
    .join(' ');

  const exactY = yToPx(theoretical.expectedPrice);

  return (
    <div className="flex flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Monte Carlo Convergence &amp; Standard Error Envelope
          </h3>
          <p className="text-xs text-slate-400">
            Running estimator with 95% confidence band converging toward exact{' '}
            <span className="font-mono text-violet-300">
              E[S_T] = {sym}{theoretical.expectedPrice.toFixed(2)}
            </span>{' '}
            at rate O(1/√N)
          </p>
        </div>
        <div className="font-mono text-xs text-slate-300 tabular-nums">
          SE = ±{sym}{simulation.empirical.standardError.toFixed(2)}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="Monte Carlo convergence plot showing standard error narrowing with sample size"
      >
        {[0, 0.5, 1].map((t) => {
          const val = minY + t * (maxY - minY);
          const y = yToPx(val);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={padLeft + plotW}
                y1={y}
                y2={y}
                stroke="rgba(148, 163, 184, 0.08)"
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {sym}{val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* 95% Confidence Envelope */}
        <polygon
          points={`${upperPts} ${lowerPts}`}
          fill="rgba(59, 130, 246, 0.14)"
        />

        {/* Exact Analytical E[S_T] */}
        <line
          x1={padLeft}
          x2={padLeft + plotW}
          y1={exactY}
          y2={exactY}
          stroke="#A78BFA"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />

        {/* Running Monte Carlo Mean */}
        <path
          d={meanPath}
          fill="none"
          stroke="#38BDF8"
          strokeWidth={2}
          strokeLinecap="round"
        />

        {/* X-axis ticks */}
        {[0, 0.5, 1].map((frac) => {
          const n = Math.round(minN + frac * (maxN - minN));
          const anchor = frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle';
          return (
            <text
              key={frac}
              x={xToPx(n)}
              y={padTop + plotH + 18}
              textAnchor={anchor}
              className="fill-slate-400 font-mono text-[10px]"
            >
              N={n.toLocaleString()}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
