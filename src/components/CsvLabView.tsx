import { useMemo, useRef, useState } from 'react';
import { Activity, BarChart3, Database, Sparkles, Table } from 'lucide-react';
import {
  computeFinancialSeriesMetrics,
  generateSampleFinancialCsv,
  generateSampleGeneralCsv,
  inspectDataQuality,
  parseCsvTextAsync,
  parseCsvTextSync,
  previewDataCleaning,
  profileAndDetectSchema,
  type CleaningOptions,
  type CsvSchemaMapping,
  type ParsedCsvDataset,
} from '../math/csvIntelligence';
import { CsvUploadZone } from './csv/CsvUploadZone';
import { CsvSchemaMapper } from './csv/CsvSchemaMapper';
import { CsvCleaningPanel } from './csv/CsvCleaningPanel';
import { CsvDataExplorer } from './csv/CsvDataExplorer';
import { CsvStatisticsPanel } from './csv/CsvStatisticsPanel';
import { CsvAutoVisualizations } from './csv/CsvAutoVisualizations';
import { CsvMonteCarloPanel } from './csv/CsvMonteCarloPanel';
import { InteractiveCard } from './InteractiveCard';

type LabSubTab = 'schema' | 'explorer' | 'stats' | 'simulate';

const DEFAULT_CLEANING_OPTIONS: CleaningOptions = {
  removeDuplicates: true,
  removeInvalidDates: true,
  numericMissingStrategy: 'ffill',
  removeNegativePrices: true,
  removeOutliers: false,
};

