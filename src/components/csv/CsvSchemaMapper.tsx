import { CheckCircle2, Info } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import type { ColumnProfile, CsvSchemaMapping } from '../../math/csvIntelligence';

interface CsvSchemaMapperProps {
  profiles: ColumnProfile[];
  mapping: CsvSchemaMapping;
  onChangeMapping: (next: CsvSchemaMapping) => void;
}

const ROLE_LABELS: Record<ColumnProfile['role'], string> = {
  date: 'Date / Time',
  adj_close: 'Adjusted Close',
  close: 'Close / Price',
  open: 'Open',
  high: 'High',
  low: 'Low',
  volume: 'Volume',
  return: 'Return Series',
  numeric: 'Numeric',
  categorical: 'Categorical',
};

export function CsvSchemaMapper({
  profiles,
  mapping,
  onChangeMapping,
}: CsvSchemaMapperProps) {
  const dateCandidates = profiles.filter((p) => p.dataType === 'date' || p.role === 'date');
  const numericCandidates = profiles.filter((p) => p.dataType === 'number');

  return (
    <InteractiveCard className="p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Automatic Schema Detection &amp; Column Mapping
          </h3>
          <p className="text-xs text-slate-400">
            Inspect inferred column roles or manually map Date, Price, and Return columns before statistical modeling
          </p>
        </div>

        <div className="font-mono text-xs text-blue-300">
          Mode:{' '}
          {mapping.analysisMode === 'price'
            ? 'Financial Price Series'
            : mapping.analysisMode === 'returns'
            ? 'Financial Return Series'
            : 'General Statistical Dataset'}
        </div>
      </div>

      {/* Manual Column Mapping Controls */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor="csv-analysis-mode"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Dataset Domain Mode
          </label>
          <select
            id="csv-analysis-mode"
            value={mapping.analysisMode}
            onChange={(e) => {
              const mode = e.target.value as CsvSchemaMapping['analysisMode'];
              onChangeMapping({
                ...mapping,
                analysisMode: mode,
                isConfirmedFinancial: mode !== 'general',
                priceColumn:
                  mode === 'price'
                    ? mapping.priceColumn ?? numericCandidates[0]?.name ?? null
                    : mapping.priceColumn,
                returnColumn:
                  mode === 'returns'
                    ? mapping.returnColumn ?? numericCandidates[0]?.name ?? null
                    : mapping.returnColumn,
              });
            }}
            className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="price">Financial Price Series (GBM)</option>
            <option value="returns">Financial Return Series (GBM)</option>
            <option value="general">General / Non-Financial CSV</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="csv-date-column"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Date / Timestamp Column
          </label>
          <select
            id="csv-date-column"
            value={mapping.dateColumn ?? ''}
            onChange={(e) =>
              onChangeMapping({
                ...mapping,
                dateColumn: e.target.value || null,
              })
            }
            className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">None / Sequential Index</option>
            {(dateCandidates.length > 0 ? profiles : profiles).map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} ({p.dataType})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="csv-price-column"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Stock Price Column
          </label>
          <select
            id="csv-price-column"
            value={mapping.priceColumn ?? ''}
            onChange={(e) => {
              const col = e.target.value || null;
              onChangeMapping({
                ...mapping,
                priceColumn: col,
                analysisMode: col ? 'price' : mapping.returnColumn ? 'returns' : 'general',
                isConfirmedFinancial: Boolean(col || mapping.returnColumn),
              });
            }}
            className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">None selected</option>
            {numericCandidates.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="csv-return-column"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Return Column (Optional)
          </label>
          <select
            id="csv-return-column"
            value={mapping.returnColumn ?? ''}
            onChange={(e) => {
              const col = e.target.value || null;
              onChangeMapping({
                ...mapping,
                returnColumn: col,
                analysisMode:
                  col && !mapping.priceColumn
                    ? 'returns'
                    : mapping.priceColumn
                    ? 'price'
                    : 'general',
                isConfirmedFinancial: Boolean(col || mapping.priceColumn),
                returnFormat: col && /log/i.test(col) ? 'log' : mapping.returnFormat,
              });
            }}
            className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">None selected</option>
            {numericCandidates.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mapping.analysisMode === 'returns' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#060A13]/85 px-4 py-2.5 text-xs">
          <span className="text-slate-300">
            Return series detected/selected — specify return convention for log-return calibration:
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeMapping({ ...mapping, returnFormat: 'simple' })}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mapping.returnFormat === 'simple'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Simple Return (Rₜ)
            </button>
            <button
              type="button"
              onClick={() => onChangeMapping({ ...mapping, returnFormat: 'log' })}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mapping.returnFormat === 'log'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Log Return ln(1+Rₜ)
            </button>
          </div>
        </div>
      )}

      {!mapping.isConfirmedFinancial ? (
        <div className="flex items-start gap-2.5 rounded-lg bg-[#060A13]/85 px-4 py-3 text-xs text-slate-300">
          <Info className="mt-0.5 h-4 w-4 text-blue-400 shrink-0" />
          <p>
            No financial price or return column was auto-detected. StockSim AI is running in{' '}
            <strong className="text-white">General Statistical Mode</strong> and will not treat arbitrary numeric columns as stock prices unless you explicitly map one above.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-xs text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Financial series confirmed ({mapping.analysisMode === 'price' ? `Price: ${mapping.priceColumn}` : `Returns: ${mapping.returnColumn}`}) — financial metrics &amp; GBM Monte Carlo simulation unlocked.
          </span>
        </div>
      )}

      {/* Detected Column Profile Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-slate-400">
              <th className="py-2 pr-3 font-medium">Column Name</th>
              <th className="py-2 pr-3 font-medium">Data Type</th>
              <th className="py-2 pr-3 font-medium">Detected Role</th>
              <th className="py-2 pr-3 text-right font-medium">Valid</th>
              <th className="py-2 pr-3 text-right font-medium">Missing</th>
              <th className="py-2 text-right font-medium">Unique</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
            {profiles.map((p) => (
              <tr key={p.name} className="h-9 hover:bg-white/[0.02]">
                <td className="pr-3 font-sans font-medium text-white">{p.name}</td>
                <td className="pr-3 text-slate-300">{p.dataType}</td>
                <td className="pr-3 font-sans text-blue-300">{ROLE_LABELS[p.role]}</td>
                <td className="pr-3 text-right text-slate-200">{p.nonNullCount.toLocaleString()}</td>
                <td
                  className={`pr-3 text-right ${
                    p.missingCount > 0 ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {p.missingCount.toLocaleString()}
                </td>
                <td className="text-right text-slate-400">{p.uniqueCount.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </InteractiveCard>
  );
}
