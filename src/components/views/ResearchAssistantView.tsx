import { useState, type FormEvent } from 'react';
import { Bot, Send, ShieldAlert } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import type { MarketDataset } from '../../data/marketCatalog';
import type { HistoricalAnalysisReport } from '../../math/historicalAnalysis';
import type { TechnicalAnalysisReport } from '../../math/technicalIndicators';
import type { ForecastResult } from '../../math/forecastingEngine';
import type { ResearchAssistantAnswer } from '../../math/researchAssistant';

interface ResearchAssistantViewProps {
  market: MarketDataset;
  historical: HistoricalAnalysisReport;
  technicals: TechnicalAnalysisReport;
  forecast: ForecastResult | null;
  comparison?: {
    symbol: string;
    name: string;
    currency: string;
    cumulativeReturnPct: number;
    annualizedVolPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
    correlation: number;
  } | null;
}

const SUGGESTED_PROMPTS = [
  'Summarize historical performance, Sharpe/Sortino ratios, and current technical posture.',
  'Explain realized volatility regimes, maximum drawdown, skewness, and Historical VaR/CVaR tail risk.',
  'Analyze probabilistic forecast quantiles, uncertainty width, and upside/downside odds.',
  'Compare risk/return profile and correlation against the loaded comparison stock.',
  'What are the key mathematical assumptions and limitations of GBM forecasts on this dataset?',
];

export function ResearchAssistantView({
  market,
  historical,
  technicals,
  forecast,
  comparison,
}: ResearchAssistantViewProps) {
  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[0]);
  const [answer, setAnswer] = useState<ResearchAssistantAnswer | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/assistant/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          market,
          historical,
          technicals,
          forecast,
          comparison: comparison ?? null,
        }),
      });
      const json = (await res.json()) as ResearchAssistantAnswer & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setAnswer(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze active dataset.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runAnalysis(question);
  };

  return (
    <div className="space-y-6">
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Bot className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                AI Quantitative Research Assistant — {market.symbol}
              </h2>
              <p className="text-xs text-slate-400">
                Grounded strictly in loaded {market.symbol} historical series ({market.providerLabel}), technicals, and probabilistic forecast scenarios.
              </p>
            </div>
          </div>
          <div className="font-mono text-[11px] text-slate-400">
            {answer ? answer.modeLabel : 'Gemini / Rule-Based Grounding'}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about historical risk, volatility, technicals, forecasts, or assumptions..."
              aria-label="Quantitative research question"
              className="flex-1 rounded-lg border border-white/[0.1] bg-[#060A13] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isLoading || !question.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{isLoading ? 'Synthesizing…' : 'Analyze Active Data'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setQuestion(p);
                  void runAnalysis(p);
                }}
                className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-blue-400/40 hover:text-white"
              >
                {p}
              </button>
            ))}
          </div>
        </form>
      </InteractiveCard>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {answer && (
        <InteractiveCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <span className="font-mono text-xs font-semibold text-blue-300">
              {answer.modeLabel}
            </span>
            {answer.notice && (
              <span className="text-[11px] text-amber-300">{answer.notice}</span>
            )}
          </div>

          <div className="space-y-2.5 text-xs leading-relaxed text-slate-200">
            {answer.answer
              .split(/\n{2,}/)
              .filter(Boolean)
              .map((para, pIdx) => (
                <p key={pIdx}>
                  {para.split(/(\*\*[^*]+\*\*)/g).map((seg, sIdx) =>
                    seg.startsWith('**') && seg.endsWith('**') ? (
                      <strong key={sIdx} className="font-semibold text-white">
                        {seg.slice(2, -2)}
                      </strong>
                    ) : (
                      <span key={sIdx}>{seg}</span>
                    )
                  )}
                </p>
              ))}
          </div>

          {answer.keyMetricsUsed.length > 0 && (
            <div className="grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-4 sm:grid-cols-3 lg:grid-cols-6 font-mono text-xs tabular-nums">
              {answer.keyMetricsUsed.map((m) => (
                <div key={m.label}>
                  <div className="font-sans text-[11px] text-slate-400">{m.label}</div>
                  <div className="mt-0.5 font-semibold text-white">{m.value}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-start gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-slate-400">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>{answer.disclosure}</span>
          </div>
        </InteractiveCard>
      )}
    </div>
  );
}
