import type { HistoricalAnalysisReport } from './historicalAnalysis.ts';
import type { TechnicalAnalysisReport } from './technicalIndicators.ts';
import type { ForecastResult } from './forecastingEngine.ts';
import type { MarketDataset } from '../data/marketCatalog.ts';

export interface ResearchAssistantPayload {
  question: string;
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

export interface ResearchAssistantAnswer {
  mode: 'gemini' | 'rule_based';
  modeLabel: string;
  answer: string;
  keyMetricsUsed: Array<{ label: string; value: string }>;
  disclosure: string;
  notice?: string;
}

const STANDARD_DISCLOSURE =
  'Quantitative Research Disclosure: All outputs are derived from historical market observations and stochastic mathematical models under stationary assumptions. Probabilistic forecasts are scenario estimates—not guaranteed prices or personalized investment advice.';

export function generateRuleBasedResearchAnswer(
  payload: ResearchAssistantPayload,
  notice?: string
): ResearchAssistantAnswer {
  const { question, market, historical, technicals, forecast, comparison } = payload;
  const q = question.toLowerCase();
  const ccy = market.currency;
  const latestTech = technicals.latest;

  const cumPct = (historical.cumulativeReturn * 100).toFixed(2);
  const cagrPct = (historical.annualizedReturnCagr * 100).toFixed(2);
  const volPct = (historical.annualizedVolatility * 100).toFixed(2);
  const ddPct = (historical.maxDrawdown * 100).toFixed(2);
  const sharpe = historical.sharpeRatio.toFixed(2);
  const sortino = historical.sortinoRatio.toFixed(2);
  const var95 = historical.historicalVar95Pct.toFixed(2);
  const cvar95 = historical.historicalCvar95Pct.toFixed(2);

  const sections: string[] = [];

  if (q.includes('compar') && comparison) {
    sections.push(
      `**Multi-Asset Comparison (${market.symbol} vs ${comparison.symbol}):** Over their aligned trading history, ${market.symbol} posted a cumulative return of ${cumPct}% with ${volPct}% annualized volatility (Sharpe ${sharpe}), compared with ${comparison.symbol} at ${comparison.cumulativeReturnPct.toFixed(2)}% return and ${comparison.annualizedVolPct.toFixed(2)}% volatility (Sharpe ${comparison.sharpeRatio.toFixed(2)}).`
    );
    sections.push(
      `Their daily return Pearson correlation is ${comparison.correlation.toFixed(3)}, while maximum historical drawdowns were -${ddPct}% (${market.symbol}) vs -${comparison.maxDrawdownPct.toFixed(2)}% (${comparison.symbol}).`
    );
  } else if (q.includes('volatil') || q.includes('risk') || q.includes('drawdown') || q.includes('var')) {
    sections.push(
      `**Volatility & Tail-Risk Profile (${market.symbol}):** Based on ${historical.sampleCount} return observations (${historical.startDate} to ${historical.endDate}) from ${market.providerLabel}, ${market.symbol} exhibits ${volPct}% annualized log-return volatility.`
    );
    sections.push(
      `The worst peak-to-trough drawdown in this window was -${ddPct}% (${historical.maxDrawdownPeakDate} to ${historical.maxDrawdownTroughDate}). Daily 95% Historical VaR is -${var95}%, with 95% Conditional VaR (Expected Shortfall) at -${cvar95}%. Return skewness is ${historical.skewness.toFixed(2)} and excess kurtosis is ${historical.excessKurtosis.toFixed(2)} (positive kurtosis signals fatter tails than a Gaussian benchmark).`
    );
    if (latestTech?.atr14 !== null && latestTech?.atr14 !== undefined) {
      sections.push(
        `Near-term 14-day Wilder ATR stands at ${latestTech.atr14.toFixed(2)} ${ccy} (${((latestTech.atr14 / market.currentPrice) * 100).toFixed(2)}% of spot).`
      );
    }
  } else if (q.includes('forecast') || q.includes('scenario') || q.includes('project') || q.includes('future')) {
    if (forecast) {
      sections.push(
        `**Probabilistic Forecast Scenarios (${forecast.modelName}, ${forecast.horizonDays}d):** Starting from S₀ = ${market.currentPrice.toFixed(2)} ${ccy}, the median (P50) model-estimated trajectory reaches ${forecast.medianPrice.toFixed(2)} ${ccy}, with an expected value of ${forecast.expectedPrice.toFixed(2)} ${ccy}.`
      );
      sections.push(
        `The 80% scenario interval spans ${forecast.pessimisticPrice.toFixed(2)} ${ccy} (P10 pessimistic) to ${forecast.optimisticPrice.toFixed(2)} ${ccy} (P90 optimistic), while the wider 90% cone ranges from ${forecast.p5.toFixed(2)} to ${forecast.p95.toFixed(2)} ${ccy}. Model-implied probability of positive return is ${(forecast.probPositiveReturn * 100).toFixed(1)}% (and ${(forecast.probNegativeReturn * 100).toFixed(1)}% downside).`
      );
    } else {
      sections.push(`No active forecast horizon was supplied; run Forecasting Studio for ${market.symbol} to inspect P5–P95 bands.`);
    }
  } else if (q.includes('limit') || q.includes('assumption') || q.includes('weak')) {
    sections.push(
      `**Model Assumptions & Limitations (${market.symbol}):** Geometric Brownian Motion assumes constant drift (μ), constant volatility (σ), continuous trading without price jumps, and normally distributed daily log returns.`
    );
    sections.push(
      `In this empirical sample (${historical.sampleCount} bars), excess kurtosis is ${historical.excessKurtosis.toFixed(2)} and skewness is ${historical.skewness.toFixed(2)}, which deviates from ideal Gaussian behavior whenever earnings gaps, macro shocks, or liquidity droughts occur. Data source (${market.providerLabel}) is marked "${market.dataFreshness}" and "${market.adjustedStatus}".`
    );
  } else {
    // Comprehensive historical + technical + forecast synthesis
    sections.push(
      `**Historical Performance (${market.symbol} · ${market.exchange}):** From ${historical.startDate} to ${historical.endDate}, ${market.symbol} moved from ${historical.startPrice.toFixed(2)} to ${historical.endPrice.toFixed(2)} ${ccy} (${Number(cumPct) >= 0 ? '+' : ''}${cumPct}% cumulative, ${Number(cagrPct) >= 0 ? '+' : ''}${cagrPct}% CAGR). Annualized volatility is ${volPct}% with Sharpe ${sharpe} and Sortino ${sortino}.`
    );
    if (latestTech) {
      const rsiText = latestTech.rsi14 !== null ? `RSI(14) = ${latestTech.rsi14.toFixed(1)}` : 'RSI unavailable';
      const smaText =
        latestTech.sma20 !== null && latestTech.sma50 !== null
          ? `Price is ${latestTech.close >= latestTech.sma20 ? 'above' : 'below'} 20d SMA (${latestTech.sma20.toFixed(2)}) and ${latestTech.close >= latestTech.sma50 ? 'above' : 'below'} 50d SMA (${latestTech.sma50.toFixed(2)})`
          : 'Moving averages still warming up';
      sections.push(`**Technical Context:** ${rsiText}; ${smaText}.`);
    }
    if (forecast) {
      sections.push(
        `**${forecast.horizonDays}-Day Model Estimate (${forecast.modelName}):** Median P50 = ${forecast.medianPrice.toFixed(2)} ${ccy}, P10–P90 range = ${forecast.pessimisticPrice.toFixed(2)}–${forecast.optimisticPrice.toFixed(2)} ${ccy}, P(Return > 0) = ${(forecast.probPositiveReturn * 100).toFixed(1)}%.`
      );
    }
    if (comparison) {
      sections.push(
        `**Benchmark / Comparison (${comparison.symbol}):** Overlapping correlation = ${comparison.correlation.toFixed(3)}; ${comparison.symbol} cumulative return = ${comparison.cumulativeReturnPct.toFixed(2)}%.`
      );
    }
  }

  return {
    mode: 'rule_based',
    modeLabel: 'Deterministic Quantitative Analyst (Rule-Based Mode)',
    answer: sections.join('\n\n'),
    keyMetricsUsed: [
      { label: 'Provider', value: market.providerLabel },
      { label: 'Spot Price', value: `${market.currentPrice.toFixed(2)} ${ccy}` },
      { label: 'Cum. Return', value: `${Number(cumPct) >= 0 ? '+' : ''}${cumPct}%` },
      { label: 'Ann. Volatility', value: `${volPct}%` },
      { label: 'Max Drawdown', value: `-${ddPct}%` },
      { label: '95% Daily VaR', value: `-${var95}%` },
    ],
    disclosure: STANDARD_DISCLOSURE,
    notice,
  };
}
