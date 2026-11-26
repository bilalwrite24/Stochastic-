import {
  exportRawPathsCSV,
  exportSimulationCSV,
  type SimulationResult,
} from '../math/gbmEngine';

function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Delay revoke slightly so browser download handler completes cleanly
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSummaryCsv(simulation: SimulationResult, ticker: string): void {
  const csv = exportSimulationCSV(simulation, ticker);
  triggerCsvDownload(
    csv,
    `StockSim_${ticker}_summary_${simulation.config.horizonDays}d_${simulation.config.numPaths}paths.csv`
  );
}

export function downloadRawPathsCsv(simulation: SimulationResult, ticker: string): void {
  const csv = exportRawPathsCSV(simulation);
  triggerCsvDownload(
    csv,
    `StockSim_${ticker}_raw_paths_${simulation.config.numPaths}x${simulation.config.horizonDays}d.csv`
  );
}
