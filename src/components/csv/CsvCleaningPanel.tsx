import { useState } from 'react';
import { Check, Eye, RotateCcw, Sparkles } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import type {
  CleaningOptions,
  CleaningPreviewResult,
  DataQualityReport,
} from '../../math/csvIntelligence';

interface CsvCleaningPanelProps {
  headers: string[];
  report: DataQualityReport;
  options: CleaningOptions;
  preview: CleaningPreviewResult;
  isCleanedApplied: boolean;
  onChangeOptions: (next: CleaningOptions) => void;
  onApplyCleaning: () => void;
  onRevertRaw: () => void;
}

export function CsvCleaningPanel({
  headers,
  report,
  options,
  preview,
  isCleanedApplied,
  onChangeOptions,
  onApplyCleaning,
  onRevertRaw,
}: CsvCleaningPanelProps) {
  const [showPreviewTable, setShowPreviewTable] = useState(false);

  const hasAnyActionSelected =
    options.removeDuplicates ||
    options.removeInvalidDates ||
    options.numericMissingStrategy !== 'keep' ||
    options.removeNegativePrices ||
    options.removeOutliers;

  return (
    <InteractiveCard className="p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 text-violet-400 shrink-0" />
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Data Quality Audit &amp; Non-Destructive Cleaning
            </h3>
            <p className="text-xs text-slate-400">
              Audit anomalies, preview row impact, and apply explicit cleaning transformations without silently deleting raw data
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPreviewTable((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-400/40 hover:bg-blue-500/10"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{showPreviewTable ? 'Hide Preview' : 'Preview Changes'}</span>
          </button>

          {isCleanedApplied && (
            <button
              type="button"
              onClick={onRevertRaw}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-amber-400/40 hover:text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Revert to Raw</span>
            </button>
          )}

          <button
            type="button"
            onClick={onApplyCleaning}
            disabled={!hasAnyActionSelected}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-blue-500 hover:to-violet-500 disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Apply Cleaning Changes</span>
          </button>
        </div>
      </div>

      {/* Quality Audit Diagnostics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 font-mono tabular-nums">
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Missing Cells</div>
          <div className={`mt-1 text-base font-semibold ${report.missingValueCells > 0 ? 'text-amber-300' : 'text-white'}`}>
            {report.missingValueCells.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Duplicate Rows</div>
          <div className={`mt-1 text-base font-semibold ${report.duplicateRowCount > 0 ? 'text-amber-300' : 'text-white'}`}>
            {report.duplicateRowCount.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Invalid Numbers</div>
          <div className={`mt-1 text-base font-semibold ${report.invalidNumericCells > 0 ? 'text-red-400' : 'text-white'}`}>
            {report.invalidNumericCells.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Invalid Dates</div>
          <div className={`mt-1 text-base font-semibold ${report.invalidDateCells > 0 ? 'text-red-400' : 'text-white'}`}>
            {report.invalidDateCells.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Infinite Values</div>
          <div className={`mt-1 text-base font-semibold ${report.infiniteCells > 0 ? 'text-red-400' : 'text-white'}`}>
            {report.infiniteCells.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">Negative Prices</div>
          <div className={`mt-1 text-base font-semibold ${report.negativePriceCount > 0 ? 'text-red-400' : 'text-white'}`}>
            {report.negativePriceCount.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg bg-[#060A13]/85 px-3 py-2.5">
          <div className="font-sans text-[11px] text-slate-400">IQR Outliers</div>
          <div className={`mt-1 text-base font-semibold ${report.outlierCount > 0 ? 'text-violet-300' : 'text-white'}`}>
            {report.outlierCount.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Optional Cleaning Action Toggles */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
        <label className="flex items-center justify-between gap-2 rounded-lg bg-[#060A13]/85 px-3.5 py-2.5 cursor-pointer">
          <span className="text-slate-200">Remove duplicate rows</span>
          <input
            type="checkbox"
            checked={options.removeDuplicates}
            onChange={(e) =>
              onChangeOptions({ ...options, removeDuplicates: e.target.checked })
            }
            className="h-4 w-4 accent-blue-500"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-lg bg-[#060A13]/85 px-3.5 py-2.5 cursor-pointer">
          <span className="text-slate-200">Remove invalid/missing dates</span>
          <input
            type="checkbox"
            checked={options.removeInvalidDates}
            onChange={(e) =>
              onChangeOptions({ ...options, removeInvalidDates: e.target.checked })
            }
            className="h-4 w-4 accent-blue-500"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-lg bg-[#060A13]/85 px-3.5 py-2.5 cursor-pointer">
          <span className="text-slate-200">Remove negative / zero prices</span>
          <input
            type="checkbox"
            checked={options.removeNegativePrices}
            onChange={(e) =>
              onChangeOptions({ ...options, removeNegativePrices: e.target.checked })
            }
            className="h-4 w-4 accent-blue-500"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-lg bg-[#060A13]/85 px-3.5 py-2.5 cursor-pointer">
          <span className="text-slate-200">Trim statistical IQR outliers</span>
          <input
            type="checkbox"
            checked={options.removeOutliers}
            onChange={(e) =>
              onChangeOptions({ ...options, removeOutliers: e.target.checked })
            }
            className="h-4 w-4 accent-blue-500"
          />
        </label>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-[#060A13]/85 px-3.5 py-2 md:col-span-2">
          <label htmlFor="csv-missing-strategy" className="text-slate-200 whitespace-nowrap">
            Missing / invalid numeric handling
          </label>
          <select
            id="csv-missing-strategy"
            value={options.numericMissingStrategy}
            onChange={(e) =>
              onChangeOptions({
                ...options,
                numericMissingStrategy: e.target.value as CleaningOptions['numericMissingStrategy'],
              })
            }
            className="rounded-md border border-white/[0.1] bg-[#0B1222] px-2.5 py-1 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="keep">Keep raw values untouched</option>
            <option value="ffill">Forward-fill previous value</option>
            <option value="mean">Impute column mean</option>
            <option value="drop">Drop affected rows</option>
          </select>
        </div>
      </div>

      {/* Cleaning Summary Strip */}
      <div className="grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-4 font-mono tabular-nums text-xs">
        <div>
          <div className="font-sans text-slate-400">Original Row Count</div>
          <div className="mt-0.5 text-sm font-semibold text-white">
            {preview.originalRowCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="font-sans text-slate-400">Cleaned Preview Rows</div>
          <div className="mt-0.5 text-sm font-semibold text-emerald-400">
            {preview.cleanedRowCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="font-sans text-slate-400">Rows to Remove</div>
          <div className="mt-0.5 text-sm font-semibold text-red-400">
            {preview.removedRowCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="font-sans text-slate-400">Missing Values Corrected</div>
          <div className="mt-0.5 text-sm font-semibold text-blue-300">
            {preview.missingValuesCorrected.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Expandable Preview Table Before Applying */}
      {showPreviewTable && (
        <div className="space-y-3 border-t border-white/[0.06] pt-4">
          {preview.removedSampleRows.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-medium text-red-300">
                Sample Rows Marked for Removal ({preview.removedRowCount} total)
              </div>
              <div className="overflow-x-auto rounded-lg bg-[#060A13]/90 p-3">
                <table className="w-full text-left text-[11px] font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-1.5 pr-3">Row #</th>
                      <th className="py-1.5 pr-3">Reason</th>
                      {headers.slice(0, 6).map((h) => (
                        <th key={h} className="py-1.5 pr-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {preview.removedSampleRows.slice(0, 8).map((item) => (
                      <tr key={`${item.originalIndex}-${item.reason}`} className="text-slate-300">
                        <td className="py-1.5 pr-3 text-slate-500">{item.originalIndex}</td>
                        <td className="py-1.5 pr-3 font-sans text-red-400">{item.reason}</td>
                        {headers.slice(0, 6).map((_, idx) => (
                          <td key={idx} className="py-1.5 pr-3">
                            {item.row[idx] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 text-xs font-medium text-emerald-300">
              Cleaned Dataset Preview (first 8 rows)
            </div>
            <div className="overflow-x-auto rounded-lg bg-[#060A13]/90 p-3">
              <table className="w-full text-left text-[11px] font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    {headers.slice(0, 8).map((h) => (
                      <th key={h} className="py-1.5 pr-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {preview.cleanedRows.slice(0, 8).map((row, idx) => (
                    <tr key={idx} className="text-slate-200">
                      {headers.slice(0, 8).map((_, cIdx) => (
                        <td key={cIdx} className="py-1.5 pr-3">
                          {row[cIdx] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </InteractiveCard>
  );
}
