import { useState } from 'react';
import type { SimulationResult } from '../math/gbmEngine';

interface DistributionChartProps {
  simulation: SimulationResult;
  currency?: string;
}

export function DistributionChart({ simulation, currency = 'USD' }: DistributionChartProps) {
  const sym = currency === 'USD' ? '$' : `${currency} `;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { histogram, config, empirical } = simulation;

  const width = 680;
  const height = 290;
  const padLeft = 52;
  const padRight = 28;
  const padTop = 26;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const minX = histogram[0]?.x0 ?? config.s0 * 0.5;
  const maxX = histogram[histogram.length - 1]?.x1 ?? config.s0 * 1.5;
  const maxDensity = Math.max(
    1e-9,
    ...histogram.map((b) => Math.max(b.empiricalDensity, b.theoreticalDensity))
  ) * 1.12;

  const xToPx = (val: number) =>
    padLeft + ((val - minX) / Math.max(1e-6, maxX - minX)) * plotW;
  const yToPx = (density: number) =>
    padTop + plotH - (density / maxDensity) * plotH;

  // Theoretical Log-Normal PDF smooth SVG path
  const pdfPath = histogram
    .map((bin, idx) => {
      const x = xToPx(bin.midpoint);
      const y = yToPx(bin.theoreticalDensity);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');

  const s0X = xToPx(config.s0);
  const p5X = xToPx(empirical.p5);
  const meanX = xToPx(empirical.mean);

  const p5NearS0 = Math.abs(s0X - p5X) < 64;
  const meanNearS0 = Math.abs(meanX - s0X) < 68;
  const meanNearP5 = Math.abs(meanX - p5X) < 68;

  const hoveredBin = hoveredIdx !== null ? histogram[hoveredIdx] : null;

  return (
    <div className="relative flex flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Terminal Price Density vs. Theoretical Log-Normal PDF
          </h3>
          <p className="text-xs text-slate-400">
            Empirical Monte Carlo histogram overlaid with exact analytical log-normal density at T ={' '}
            {config.horizonDays}d
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-500/60" />
            MC Histogram
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-violet-400" />
            Analytical PDF
          </span>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none overflow-visible"
          role="img"
          aria-label="Terminal price distribution histogram and theoretical log-normal curve"
        >
          {/* Y-axis grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + plotH * (1 - t);
            return (
              <line
                key={t}
                x1={padLeft}
                x2={padLeft + plotW}
                y1={y}
                y2={y}
                stroke="rgba(148, 163, 184, 0.08)"
                strokeWidth="1"
              />
            );
          })}

          {/* Histogram bars */}
          {histogram.map((bin, idx) => {
            const x0 = xToPx(bin.x0);
            const x1 = xToPx(bin.x1);
            const barW = Math.max(2, x1 - x0 - 2);
            const yTop = yToPx(bin.empiricalDensity);
            const barH = Math.max(0, padTop + plotH - yTop);
            const isBelowVaR = bin.midpoint <= empirical.p5;
            const isHovered = hoveredIdx === idx;

            return (
              <rect
                key={idx}
                x={x0 + 1}
                y={yTop}
                width={barW}
                height={barH}
                rx={2}
                fill={
                  isHovered
                    ? '#60A5FA'
                    : isBelowVaR
                    ? 'rgba(239, 68, 68, 0.55)'
                    : 'rgba(59, 130, 246, 0.45)'
                }
                stroke={
                  isHovered
                    ? '#93C5FD'
                    : isBelowVaR
                    ? 'rgba(239, 68, 68, 0.8)'
                    : 'rgba(59, 130, 246, 0.7)'
                }
                strokeWidth={0.8}
                className="transition-colors duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}

          {/* Theoretical Log-Normal PDF Curve */}
          <path
            d={pdfPath}
            fill="none"
            stroke="#A78BFA"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none"
          />

          {/* Reference Lines: VaR 95% (P5), S0, Mean */}
          {p5X >= padLeft && p5X <= padLeft + plotW && (
            <g className="pointer-events-none">
              <line
                x1={p5X}
                x2={p5X}
                y1={padTop}
                y2={padTop + plotH}
                stroke="#EF4444"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />
              <text
                x={p5NearS0 ? p5X - 4 : p5X}
                y={padTop - 8}
                textAnchor={p5NearS0 ? 'end' : 'middle'}
                className="fill-red-400 font-mono text-[10px]"
              >
                P5 ({sym}{empirical.p5.toFixed(0)})
              </text>
            </g>
          )}

          {s0X >= padLeft && s0X <= padLeft + plotW && (
            <g className="pointer-events-none">
              <line
                x1={s0X}
                x2={s0X}
                y1={padTop}
                y2={padTop + plotH}
                stroke="#94A3B8"
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
              <text
                x={p5NearS0 ? s0X + 4 : s0X}
                y={padTop - 8}
                textAnchor={p5NearS0 ? 'start' : 'middle'}
                className="fill-slate-300 font-mono text-[10px]"
              >
                S0 ({sym}{config.s0.toFixed(0)})
              </text>
            </g>
          )}

          {meanX >= padLeft && meanX <= padLeft + plotW && (
            <g className="pointer-events-none">
              <line
                x1={meanX}
                x2={meanX}
                y1={padTop}
                y2={padTop + plotH}
                stroke="#10B981"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />
              <text
                x={meanNearS0 ? (meanX >= s0X ? meanX + 5 : meanX - 5) : meanX}
                y={meanNearS0 || meanNearP5 ? padTop + 14 : padTop - 8}
                textAnchor={meanNearS0 ? (meanX >= s0X ? 'start' : 'end') : 'middle'}
                style={{ paintOrder: 'stroke', stroke: '#0B1222', strokeWidth: 4, strokeLinejoin: 'round' }}
                className="fill-emerald-400 font-mono text-[10px]"
              >
                Mean ({sym}{empirical.mean.toFixed(0)})
              </text>
            </g>
          )}

          {/* X-axis ticks */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const val = minX + frac * (maxX - minX);
            const x = xToPx(val);
            const anchor = frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle';
            return (
              <text
                key={frac}
                x={x}
                y={padTop + plotH + 18}
                textAnchor={anchor}
                className="fill-slate-400 font-mono text-[10px]"
              >
                {sym}{val.toFixed(0)}
              </text>
            );
          })}
        </svg>

        {hoveredBin && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#060A13]/90 px-3.5 py-2 font-mono text-xs text-slate-200 tabular-nums">
            <span>
              Range: {sym}{hoveredBin.x0.toFixed(2)} – {sym}{hoveredBin.x1.toFixed(2)}
            </span>
            <span>
              Paths: {hoveredBin.count} ({((hoveredBin.count / config.numPaths) * 100).toFixed(2)}%)
            </span>
            <span className="text-violet-300">
              PDF Match: {hoveredBin.empiricalDensity.toFixed(4)} vs {hoveredBin.theoreticalDensity.toFixed(4)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
