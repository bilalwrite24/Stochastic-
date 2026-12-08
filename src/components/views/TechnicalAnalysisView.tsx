import { useMemo } from 'react';
import { Info } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import { computeTechnicalIndicators } from '../../math/technicalIndicators';
import { formatCurrencyPrice, type MarketDataset } from '../../data/marketCatalog';

interface TechnicalAnalysisViewProps {
  market: MarketDataset;
}

export function TechnicalAnalysisView({ market }: TechnicalAnalysisViewProps) {
  const report = useMemo(() => computeTechnicalIndicators(market.prices), [market.prices]);
  const latest = report.latest;

  const tail = useMemo(() => report.points.slice(-120), [report.points]);

  if (!latest || tail.length < 10) {
    return (
      <InteractiveCard className="p-6 text-center text-xs text-slate-300">
        Insufficient historical bars for {market.symbol} to compute technical overlays and oscillators.
      </InteractiveCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Technical Analysis &amp; Quantitative Oscillators — {market.symbol}
          </h2>
          <p className="text-xs text-slate-400">
            Trailing {tail.length} bars · {market.providerLabel} · Descriptive quantitative diagnostics
          </p>
        </div>
      </div>

      {/* Indicator Snapshot Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">RSI (14)</div>
          <div
            className={`mt-1 text-lg font-semibold ${
              (latest.rsi14 ?? 50) >= 70
                ? 'text-amber-400'
                : (latest.rsi14 ?? 50) <= 30
                ? 'text-emerald-400'
                : 'text-white'
            }`}
          >
            {latest.rsi14 !== null ? latest.rsi14.toFixed(1) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">30–70 neutral band</div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">MACD (12, 26, 9)</div>
          <div className="mt-1 text-lg font-semibold text-blue-300">
            {latest.macdLine !== null ? latest.macdLine.toFixed(2) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            Sig: {latest.macdSignal !== null ? latest.macdSignal.toFixed(2) : 'N/A'}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Bollinger %B (20, 2)</div>
          <div className="mt-1 text-lg font-semibold text-violet-300">
            {latest.bbPercentB !== null ? `${(latest.bbPercentB * 100).toFixed(1)}%` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            Mid: {latest.bbMiddle !== null ? latest.bbMiddle.toFixed(2) : 'N/A'}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">ATR (14)</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {latest.atr14 !== null ? formatCurrencyPrice(latest.atr14, market.currency) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            {latest.atr14 !== null ? `${((latest.atr14 / latest.close) * 100).toFixed(2)}% of spot` : 'Warmup'}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Stochastic (%K / %D)</div>
          <div className="mt-1 text-lg font-semibold text-cyan-300">
            {latest.stochK !== null ? latest.stochK.toFixed(1) : 'N/A'} /{' '}
            {latest.stochD !== null ? latest.stochD.toFixed(1) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">14-period oscillator</div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Relative Volume</div>
          <div className="mt-1 text-lg font-semibold text-emerald-400">
            {report.volumeDiagnostics.relativeVolume !== null
              ? `${report.volumeDiagnostics.relativeVolume.toFixed(2)}x`
              : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            Up-vol share: {report.volumeDiagnostics.upVolumeSharePct !== null ? `${report.volumeDiagnostics.upVolumeSharePct.toFixed(0)}%` : 'N/A'}
          </div>
        </InteractiveCard>
      </div>

      {/* Price + SMA20 + SMA50 + Bollinger Bands Chart */}
      <InteractiveCard className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Price Action with Bollinger Bands (20, 2) &amp; SMA(20) / SMA(50)
          </h3>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-white" /> Close
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-blue-400" /> SMA(20)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-amber-400" /> SMA(50)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3 rounded-sm bg-violet-500/25 border border-violet-400/50" /> Bollinger Envelope
            </span>
          </div>
        </div>

        <svg viewBox="0 0 760 250" className="h-auto w-full">
          {(() => {
            let minY = Infinity;
            let maxY = -Infinity;
            for (const p of tail) {
              minY = Math.min(minY, p.close, p.bbLower ?? p.close);
              maxY = Math.max(maxY, p.close, p.bbUpper ?? p.close);
            }
            const span = Math.max(1e-3, maxY - minY);
            minY -= span * 0.06;
            maxY += span * 0.06;
            const padL = 58;
            const padR = 16;
            const padT = 14;
            const plotH = 205;
            const xOf = (i: number) => padL + (i / Math.max(1, tail.length - 1)) * (760 - padL - padR);
            const yOf = (v: number) => padT + plotH * (1 - (v - minY) / (maxY - minY));

            const buildSeries = (acc: (p: (typeof tail)[0]) => number | null) => {
              let started = false;
              return tail
                .map((p, i) => {
                  const val = acc(p);
                  if (val === null) return '';
                  const cmd = started ? 'L' : 'M';
                  started = true;
                  return `${cmd} ${xOf(i).toFixed(1)} ${yOf(val).toFixed(1)}`;
                })
                .filter(Boolean)
                .join(' ');
            };

            const bbPoints = tail
              .map((p, i) => ({ p, i }))
              .filter((x) => x.p.bbUpper !== null && x.p.bbLower !== null);
            const bbPoly =
              bbPoints.length > 2
                ? [
                    ...bbPoints.map((x) => `${xOf(x.i).toFixed(1)},${yOf(x.p.bbUpper!).toFixed(1)}`),
                    ...[...bbPoints]
                      .reverse()
                      .map((x) => `${xOf(x.i).toFixed(1)},${yOf(x.p.bbLower!).toFixed(1)}`),
                  ].join(' ')
                : '';

            return (
              <>
                {bbPoly && <polygon points={bbPoly} fill="rgba(139,92,246,0.12)" />}
                <path d={buildSeries((p) => p.bbUpper)} fill="none" stroke="rgba(167,139,250,0.45)" strokeWidth={1} strokeDasharray="3 3" />
                <path d={buildSeries((p) => p.bbLower)} fill="none" stroke="rgba(167,139,250,0.45)" strokeWidth={1} strokeDasharray="3 3" />
                <path d={buildSeries((p) => p.sma50)} fill="none" stroke="#F59E0B" strokeWidth={1.6} />
                <path d={buildSeries((p) => p.sma20)} fill="none" stroke="#60A5FA" strokeWidth={1.6} />
                <path d={buildSeries((p) => p.close)} fill="none" stroke="#F8FAFC" strokeWidth={2} />
                <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                  {maxY.toFixed(1)}
                </text>
                <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                  {minY.toFixed(1)}
                </text>
                <text x={padL} y={238} className="fill-slate-400 font-mono text-[10px]">{tail[0].date}</text>
                <text x={760 - padR} y={238} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">{tail[tail.length - 1].date}</text>
              </>
            );
          })()}
        </svg>
      </InteractiveCard>

      {/* RSI & MACD Subcharts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <InteractiveCard className="p-5">
          <h3 className="mb-2 font-display text-sm font-semibold text-white">
            Wilder Relative Strength Index — RSI(14)
          </h3>
          <svg viewBox="0 0 540 160" className="h-auto w-full">
            {(() => {
              const padL = 36;
              const padR = 12;
              const padT = 12;
              const plotH = 126;
              const xOf = (i: number) => padL + (i / Math.max(1, tail.length - 1)) * (540 - padL - padR);
              const yOf = (v: number) => padT + plotH * (1 - v / 100);
              let started = false;
              const d = tail
                .map((p, i) => {
                  if (p.rsi14 === null) return '';
                  const cmd = started ? 'L' : 'M';
                  started = true;
                  return `${cmd} ${xOf(i).toFixed(1)} ${yOf(p.rsi14).toFixed(1)}`;
                })
                .filter(Boolean)
                .join(' ');
              return (
                <>
                  <line x1={padL} x2={540 - padR} y1={yOf(70)} y2={yOf(70)} stroke="rgba(245,158,11,0.4)" strokeDasharray="3 3" />
                  <line x1={padL} x2={540 - padR} y1={yOf(30)} y2={yOf(30)} stroke="rgba(16,185,129,0.4)" strokeDasharray="3 3" />
                  <path d={d} fill="none" stroke="#38BDF8" strokeWidth={2} />
                  <text x={padL - 6} y={yOf(70) + 3} textAnchor="end" className="fill-amber-400 font-mono text-[10px]">70</text>
                  <text x={padL - 6} y={yOf(30) + 3} textAnchor="end" className="fill-emerald-400 font-mono text-[10px]">30</text>
                </>
              );
            })()}
          </svg>
        </InteractiveCard>

        <InteractiveCard className="p-5">
          <h3 className="mb-2 font-display text-sm font-semibold text-white">
            MACD (12, 26, 9) Momentum &amp; Signal Line
          </h3>
          <svg viewBox="0 0 540 160" className="h-auto w-full">
            {(() => {
              const vals = tail
                .flatMap((p) => [p.macdLine, p.macdSignal, p.macdHist])
                .filter((v): v is number => v !== null);
              if (vals.length < 2) return null;
              const maxAbs = Math.max(0.1, ...vals.map((v) => Math.abs(v)));
              const padL = 42;
              const padR = 12;
              const padT = 12;
              const plotH = 126;
              const xOf = (i: number) => padL + (i / Math.max(1, tail.length - 1)) * (540 - padL - padR);
              const yOf = (v: number) => padT + plotH * (0.5 - v / (2.2 * maxAbs));
              const build = (acc: (p: (typeof tail)[0]) => number | null) => {
                let started = false;
                return tail
                  .map((p, i) => {
                    const v = acc(p);
                    if (v === null) return '';
                    const cmd = started ? 'L' : 'M';
                    started = true;
                    return `${cmd} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`;
                  })
                  .filter(Boolean)
                  .join(' ');
              };
              const zeroY = yOf(0);
              return (
                <>
                  <line x1={padL} x2={540 - padR} y1={zeroY} y2={zeroY} stroke="rgba(148,163,184,0.25)" />
                  {tail.map((p, i) => {
                    if (p.macdHist === null) return null;
                    const y = yOf(p.macdHist);
                    return (
                      <rect
                        key={i}
                        x={xOf(i) - 1}
                        y={Math.min(y, zeroY)}
                        width={2.2}
                        height={Math.max(1, Math.abs(zeroY - y))}
                        fill={p.macdHist >= 0 ? 'rgba(52,211,153,0.55)' : 'rgba(248,113,113,0.55)'}
                      />
                    );
                  })}
                  <path d={build((p) => p.macdLine)} fill="none" stroke="#60A5FA" strokeWidth={1.75} />
                  <path d={build((p) => p.macdSignal)} fill="none" stroke="#F59E0B" strokeWidth={1.5} />
                </>
              );
            })()}
          </svg>
        </InteractiveCard>
      </div>

      {/* Analytical Tool Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B1222]/80 px-4 py-3 text-xs text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <p>
          Analytical Tool Notice: Moving averages, RSI, MACD, Bollinger Bands, ATR, Stochastic, and OBV are descriptive mathematical transformations of past price and volume data—not automated buy/sell trading signals or financial advice.
        </p>
      </div>
    </div>
  );
}
