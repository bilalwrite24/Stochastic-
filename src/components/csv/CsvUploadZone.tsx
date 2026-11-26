import { useRef, useState, type DragEvent } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, FileSpreadsheet, Trash2, Upload, XCircle } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import type { ParsedCsvDataset } from '../../math/csvIntelligence';

interface CsvUploadZoneProps {
  dataset: ParsedCsvDataset | null;
  isParsing: boolean;
  progress: number;
  error: string | null;
  isCleaned: boolean;
  activeRowCount: number;
  onFileSelected: (file: File) => void;
  onLoadSampleFinancial: () => void;
  onLoadSampleGeneral: () => void;
  onCancelUpload: () => void;
  onRemoveDataset: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CsvUploadZone({
  dataset,
  isParsing,
  progress,
  error,
  isCleaned,
  activeRowCount,
  onFileSelected,
  onLoadSampleFinancial,
  onLoadSampleGeneral,
  onCancelUpload,
  onRemoveDataset,
}: CsvUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <InteractiveCard className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div className="flex items-start gap-2.5">
          <FileSpreadsheet className="mt-0.5 h-4 w-4 text-blue-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              CSV Data Intelligence &amp; Simulation Lab
            </h2>
            <p className="text-xs text-slate-400">
              Upload any historical market or general tabular CSV for schema detection, interactive cleaning, statistical profiling, visualization, and GBM simulation
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLoadSampleFinancial}
            className="rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors hover:border-blue-400/60 hover:bg-blue-500/20 whitespace-nowrap"
          >
            Sample: Equity OHLCV CSV
          </button>
          <button
            type="button"
            onClick={onLoadSampleGeneral}
            className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap"
          >
            Sample: Marketing CSV
          </button>
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-4 relative overflow-hidden rounded-xl border border-dashed transition-colors ${
          isDragging
            ? 'border-blue-400 bg-blue-500/10'
            : 'border-white/[0.14] bg-[#060A13]/75 hover:border-blue-400/40'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Browse CSV file from computer"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileSelected(file);
            e.target.value = '';
          }}
          className="sr-only"
        />

        {isParsing ? (
          <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
            <motion.div
              animate={{ scale: [1, 1.06, 1] }}
              transition={{ duration: 1.2, repeat: Infinity }}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400"
            >
              <Upload className="h-5 w-5" />
            </motion.div>
            <div className="mt-3 text-sm font-medium text-white">
              Parsing &amp; profiling CSV dataset… {progress}%
            </div>
            <div className="mt-3 h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-violet-500 transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onCancelUpload}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Cancel Upload</span>
            </button>
          </div>
        ) : !dataset ? (
          <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
            <motion.div
              whileHover={{ y: -2 }}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400"
            >
              <Upload className="h-5 w-5" />
            </motion.div>
            <div className="mt-3 text-sm font-medium text-white">
              Drag &amp; drop a CSV file here, or browse from your computer
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Supports historical OHLCV stock files, return series, or general numeric/categorical CSVs up to 25 MB (100,000 rows)
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-blue-500 hover:to-violet-500"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Browse CSV File</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-blue-300">
                  Source: Uploaded CSV
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="truncate font-medium text-white">{dataset.fileName}</span>
                {isCleaned && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="font-mono text-emerald-400">Cleaned Active</span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-400 tabular-nums">
                <span>Size: {formatBytes(dataset.fileSizeBytes)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Rows: {activeRowCount.toLocaleString()}
                  {isCleaned && activeRowCount !== dataset.rowCount
                    ? ` (raw ${dataset.rowCount.toLocaleString()})`
                    : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>Columns: {dataset.columnCount}</span>
                {dataset.malformedRowCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300">
                      {dataset.malformedRowCount} padded rows
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-400/40 hover:bg-blue-500/10"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Replace CSV</span>
              </button>
              <button
                type="button"
                onClick={onRemoveDataset}
                aria-label="Remove uploaded CSV dataset"
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </InteractiveCard>
  );
}
