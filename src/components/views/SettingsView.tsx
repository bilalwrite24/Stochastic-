import { useState } from 'react';
import { Sliders, UserCheck } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import { DeveloperView } from '../DeveloperView';

interface SettingsViewProps {
  riskFreeRate: number;
  tradingDaysPerYear: number;
  prefer2D: boolean;
  onChangeRiskFreeRate: (r: number) => void;
  onChangeTradingDays: (days: number) => void;
  onChangePrefer2D: (prefer2D: boolean) => void;
  onSelectSymbol: (sym: string) => void;
}

export function SettingsView({
  riskFreeRate,
  tradingDaysPerYear,
  prefer2D,
  onChangeRiskFreeRate,
  onChangeTradingDays,
  onChangePrefer2D,
  onSelectSymbol,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<'preferences' | 'developer'>('preferences');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0B1222]/90 p-1">
          <button
            type="button"
            onClick={() => setSubTab('preferences')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'preferences'
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Platform &amp; Quantitative Settings</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('developer')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'developer'
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Developer Profile — Bilal Iqbal</span>
          </button>
        </div>
      </div>

      {subTab === 'preferences' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <InteractiveCard className="p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Quantitative Model Defaults
              </h2>
              <p className="text-xs text-slate-400">
                Global risk-free rate and annualization conventions shared across Historical, Forecasting, Monte Carlo, and Portfolio analytics
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <label htmlFor="set-rf" className="text-slate-300">
                  Annualized Risk-Free Rate (r_f)
                </label>
                <span className="font-mono text-blue-300">{(riskFreeRate * 100).toFixed(2)}%</span>
              </div>
              <input
                id="set-rf"
                type="range"
                min={0}
                max={0.22}
                step={0.0025}
                value={riskFreeRate}
                onChange={(e) => onChangeRiskFreeRate(Number(e.target.value))}
                className="quant-slider w-full"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onChangeRiskFreeRate(0.042)}
                  className="rounded border border-white/[0.1] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-blue-400/50"
                >
                  US Treasury (~4.2%)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRiskFreeRate(0.12)}
                  className="rounded border border-white/[0.1] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-emerald-400/50"
                >
                  PKR T-Bill Benchmark (~12.0%)
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs text-slate-300">Trading Days / Year Convention</div>
              <div className="grid grid-cols-3 gap-2">
                {[252, 260, 365].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => onChangeTradingDays(days)}
                    className={`rounded-lg border py-2 font-mono text-xs ${
                      tradingDaysPerYear === days
                        ? 'border-blue-500/60 bg-blue-600/25 text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-400'
                    }`}
                  >
                    {days} days
                  </button>
                ))}
              </div>
            </div>
          </InteractiveCard>

          <InteractiveCard className="p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Visualization &amp; Environment Notes
              </h2>
              <p className="text-xs text-slate-400">
                Performance and accessibility controls for 3D Three.js viewports and server-side API keys
              </p>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#060A13]/60 p-3.5 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-white">Prefer 2D Fallback Over 3D WebGL</div>
                <div className="text-[11px] text-slate-400">
                  Use lightweight vector charts for low-power devices or reduced motion preferences
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefer2D}
                onChange={(e) => onChangePrefer2D(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <div className="space-y-2 border-t border-white/[0.06] pt-4 text-xs">
              <div className="font-medium text-slate-200">Quick Market Switch</div>
              <div className="flex flex-wrap gap-2">
                {['HBL', 'MEBL', 'OGDC', 'AAPL', 'MSFT', 'SPY'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSelectSymbol(s)}
                    className="rounded-md border border-white/[0.1] bg-white/[0.03] px-3 py-1 font-mono text-xs text-slate-200 hover:border-blue-400/50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-[#060A13]/85 p-3 text-[11px] text-slate-400 space-y-1">
              <div className="font-medium text-slate-300">Server Environment Variables (.env)</div>
              <p>
                Configure <span className="font-mono text-slate-200">TWELVE_DATA_API_KEY</span>,{' '}
                <span className="font-mono text-slate-200">ALPHA_VANTAGE_API_KEY</span>, and{' '}
                <span className="font-mono text-slate-200">GEMINI_API_KEY</span> on the server. PSX Data API runs keyless automatically.
              </p>
            </div>
          </InteractiveCard>
        </div>
      ) : (
        <DeveloperView />
      )}
    </div>
  );
}
