import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Download, Pause, Play, RotateCcw } from 'lucide-react';
import type { PricePoint } from '../data/marketCatalog';
import type { SimulationResult } from '../math/gbmEngine';
import { downloadRawPathsCsv } from '../utils/csvDownload';

interface GbmFanChartProps {
  ticker: string;
  currency: string;
  historicalPrices: PricePoint[];
  simulation: SimulationResult;
}

interface HoverInfo {
  xPct: number;
  yPx: number;
  isHistorical: boolean;
  label: string;
  historicalClose?: number;
  day?: number;
  p5?: number;
  p25?: number;
  p50?: number;
  mean?: number;
  theoreticalMean?: number;
  p75?: number;
  p95?: number;
}

export function GbmFanChart({
  ticker,
  currency,
  historicalPrices,
  simulation,
}: GbmFanChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const [visiblePathCount, setVisiblePathCount] = useState<number>(100);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [replayNonce, setReplayNonce] = useState<number>(0);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);

  // Store animation state in refs to keep 60fps Canvas loop free of React re-renders
  const progressRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(true);
  isPlayingRef.current = isPlaying;

  // Use last 60 trading days for clean historical context before t = 0
  const recentHistory = useMemo(() => {
    const sliceLen = Math.min(60, historicalPrices.length);
    return historicalPrices.slice(historicalPrices.length - sliceLen);
  }, [historicalPrices]);

  // Compute unified Y-axis bounds across historical tail + P5..P95 + visible sample paths
  const bounds = useMemo(() => {
    let minY = Infinity;
    let maxY = -Infinity;

    for (const pt of recentHistory) {
      if (pt.close < minY) minY = pt.close;
      if (pt.close > maxY) maxY = pt.close;
    }
    for (const step of simulation.percentileSeries) {
      if (step.p5 < minY) minY = step.p5;
      if (step.p95 > maxY) maxY = step.p95;
      if (step.theoreticalMean > maxY) maxY = step.theoreticalMean;
    }

    const pathsToCheck = Math.min(visiblePathCount, simulation.samplePaths.length);
    for (let p = 0; p < pathsToCheck; p++) {
      const path = simulation.samplePaths[p];
      for (let d = 0; d < path.length; d += Math.max(1, Math.floor(path.length / 40))) {
        if (path[d] < minY) minY = path[d];
        if (path[d] > maxY) maxY = path[d];
      }
      const last = path[path.length - 1];
      if (last < minY) minY = last;
      if (last > maxY) maxY = last;
    }

    const span = Math.max(1, maxY - minY);
    return {
      minY: Math.max(0, minY - span * 0.08),
      maxY: maxY + span * 0.08,
    };
  }, [recentHistory, simulation, visiblePathCount]);

  // Reset animation progress when simulation changes or Replay is clicked
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    progressRef.current = prefersReduced ? 1 : 0;
    setIsPlaying(!prefersReduced);
  }, [simulation, replayNonce]);

  // Canvas 60fps progressive drawing loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dtMs = Math.min(50, now - lastTs);
      lastTs = now;

      if (isPlayingRef.current && progressRef.current < 1) {
        progressRef.current = Math.min(1, progressRef.current + dtMs / 1050);
        if (progressRef.current >= 1) {
          setIsPlaying(false);
        }
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progressRef.current})`;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const padLeft = 64;
      const padRight = 22;
      const padTop = 20;
      const padBottom = 34;
      const plotW = Math.max(100, width - padLeft - padRight);
      const plotH = Math.max(100, height - padTop - padBottom);

      const histLen = Math.max(1, recentHistory.length - 1);
      const futLen = Math.max(1, simulation.config.horizonDays);
      // Allocate 26% of width to trailing historical window, 74% to Monte Carlo horizon
      const histFrac = 0.25;
      const splitX = padLeft + plotW * histFrac;
      const futW = plotW * (1 - histFrac);
      const histW = plotW * histFrac;

      const yToPx = (val: number) => {
        const norm = (val - bounds.minY) / Math.max(1e-6, bounds.maxY - bounds.minY);
        return padTop + plotH * (1 - norm);
      };

      // 1. Horizontal grid lines + Y-axis labels
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const gridTicks = 5;
      for (let i = 0; i <= gridTicks; i++) {
        const frac = i / gridTicks;
        const val = bounds.minY + frac * (bounds.maxY - bounds.minY);
        const y = yToPx(val);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        const ccyPrefix = currency === 'USD' ? '$' : `${currency} `;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.fillText(`${ccyPrefix}${val.toFixed(val >= 1000 ? 0 : 2)}`, padLeft - 8, y);
      }

      // 2. Vertical "Today (t=0)" divider
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(splitX, padTop);
      ctx.lineTo(splitX, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. Historical price line + subtle fill
      if (recentHistory.length > 1) {
        ctx.beginPath();
        recentHistory.forEach((pt, idx) => {
          const x = padLeft + (idx / histLen) * histW;
          const y = yToPx(pt.close);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = '#60A5FA';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Area under history
        ctx.lineTo(splitX, padTop + plotH);
        ctx.lineTo(padLeft, padTop + plotH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
        grad.addColorStop(0, 'rgba(59, 130, 246, 0.16)');
        grad.addColorStop(1, 'rgba(59, 130, 246, 0.0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Current progress horizon step
      const series = simulation.percentileSeries;
      const maxVisibleDay = Math.max(1, Math.round(progressRef.current * futLen));
      const dayStride = Math.max(1, Math.floor(futLen / 90));

      // 4. Shaded Confidence Cones (P5-P95 outer, P25-P75 inner)
      if (maxVisibleDay >= 1) {
        // Outer P5..P95 cone
        ctx.beginPath();
        for (let d = 0; d <= maxVisibleDay; d += dayStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(series[d].p95);
          if (d === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (maxVisibleDay % dayStride !== 0) {
          ctx.lineTo(splitX + (maxVisibleDay / futLen) * futW, yToPx(series[maxVisibleDay].p95));
        }
        for (let d = maxVisibleDay; d >= 0; d -= dayStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(series[d].p5);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
        ctx.fill();

        // Inner P25..P75 cone
        ctx.beginPath();
        for (let d = 0; d <= maxVisibleDay; d += dayStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(series[d].p75);
          if (d === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (maxVisibleDay % dayStride !== 0) {
          ctx.lineTo(splitX + (maxVisibleDay / futLen) * futW, yToPx(series[maxVisibleDay].p75));
        }
        for (let d = maxVisibleDay; d >= 0; d -= dayStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(series[d].p25);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(139, 92, 246, 0.13)';
        ctx.fill();
      }

      // 5. Monte Carlo sample paths (color-coded by terminal/current vs S0)
      const s0 = simulation.config.s0;
      const pathsToDraw = Math.min(visiblePathCount, simulation.samplePaths.length);
      const pathStride = Math.max(1, Math.floor(futLen / 64));
      ctx.lineWidth = 1;

      for (let p = 0; p < pathsToDraw; p++) {
        const path = simulation.samplePaths[p];
        const endPrice = path[maxVisibleDay];
        const isPositive = endPrice >= s0;
        ctx.strokeStyle = isPositive
          ? 'rgba(16, 185, 129, 0.16)'
          : 'rgba(239, 68, 68, 0.16)';

        ctx.beginPath();
        for (let d = 0; d <= maxVisibleDay; d += pathStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(path[d]);
          if (d === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (maxVisibleDay % pathStride !== 0) {
          ctx.lineTo(splitX + (maxVisibleDay / futLen) * futW, yToPx(path[maxVisibleDay]));
        }
        ctx.stroke();
      }

      // 6. P95 & P5 crisp boundary lines
      const drawSeriesLine = (
        accessor: (idx: number) => number,
        color: string,
        lineW: number,
        dashed: number[] = []
      ) => {
        ctx.beginPath();
        for (let d = 0; d <= maxVisibleDay; d += dayStride) {
          const x = splitX + (d / futLen) * futW;
          const y = yToPx(accessor(d));
          if (d === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (maxVisibleDay % dayStride !== 0) {
          ctx.lineTo(splitX + (maxVisibleDay / futLen) * futW, yToPx(accessor(maxVisibleDay)));
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        ctx.setLineDash(dashed);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      drawSeriesLine((d) => series[d].p95, 'rgba(16, 185, 129, 0.65)', 1.25, [3, 3]);
      drawSeriesLine((d) => series[d].p5, 'rgba(239, 68, 68, 0.65)', 1.25, [3, 3]);
      drawSeriesLine((d) => series[d].theoreticalMean, '#A78BFA', 1.75, [6, 4]);
      drawSeriesLine((d) => series[d].p50, '#F8FAFC', 2.25);

      // Anchor dot at t = 0
      const s0Y = yToPx(s0);
      ctx.fillStyle = '#3B82F6';
      ctx.beginPath();
      ctx.arc(splitX, s0Y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 7. X-axis labels
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const xAxisY = padTop + plotH + 10;
      if (recentHistory.length > 0) {
        ctx.fillText(`-${recentHistory.length - 1}d`, padLeft + 14, xAxisY);
      }
      ctx.fillStyle = '#93C5FD';
      ctx.fillText('t = 0', splitX, xAxisY);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      const midDay = Math.round(futLen / 2);
      ctx.fillText(`+${midDay}d`, splitX + futW * 0.5, xAxisY);
      ctx.fillText(`+${futLen}d`, splitX + futW - 14, xAxisY);

      ctx.restore();

      if (isPlayingRef.current && progressRef.current < 1) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    const onResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(drawFrame);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [recentHistory, simulation, bounds, visiblePathCount, replayNonce, isPlaying]);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const padLeft = 64;
    const padRight = 22;
    const plotW = Math.max(100, rect.width - padLeft - padRight);
    const histFrac = 0.25;
    const splitX = padLeft + plotW * histFrac;
    const histW = plotW * histFrac;
    const futW = plotW * (1 - histFrac);

    if (x < padLeft || x > rect.width - padRight) {
      setHoverInfo(null);
      return;
    }

    if (x < splitX && recentHistory.length > 0) {
      const ratio = Math.max(0, Math.min(1, (x - padLeft) / histW));
      const idx = Math.min(
        recentHistory.length - 1,
        Math.round(ratio * (recentHistory.length - 1))
      );
      const pt = recentHistory[idx];
      setHoverInfo({
        xPct: (x / rect.width) * 100,
        yPx: y,
        isHistorical: true,
        label: pt.date,
        historicalClose: pt.close,
      });
      return;
    }

    const futRatio = Math.max(0, Math.min(1, (x - splitX) / futW));
    const day = Math.min(
      simulation.config.horizonDays,
      Math.round(futRatio * simulation.config.horizonDays)
    );
    const step = simulation.percentileSeries[day];
    if (!step) return;

    setHoverInfo({
      xPct: (x / rect.width) * 100,
      yPx: y,
      isHistorical: false,
      label: `Day +${day} (${(step.tYears * 12).toFixed(1)} mo)`,
      day,
      p5: step.p5,
      p25: step.p25,
      p50: step.p50,
      mean: step.mean,
      theoreticalMean: step.theoreticalMean,
      p75: step.p75,
      p95: step.p95,
    });
  };

  return (
    <div className="flex flex-col">
      {/* Chart Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Monte Carlo GBM Trajectory Fan
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {ticker} ({currency}) · {simulation.config.numPaths.toLocaleString()} simulated paths ·{' '}
            {simulation.config.horizonDays} trading days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Visible sample path density selector */}
          <div
            role="group"
            aria-label="Rendered path density"
            className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5"
          >
            {[50, 100, 160].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setVisiblePathCount(count)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  visiblePathCount === count
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {count} paths
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              if (progressRef.current >= 1) {
                setReplayNonce((n) => n + 1);
              } else {
                setIsPlaying((p) => !p);
              }
            }}
            aria-label={isPlaying ? 'Pause path animation' : 'Play path animation'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => setReplayNonce((n) => n + 1)}
            aria-label="Replay path animation"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Replay</span>
          </button>
        </div>
      </div>

      {/* Progressive Animation Progress Bar */}
      <div className="h-0.5 w-full bg-white/[0.04] overflow-hidden">
        <div
          ref={progressBarRef}
          className="h-full w-full origin-left bg-gradient-to-r from-blue-500 to-violet-500"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverInfo(null)}
        className="relative h-[360px] w-full cursor-crosshair select-none sm:h-[410px]"
      >
        <canvas
          ref={canvasRef}
          data-testid="gbm-fan-canvas"
          aria-label={`Geometric Brownian Motion simulation chart for ${ticker}`}
          className="block h-full w-full"
        />

        {/* Interactive Crosshair & Tooltip */}
        {hoverInfo && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-4 bottom-8 w-px bg-slate-300/30"
              style={{ left: `${hoverInfo.xPct}%` }}
            />
            <div
              className="pointer-events-none absolute z-20 w-56 rounded-lg border border-white/15 bg-[#060A13]/95 p-3 text-xs shadow-xl backdrop-blur-md"
              style={{
                left: hoverInfo.xPct > 65 ? `calc(${hoverInfo.xPct}% - 236px)` : `calc(${hoverInfo.xPct}% + 12px)`,
                top: Math.max(16, Math.min(220, hoverInfo.yPx - 40)),
              }}
            >
              <div className="font-mono text-[11px] font-medium text-blue-300">
                {hoverInfo.label}
              </div>
              {hoverInfo.isHistorical ? (
                <div className="mt-1.5 flex items-center justify-between text-slate-200">
                  <span>Historical Close</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {currency === 'USD' ? '$' : `${currency} `}{hoverInfo.historicalClose?.toFixed(2)}
                  </span>
                </div>
              ) : (
                <div className="mt-2 space-y-1 font-mono text-[11px] tabular-nums">
                  <div className="flex justify-between text-emerald-400">
                    <span>95th Pct</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.p95?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>75th Pct</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.p75?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-white">
                    <span>Median (P50)</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.p50?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-violet-300">
                    <span>E[S_t] Analytical</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.theoreticalMean?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>25th Pct</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.p25?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-red-400">
                    <span>5th Pct</span>
                    <span>{currency === 'USD' ? '$' : `${currency} `}{hoverInfo.p5?.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Clean Legend Footer */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] px-5 py-2.5 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-blue-400" />
          Historical 60d
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-white" />
          Median (P50)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-violet-400" />
          Analytical E[S_t]
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-3 rounded-sm bg-blue-500/25 border border-blue-400/40" />
          P5–P95 &amp; P25–P75 Cones
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-emerald-400/75" />
          Bullish Paths
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-red-400/75" />
          Bearish Paths
        </span>

        <button
          type="button"
          onClick={() => downloadRawPathsCsv(simulation, ticker)}
          aria-label={`Download raw simulated paths CSV for ${ticker}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors hover:border-blue-400/60 hover:bg-blue-500/20 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Raw Paths CSV</span>
        </button>
      </div>
    </div>
  );
}
