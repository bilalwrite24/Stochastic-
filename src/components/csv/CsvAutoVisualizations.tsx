import { useMemo, useState } from 'react';
import { InteractiveCard } from '../InteractiveCard';
import {
  computeCorrelationMatrix,
  computeNumericColumnStats,
  parseDateCell,
  parseNumericCell,
  type ColumnProfile,
  type CsvSchemaMapping,
} from '../../math/csvIntelligence';

interface CsvAutoVisualizationsProps {
  headers: string[];
  rows: string[][];
  profiles: ColumnProfile[];
  mapping: CsvSchemaMapping;
}

type VizTab = 'timeseries' | 'histogram' | 'boxplot' | 'heatmap' | 'scatter';

export function CsvAutoVisualizations({
  headers,
  rows,
  profiles,
  mapping,
}: CsvAutoVisualizationsProps) {
  const numericCols = useMemo(
    () => profiles.filter((p) => p.dataType === 'number'),
    [profiles]
  );

  const nonIdNumericCols = useMemo(
    () => numericCols.filter((c) => !/(^|_)id$/i.test(c.name) && !/recordid/i.test(c.name)),
    [numericCols]
  );
  const preferredPool = nonIdNumericCols.length > 0 ? nonIdNumericCols : numericCols;

  const hasTimeSeries = Boolean(mapping.dateColumn && numericCols.length > 0);
  const hasMultiNumeric = numericCols.length >= 2;

  const [activeTab, setActiveTab] = useState<VizTab>(() =>
    hasTimeSeries ? 'timeseries' : 'histogram'
  );
  const [primaryCol, setPrimaryCol] = useState<string>(
    () => mapping.priceColumn ?? mapping.returnColumn ?? preferredPool[0]?.name ?? ''
  );
  const [scatterX, setScatterX] = useState<string>(() => preferredPool[0]?.name ?? '');
  const [scatterY, setScatterY] = useState<string>(
    () => preferredPool[1]?.name ?? preferredPool[0]?.name ?? ''
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const resolvedPrimary =
    numericCols.find((c) => c.name === primaryCol) ?? preferredPool[0] ?? null;
  const resolvedX = numericCols.find((c) => c.name === scatterX) ?? preferredPool[0] ?? null;
  const resolvedY =
    numericCols.find((c) => c.name === scatterY) ??
    preferredPool[1] ??
    preferredPool[0] ??
    null;

  const stats = useMemo(
    () =>
      resolvedPrimary
        ? computeNumericColumnStats(resolvedPrimary.name, resolvedPrimary.index, rows)
        : null,
    [resolvedPrimary, rows]
  );

  const correlation = useMemo(
    () => (hasMultiNumeric ? computeCorrelationMatrix(profiles, rows, 7) : null),
    [hasMultiNumeric, profiles, rows]
  );

  const timeSeriesPts = useMemo(() => {
    if (!resolvedPrimary) return [];
    const dateIdx = mapping.dateColumn ? headers.indexOf(mapping.dateColumn) : -1;
    const pts: Array<{ label: string; ts: number | null; val: number }> = [];
    for (let r = 0; r < rows.length; r++) {
      const v = parseNumericCell(rows[r]?.[resolvedPrimary.index]).value;
      if (v !== null) {
        const rawDate = dateIdx !== -1 ? rows[r]?.[dateIdx] ?? '' : `Row ${r + 1}`;
        const ts = dateIdx !== -1 ? parseDateCell(rawDate) : null;
        pts.push({ label: rawDate, ts, val: v });
      }
    }
    if (dateIdx !== -1 && pts.length > 0 && pts.every((p) => p.ts !== null)) {
      pts.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    }
    // Downsample evenly up to 220 points for fast responsive SVG rendering
    const stride = Math.max(1, Math.floor(pts.length / 220));
    return pts.filter((_, i) => i % stride === 0 || i === pts.length - 1);
  }, [headers, rows, mapping.dateColumn, resolvedPrimary]);

  const scatterPts = useMemo(() => {
    if (!resolvedX || !resolvedY) return [];
    const pts: Array<{ x: number; y: number }> = [];
    const stride = Math.max(1, Math.floor(rows.length / 400));
    for (let r = 0; r < rows.length; r += stride) {
      const vx = parseNumericCell(rows[r]?.[resolvedX.index]).value;
      const vy = parseNumericCell(rows[r]?.[resolvedY.index]).value;
      if (vx !== null && vy !== null) {
        pts.push({ x: vx, y: vy });
      }
    }
    return pts;
  }, [rows, resolvedX, resolvedY]);

  if (numericCols.length === 0) {
    return null;
  }

  const tabs: Array<{ id: VizTab; label: string; enabled: boolean }> = [
    { id: 'timeseries', label: hasTimeSeries ? 'Time-Series Line' : 'Sequence Trend', enabled: true },
    { id: 'histogram', label: 'Histogram', enabled: true },
    { id: 'boxplot', label: 'Box Plot & Outliers', enabled: true },
    { id: 'heatmap', label: 'Correlation Heatmap', enabled: hasMultiNumeric },
    { id: 'scatter', label: 'Scatter Relationship', enabled: hasMultiNumeric },
  ];

  const effectiveTab = tabs.find((t) => t.id === activeTab && t.enabled)?.id ?? 'histogram';

  return (
    <InteractiveCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Automatic Data Visualizations
          </h3>
          <p className="text-xs text-slate-400">
            Interactive charts generated dynamically from your CSV schema
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Automatic visualization type"
            className="flex flex-wrap items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5"
          >
            {tabs
              .filter((t) => t.enabled)
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setHoverIdx(null);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    effectiveTab === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Variable Selector Bar */}
      {(effectiveTab === 'timeseries' || effectiveTab === 'histogram' || effectiveTab === 'boxplot') && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="csv-viz-col" className="text-slate-400">
              Plotted Column:
            </label>
            <select
              id="csv-viz-col"
              value={resolvedPrimary?.name ?? ''}
              onChange={(e) => {
                setPrimaryCol(e.target.value);
                setHoverIdx(null);
              }}
              className="rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-xs text-white"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {stats && (
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              n = {stats.count.toLocaleString()} · Outliers = {stats.outliers.length}
            </span>
          )}
        </div>
      )}

      {effectiveTab === 'scatter' && (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="csv-scatter-x" className="text-slate-400">
              X-Axis:
            </label>
            <select
              id="csv-scatter-x"
              value={resolvedX?.name ?? ''}
              onChange={(e) => setScatterX(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-xs text-white"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="csv-scatter-y" className="text-slate-400">
              Y-Axis:
            </label>
            <select
              id="csv-scatter-y"
              value={resolvedY?.name ?? ''}
              onChange={(e) => setScatterY(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#060A13] px-2.5 py-1 text-xs text-white"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* 1. Time-Series Line Chart */}
      {effectiveTab === 'timeseries' && timeSeriesPts.length > 1 && (() => {
        const w = 780;
        const h = 250;
        const pL = 62;
        const pR = 26;
        const pT = 20;
        const pB = 34;
        const plotW = w - pL - pR;
        const plotH = h - pT - pB;
        const vals = timeSeriesPts.map((p) => p.val);
        let minY = Math.min(...vals);
        let maxY = Math.max(...vals);
        const span = Math.max(1e-6, maxY - minY);
        minY -= span * 0.08;
        maxY += span * 0.08;
        const xPx = (i: number) => pL + (i / (timeSeriesPts.length - 1)) * plotW;
        const yPx = (v: number) => pT + plotH * (1 - (v - minY) / Math.max(1e-6, maxY - minY));
        const dPath = timeSeriesPts
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xPx(i).toFixed(1)} ${yPx(pt.val).toFixed(1)}`)
          .join(' ');
        const hovered = hoverIdx !== null ? timeSeriesPts[hoverIdx] : null;

        return (
          <div>
            <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full select-none" role="img" aria-label="Time series line chart">
              {[0, 0.5, 1].map((f) => {
                const v = minY + f * (maxY - minY);
                const y = yPx(v);
                return (
                  <g key={f}>
                    <line x1={pL} x2={pL + plotW} y1={y} y2={y} stroke="rgba(148,163,184,0.08)" />
                    <text x={pL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                      {v.toFixed(Math.abs(v) >= 100 ? 1 : 3)}
                    </text>
                  </g>
                );
              })}
              <path d={dPath} fill="none" stroke="#60A5FA" strokeWidth={2} strokeLinecap="round" />
              {hovered && hoverIdx !== null && (
                <circle cx={xPx(hoverIdx)} cy={yPx(hovered.val)} r={4.5} fill="#3B82F6" stroke="#F8FAFC" strokeWidth={1.5} />
              )}
              {timeSeriesPts.map((_, i) => (
                <rect
                  key={i}
                  x={xPx(i) - plotW / timeSeriesPts.length / 2}
                  y={pT}
                  width={Math.max(3, plotW / timeSeriesPts.length)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              ))}
              <text x={pL} y={pT + plotH + 18} textAnchor="start" className="fill-slate-400 font-mono text-[10px]">
                {timeSeriesPts[0].label}
              </text>
              <text x={pL + plotW} y={pT + plotH + 18} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                {timeSeriesPts[timeSeriesPts.length - 1].label}
              </text>
            </svg>
            {hovered && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-[#060A13]/90 px-3.5 py-2 font-mono text-xs text-slate-200">
                <span>{hovered.label}</span>
                <span className="text-blue-300 font-semibold">{hovered.val.toFixed(4)}</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* 2. Histogram */}
      {effectiveTab === 'histogram' && stats && stats.values.length > 0 && (() => {
        const numBins = 22;
        const minX = stats.min;
        const maxX = Math.max(stats.min + 1e-6, stats.max);
        const bw = (maxX - minX) / numBins;
        const counts = new Array<number>(numBins).fill(0);
        for (const v of stats.values) {
          const idx = Math.min(numBins - 1, Math.floor((v - minX) / bw));
          counts[idx]++;
        }
        const maxC = Math.max(1, ...counts);
        const w = 780;
        const h = 240;
        const pL = 48;
        const pR = 24;
        const pT = 18;
        const pB = 34;
        const plotW = w - pL - pR;
        const plotH = h - pT - pB;

        return (
          <div>
            <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full select-none" role="img" aria-label="Numeric distribution histogram">
              {counts.map((c, idx) => {
                const barW = plotW / numBins;
                const bh = (c / maxC) * plotH;
                const x = pL + idx * barW + 1.5;
                const y = pT + plotH - bh;
                const isH = hoverIdx === idx;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={y}
                    width={Math.max(2, barW - 3)}
                    height={bh}
                    rx={2}
                    fill={isH ? '#60A5FA' : 'rgba(59, 130, 246, 0.5)'}
                    stroke={isH ? '#93C5FD' : 'rgba(59, 130, 246, 0.8)'}
                    strokeWidth={0.8}
                    className="cursor-pointer transition-colors"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                  />
                );
              })}
              {[0, 0.5, 1].map((f) => {
                const val = minX + f * (maxX - minX);
                const anchor = f === 0 ? 'start' : f === 1 ? 'end' : 'middle';
                return (
                  <text key={f} x={pL + f * plotW} y={pT + plotH + 18} textAnchor={anchor} className="fill-slate-400 font-mono text-[10px]">
                    {val.toFixed(Math.abs(val) >= 100 ? 1 : 3)}
                  </text>
                );
              })}
            </svg>
            {hoverIdx !== null && counts[hoverIdx] !== undefined && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-[#060A13]/90 px-3.5 py-2 font-mono text-xs text-slate-200">
                <span>
                  Bin: {(minX + hoverIdx * bw).toFixed(3)} – {(minX + (hoverIdx + 1) * bw).toFixed(3)}
                </span>
                <span className="text-blue-300">
                  Count: {counts[hoverIdx]} ({((counts[hoverIdx] / stats.count) * 100).toFixed(1)}%)
                </span>
              </div>
            )}
          </div>
        );
      })()}

      {/* 3. Box Plot for Outliers */}
      {effectiveTab === 'boxplot' && stats && stats.values.length > 0 && (() => {
        const w = 780;
        const h = 190;
        const pL = 50;
        const pR = 36;
        const minV = stats.min;
        const maxV = Math.max(stats.min + 1e-6, stats.max);
        const span = maxV - minV;
        const xPx = (v: number) => pL + ((v - minV) / span) * (w - pL - pR);
        const midY = 85;

        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full select-none" role="img" aria-label="Box plot showing quartiles and outliers">
            <line x1={pL} x2={w - pR} y1={midY} y2={midY} stroke="rgba(148,163,184,0.12)" />
            {/* Whiskers */}
            <line x1={xPx(stats.whiskerLow)} x2={xPx(stats.q25)} y1={midY} y2={midY} stroke="#94A3B8" strokeWidth={2} />
            <line x1={xPx(stats.q75)} x2={xPx(stats.whiskerHigh)} y1={midY} y2={midY} stroke="#94A3B8" strokeWidth={2} />
            <line x1={xPx(stats.whiskerLow)} x2={xPx(stats.whiskerLow)} y1={midY - 14} y2={midY + 14} stroke="#94A3B8" strokeWidth={2} />
            <line x1={xPx(stats.whiskerHigh)} x2={xPx(stats.whiskerHigh)} y1={midY - 14} y2={midY + 14} stroke="#94A3B8" strokeWidth={2} />
            {/* IQR Box */}
            <rect
              x={xPx(stats.q25)}
              y={midY - 24}
              width={Math.max(3, xPx(stats.q75) - xPx(stats.q25))}
              height={48}
              rx={4}
              fill="rgba(59, 130, 246, 0.25)"
              stroke="#60A5FA"
              strokeWidth={1.75}
            />
            {/* Median Line */}
            <line x1={xPx(stats.median)} x2={xPx(stats.median)} y1={midY - 24} y2={midY + 24} stroke="#F8FAFC" strokeWidth={2.5} />
            {/* Outliers */}
            {stats.outliers.slice(0, 120).map((out, i) => (
              <circle key={i} cx={xPx(out)} cy={midY} r={3.5} fill="#EF4444" opacity={0.85} />
            ))}
            {/* Key Tick Labels */}
            {[
              ['Whisker Low', stats.whiskerLow],
              ['Q25', stats.q25],
              ['Median', stats.median],
              ['Q75', stats.q75],
              ['Whisker High', stats.whiskerHigh],
            ].map(([lbl, val], idx) => (
              <text
                key={String(lbl)}
                x={xPx(Number(val))}
                y={idx % 2 === 0 ? midY + 46 : midY - 34}
                textAnchor="middle"
                className="fill-slate-300 font-mono text-[10px]"
              >
                {lbl}: {Number(val).toFixed(2)}
              </text>
            ))}
          </svg>
        );
      })()}

      {/* 4. Correlation Heatmap */}
      {effectiveTab === 'heatmap' && correlation && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center font-mono text-[11px] tabular-nums">
            <thead>
              <tr>
                <th className="p-2 text-left font-sans text-slate-400">Column</th>
                {correlation.columns.map((col) => (
                  <th key={col} className="p-2 font-sans text-slate-300 max-w-[110px] truncate">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {correlation.columns.map((rowName, r) => (
                <tr key={rowName}>
                  <td className="p-2 text-left font-sans font-medium text-slate-200 max-w-[140px] truncate">
                    {rowName}
                  </td>
                  {correlation.matrix[r].map((val, c) => {
                    const alpha = Math.min(0.75, Math.abs(val) * 0.7);
                    const bg =
                      val >= 0
                        ? `rgba(59, 130, 246, ${alpha.toFixed(2)})`
                        : `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
                    return (
                      <td
                        key={c}
                        style={{ backgroundColor: bg }}
                        className="border border-white/[0.06] p-2.5 text-white"
                      >
                        {val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Scatter Plot */}
      {effectiveTab === 'scatter' && scatterPts.length > 0 && (() => {
        const w = 780;
        const h = 250;
        const pL = 56;
        const pR = 26;
        const pT = 18;
        const pB = 34;
        const xs = scatterPts.map((p) => p.x);
        const ys = scatterPts.map((p) => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(minX + 1e-6, ...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(minY + 1e-6, ...ys);
        const xPx = (v: number) => pL + ((v - minX) / (maxX - minX)) * (w - pL - pR);
        const yPx = (v: number) => pT + (h - pT - pB) * (1 - (v - minY) / (maxY - minY));
        const hovered = hoverIdx !== null ? scatterPts[hoverIdx] : null;

        return (
          <div>
            <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full select-none" role="img" aria-label="Scatter plot between two numeric columns">
              {[0, 0.5, 1].map((f) => {
                const vy = minY + f * (maxY - minY);
                const y = yPx(vy);
                return (
                  <g key={f}>
                    <line x1={pL} x2={w - pR} y1={y} y2={y} stroke="rgba(148,163,184,0.08)" />
                    <text x={pL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                      {vy.toFixed(Math.abs(vy) >= 100 ? 0 : 2)}
                    </text>
                  </g>
                );
              })}
              {scatterPts.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={xPx(pt.x)}
                  cy={yPx(pt.y)}
                  r={hoverIdx === idx ? 5 : 3.2}
                  fill={hoverIdx === idx ? '#A78BFA' : '#60A5FA'}
                  opacity={hoverIdx === idx ? 1 : 0.72}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              ))}
              {[0, 0.5, 1].map((f) => {
                const vx = minX + f * (maxX - minX);
                const anchor = f === 0 ? 'start' : f === 1 ? 'end' : 'middle';
                return (
                  <text key={f} x={pL + f * (w - pL - pR)} y={h - pB + 18} textAnchor={anchor} className="fill-slate-400 font-mono text-[10px]">
                    {vx.toFixed(Math.abs(vx) >= 100 ? 0 : 2)}
                  </text>
                );
              })}
            </svg>
            {hovered && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-[#060A13]/90 px-3.5 py-2 font-mono text-xs text-slate-200">
                <span>{resolvedX?.name}: {hovered.x.toFixed(3)}</span>
                <span className="text-violet-300">{resolvedY?.name}: {hovered.y.toFixed(3)}</span>
              </div>
            )}
          </div>
        );
      })()}
    </InteractiveCard>
  );
}
