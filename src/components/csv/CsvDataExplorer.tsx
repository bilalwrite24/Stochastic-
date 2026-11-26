import { useMemo, useState } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import {
  parseDateCell,
  parseNumericCell,
  type ColumnProfile,
  type CsvSchemaMapping,
} from '../../math/csvIntelligence';

interface CsvDataExplorerProps {
  headers: string[];
  rows: string[][];
  profiles: ColumnProfile[];
  mapping: CsvSchemaMapping;
  estimatedMemoryBytes: number;
}

function formatMemory(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CsvDataExplorer({
  headers,
  rows,
  profiles,
  mapping,
  estimatedMemoryBytes,
}: CsvDataExplorerProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortColIdx, setSortColIdx] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => new Set());
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const visibleHeaders = useMemo(
    () =>
      headers
        .map((name, idx) => ({ name, idx, profile: profiles[idx] }))
        .filter((item) => !hiddenCols.has(item.name)),
    [headers, profiles, hiddenCols]
  );

  // Compute Date Range & Type counts
  const metadata = useMemo(() => {
    let minTs = Infinity;
    let maxTs = -Infinity;
    if (mapping.dateColumn) {
      const dIdx = headers.indexOf(mapping.dateColumn);
      if (dIdx !== -1) {
        for (const r of rows) {
          const ts = parseDateCell(r[dIdx]);
          if (ts !== null) {
            if (ts < minTs) minTs = ts;
            if (ts > maxTs) maxTs = ts;
          }
        }
      }
    }

    const numCount = profiles.filter((p) => p.dataType === 'number').length;
    const dateCount = profiles.filter((p) => p.dataType === 'date').length;
    const catCount = profiles.filter((p) => p.dataType === 'categorical').length;

    return {
      dateRange:
        Number.isFinite(minTs) && Number.isFinite(maxTs)
          ? `${new Date(minTs).toISOString().slice(0, 10)} → ${new Date(maxTs).toISOString().slice(0, 10)}`
          : 'Sequential / None',
      typeSummary: `${numCount} num · ${dateCount} date · ${catCount} cat`,
    };
  }, [headers, rows, profiles, mapping.dateColumn]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const subset = q
      ? rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)))
      : rows;

    if (sortColIdx === null) return subset;

    const colType = profiles[sortColIdx]?.dataType ?? 'categorical';
    const sorted = [...subset];
    sorted.sort((a, b) => {
      const va = a[sortColIdx] ?? '';
      const vb = b[sortColIdx] ?? '';

      if (colType === 'number') {
        const na = parseNumericCell(va).value;
        const nb = parseNumericCell(vb).value;
        if (na === null && nb === null) return 0;
        if (na === null) return 1;
        if (nb === null) return -1;
        return sortAsc ? na - nb : nb - na;
      }

      if (colType === 'date') {
        const da = parseDateCell(va);
        const db = parseDateCell(vb);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return sortAsc ? da - db : db - da;
      }

      return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
    });
    return sorted;
  }, [rows, searchTerm, sortColIdx, sortAsc, profiles]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (colIdx: number) => {
    if (sortColIdx === colIdx) {
      setSortAsc((prev) => !prev);
    } else {
      setSortColIdx(colIdx);
      setSortAsc(true);
    }
    setPage(1);
  };

  const formatCell = (raw: string, profile?: ColumnProfile): string => {
    if (!raw) return '—';
    if (profile?.dataType === 'number') {
      const parsed = parseNumericCell(raw);
      if (parsed.value !== null) {
        if (parsed.isPercent || profile.role === 'return') {
          return `${(parsed.value * 100).toFixed(3)}%`;
        }
        if (Math.abs(parsed.value) >= 10_000) {
          return parsed.value.toLocaleString(undefined, { maximumFractionDigits: 2 });
        }
        return Number.isInteger(parsed.value)
          ? parsed.value.toLocaleString()
          : parsed.value.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 4,
            });
      }
    }
    if (profile?.dataType === 'date') {
      const ts = parseDateCell(raw);
      if (ts !== null) {
        return new Date(ts).toISOString().slice(0, 10);
      }
    }
    return raw;
  };

  return (
    <InteractiveCard className="p-5 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            CSV Data Explorer
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
            <span>{rows.length.toLocaleString()} rows</span>
            <span aria-hidden="true">·</span>
            <span>{headers.length} columns</span>
            <span aria-hidden="true">·</span>
            <span>Range: {metadata.dateRange}</span>
            <span aria-hidden="true">·</span>
            <span>{metadata.typeSummary}</span>
            <span aria-hidden="true">·</span>
            <span>Mem: {formatMemory(estimatedMemoryBytes)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search CSV rows"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Filter rows..."
              className="w-44 rounded-lg border border-white/[0.1] bg-[#060A13] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((o) => !o)}
              aria-expanded={colMenuOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-400/40"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Columns ({visibleHeaders.length}/{headers.length})</span>
            </button>

            {colMenuOpen && (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-56 rounded-lg border border-white/15 bg-[#0B1222] p-2 shadow-2xl max-h-60 overflow-y-auto space-y-1">
                {headers.map((h) => {
                  const isVisible = !hiddenCols.has(h);
                  return (
                    <label
                      key={h}
                      className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs text-slate-200 hover:bg-white/[0.05] cursor-pointer"
                    >
                      <span className="truncate">{h}</span>
                      <input
                        type="checkbox"
                        checked={isVisible}
                        onChange={() => {
                          const next = new Set(hiddenCols);
                          if (isVisible && visibleHeaders.length > 1) {
                            next.add(h);
                          } else {
                            next.delete(h);
                          }
                          setHiddenCols(next);
                        }}
                        className="h-3.5 w-3.5 accent-blue-500"
                      />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-slate-400">
              <th className="py-2 pr-3 font-mono text-[11px] font-medium text-slate-500">#</th>
              {visibleHeaders.map(({ name, idx, profile }) => (
                <th key={name} className="py-2 pr-4 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort(idx)}
                    className={`inline-flex items-center gap-1 hover:text-white ${
                      profile?.dataType === 'number' ? 'justify-end' : ''
                    }`}
                  >
                    <span>{name}</span>
                    <ArrowDownUp
                      className={`h-3 w-3 ${
                        sortColIdx === idx ? 'text-blue-400' : 'text-slate-500'
                      }`}
                    />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleHeaders.length + 1}
                  className="py-6 text-center font-sans text-xs text-slate-400"
                >
                  No matching rows found.
                </td>
              </tr>
            ) : (
              pageRows.map((row, rIdx) => {
                const rowNumber = (safePage - 1) * pageSize + rIdx + 1;
                return (
                  <tr key={rowNumber} className="h-9 hover:bg-white/[0.02]">
                    <td className="pr-3 text-[11px] text-slate-500">{rowNumber}</td>
                    {visibleHeaders.map(({ name, idx, profile }) => (
                      <td
                        key={name}
                        className={`pr-4 whitespace-nowrap ${
                          profile?.dataType === 'number'
                            ? 'text-slate-200'
                            : 'font-sans text-slate-300'
                        }`}
                      >
                        {formatCell(row[idx] ?? '', profile)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded border border-white/[0.1] bg-[#060A13] px-2 py-1 font-mono text-xs text-white"
          >
            {[10, 25, 50].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="font-mono text-[11px] text-slate-500">
            Showing {filteredRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredRows.length)} of {filteredRows.length.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous CSV page"
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-slate-200 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </button>
          <span className="font-mono text-xs text-slate-300">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next CSV page"
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-slate-200 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </InteractiveCard>
  );
}