export function CsvLabView() {
  const [rawDataset, setRawDataset] = useState<ParsedCsvDataset | null>(null);
  const [cleanedRows, setCleanedRows] = useState<string[][] | null>(null);
  const [mappingOverride, setMappingOverride] = useState<CsvSchemaMapping | null>(null);
  const [cleaningOptions, setCleaningOptions] = useState<CleaningOptions>(DEFAULT_CLEANING_OPTIONS);
  const [isParsing, setIsParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<LabSubTab>('schema');
  const [riskFreeRate, setRiskFreeRate] = useState(0.042);

  const abortRef = useRef<AbortController | null>(null);

  const activeRows = cleanedRows ?? rawDataset?.rows ?? [];

  const schemaState = useMemo(() => {
    if (!rawDataset) return null;
    return profileAndDetectSchema(rawDataset.headers, activeRows);
  }, [rawDataset, activeRows]);

  const effectiveMapping = mappingOverride ?? schemaState?.mapping ?? null;

  const qualityReport = useMemo(() => {
    if (!rawDataset || !schemaState || !effectiveMapping) return null;
    return inspectDataQuality(rawDataset.headers, rawDataset.rows, schemaState.profiles, effectiveMapping);
  }, [rawDataset, schemaState, effectiveMapping]);

  const cleaningPreview = useMemo(() => {
    if (!rawDataset || !schemaState || !effectiveMapping) return null;
    return previewDataCleaning(
      rawDataset.headers,
      rawDataset.rows,
      schemaState.profiles,
      effectiveMapping,
      cleaningOptions
    );
  }, [rawDataset, schemaState, effectiveMapping, cleaningOptions]);

  const financialMetrics = useMemo(() => {
    if (!rawDataset || !effectiveMapping) return null;
    return computeFinancialSeriesMetrics(
      rawDataset.headers,
      activeRows,
      effectiveMapping,
      riskFreeRate
    );
  }, [rawDataset, activeRows, effectiveMapping, riskFreeRate]);

  const initializeParsedDataset = (parsed: ParsedCsvDataset) => {
    setRawDataset(parsed);
    setCleanedRows(null);
    setMappingOverride(null);
    setUploadError(null);
    setActiveSubTab('schema');
  };

  const handleFileSelected = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv' && file.type !== '') {
      setUploadError('Please upload a valid .csv file.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsParsing(true);
    setParseProgress(8);
    setUploadError(null);

    try {
      const text = await file.text();
      if (controller.signal.aborted) {
        throw new Error('CSV upload was cancelled.');
      }
      setParseProgress(35);
      const parsed = await parseCsvTextAsync(text, file.name, file.size, {
        onProgress: setParseProgress,
        signal: controller.signal,
      });
      initializeParsedDataset(parsed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadSampleFinancial = () => {
    try {
      const parsed = parseCsvTextSync(generateSampleFinancialCsv(), 'sample_equity_ohlcv.csv');
      initializeParsedDataset(parsed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load sample CSV.');
    }
  };

  const handleLoadSampleGeneral = () => {
    try {
      const parsed = parseCsvTextSync(generateSampleGeneralCsv(), 'sample_marketing_metrics.csv');
      initializeParsedDataset(parsed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load sample CSV.');
    }
  };

  const handleCancelUpload = () => {
    abortRef.current?.abort();
    setIsParsing(false);
    setParseProgress(0);
    setUploadError('CSV upload cancelled by user.');
  };

  const handleRemoveDataset = () => {
    setRawDataset(null);
    setCleanedRows(null);
    setMappingOverride(null);
    setUploadError(null);
  };

  return (
    <div className="space-y-6">
      <CsvUploadZone
        dataset={rawDataset}
        isParsing={isParsing}
        progress={parseProgress}
        error={uploadError}
        isCleaned={cleanedRows !== null}
        activeRowCount={activeRows.length}
        onFileSelected={handleFileSelected}
        onLoadSampleFinancial={handleLoadSampleFinancial}
        onLoadSampleGeneral={handleLoadSampleGeneral}
        onCancelUpload={handleCancelUpload}
        onRemoveDataset={handleRemoveDataset}
      />

      {rawDataset && schemaState && effectiveMapping && qualityReport && cleaningPreview && (
        <>
          {/* Lab Sub-Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="CSV Intelligence Lab Sections"
              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B1222]/90 p-1"
            >
              {[
                { id: 'schema' as const, label: 'Schema & Cleaning', icon: Sparkles },
                { id: 'explorer' as const, label: 'Data Explorer', icon: Table },
                { id: 'stats' as const, label: 'Statistics & Charts', icon: BarChart3 },
                { id: 'simulate' as const, label: 'CSV Monte Carlo Lab', icon: Activity },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeSubTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveSubTab(tab.id)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
              <Database className="h-3.5 w-3.5 text-blue-400" />
              <span>
                Active Dataset: {rawDataset.fileName} ({activeRows.length.toLocaleString()} rows)
              </span>
            </div>
          </div>

          {activeSubTab === 'schema' && (
            <div className="space-y-6">
              <CsvSchemaMapper
                profiles={schemaState.profiles}
                mapping={effectiveMapping}
                onChangeMapping={(next) => {
                  setMappingOverride(next);
                }}
              />
              <CsvCleaningPanel
                headers={rawDataset.headers}
                report={qualityReport}
                options={cleaningOptions}
                preview={cleaningPreview}
                isCleanedApplied={cleanedRows !== null}
                onChangeOptions={setCleaningOptions}
                onApplyCleaning={() => setCleanedRows(cleaningPreview.cleanedRows)}
                onRevertRaw={() => setCleanedRows(null)}
              />
            </div>
          )}

          {activeSubTab === 'explorer' && (
            <CsvDataExplorer
              headers={rawDataset.headers}
              rows={activeRows}
              profiles={schemaState.profiles}
              mapping={effectiveMapping}
              estimatedMemoryBytes={rawDataset.estimatedMemoryBytes}
            />
          )}

          {activeSubTab === 'stats' && (
            <div className="space-y-6">
              <CsvStatisticsPanel
                rows={activeRows}
                profiles={schemaState.profiles}
                financialMetrics={financialMetrics}
                riskFreeRate={riskFreeRate}
                onChangeRiskFreeRate={setRiskFreeRate}
              />
              <CsvAutoVisualizations
                headers={rawDataset.headers}
                rows={activeRows}
                profiles={schemaState.profiles}
                mapping={effectiveMapping}
              />
            </div>
          )}

          {activeSubTab === 'simulate' && (
            financialMetrics ? (
              <CsvMonteCarloPanel
                fileName={rawDataset.fileName}
                columnLabel={
                  effectiveMapping.analysisMode === 'price'
                    ? effectiveMapping.priceColumn ?? 'Price'
                    : effectiveMapping.returnColumn ?? 'Return'
                }
                metrics={financialMetrics}
                riskFreeRate={riskFreeRate}
              />
            ) : (
              <InteractiveCard className="p-6 text-center space-y-3">
                <h3 className="font-display text-base font-semibold text-white">
                  Financial Price or Return Series Required for GBM Simulation
                </h3>
                <p className="mx-auto max-w-xl text-xs leading-relaxed text-slate-400">
                  The active dataset ({rawDataset.fileName}) is currently classified as non-financial data. To prevent invalid stochastic projections on arbitrary numbers, confirm a Price or Return column under Schema &amp; Cleaning first.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('schema')}
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-500/35 bg-blue-500/12 px-4 py-2 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
                >
                  Open Schema &amp; Column Mapping
                </button>
              </InteractiveCard>
            )
          )}
        </>
      )}
    </div>
  );
}
