import { DEMO_PRESET_KEYS, PRESET_DEFINITIONS } from '../core/presets';
import type { DemoPresetKey, TabId } from '../core/types';

interface TopBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  activePreset: DemoPresetKey | null;
  onSelectPreset: (preset: DemoPresetKey) => void;
}

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'digital_twin', label: 'Digital Twin' },
  { id: 'signal_lab', label: 'Signal & AI Lab' },
  { id: 'farmer_roi', label: 'Farmer UX & ROI' },
  { id: 'hardware_twin', label: 'Hardware Twin' },
];

function getPresetActiveClass(key: DemoPresetKey): string {
  switch (key) {
    case 'NORMAL':
      return 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.22)]';
    case 'VOLTAGE_SAG_15':
      return 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100 shadow-[0_0_16px_rgba(6,182,212,0.22)]';
    case 'EARLY_CLOG_10':
      return 'border-amber-400/80 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.28)]';
    case 'MIXED_CLOG_LEAK':
      return 'border-red-400/80 bg-red-500/20 text-red-100 shadow-[0_0_16px_rgba(239,68,68,0.25)]';
    case 'DIRTY_FILTER':
    default:
      return 'border-amber-400/75 bg-amber-500/18 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.22)]';
  }
}

function getPresetDotClass(key: DemoPresetKey): string {
  switch (key) {
    case 'NORMAL':
      return 'bg-emerald-400';
    case 'VOLTAGE_SAG_15':
      return 'bg-cyan-400';
    case 'EARLY_CLOG_10':
    case 'DIRTY_FILTER':
      return 'bg-amber-400';
    case 'MIXED_CLOG_LEAK':
    default:
      return 'bg-red-400';
  }
}

export function TopBar({
  activeTab,
  onSelectTab,
  activePreset,
  onSelectPreset,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F2D3D] bg-[#0B1117]/95 backdrop-blur-md">
      {/* Row 1: Brand, Navigation Tabs, Honest Badge */}
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-2.5 lg:flex-nowrap lg:px-5 lg:pt-0">
        {/* Left: Brand Identity */}
        <div className="flex min-w-0 items-center gap-2.5 py-2">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 shadow-[0_0_18px_rgba(6,182,212,0.18)]">
            <svg
              viewBox="0 0 28 28"
              className="h-5 w-5 text-cyan-400"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2.5 15.5h5l2.2-6.5 3.1 11 2.7-8 1.9 3.5h8.1"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="22.5" cy="8.5" r="2.2" fill="#10B981" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold tracking-tight text-white">
              Hydraulic Signature AI
            </div>
            <div className="truncate text-[10px] font-medium tracking-[0.14em] text-slate-400">
              IIEDC &bull; AISSMS IOIT &bull; UBA TESTBED
            </div>
          </div>
        </div>

        {/* Center: 4 Tabs */}
        <nav
          className="order-3 flex w-full items-center gap-1 overflow-x-auto border-t border-[#1F2D3D]/70 lg:order-2 lg:w-auto lg:gap-2 lg:border-t-0"
          aria-label="Primary sections"
        >
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative shrink-0 whitespace-nowrap px-3 py-3 text-[13px] font-medium transition-colors lg:px-4 lg:py-4 ${
                  isActive
                    ? 'text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.8)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Honest Simulation Badge */}
        <div className="order-2 flex shrink-0 items-center lg:order-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/12 px-3 py-1 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 led-pulse" />
            PHASE-1 PHYSICS SIMULATION
          </span>
        </div>
      </div>

      {/* Row 2: Slim Centered Demo Preset Strip */}
      <div className="border-t border-[#1F2D3D]/80 bg-[#0E151F]/90">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-center gap-2 px-4 py-1.5 lg:px-5">
          <span className="mr-1 text-[11px] font-medium tracking-wide text-slate-400">
            Demo Scenario:
          </span>
          {DEMO_PRESET_KEYS.map((key) => {
            const preset = PRESET_DEFINITIONS[key];
            const isSelected = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPreset(key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-all ${
                  isSelected
                    ? getPresetActiveClass(key)
                    : 'border-[#243447] bg-[#111923] text-slate-300 hover:border-slate-500/70 hover:text-white'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSelected ? getPresetDotClass(key) : 'bg-slate-500'
                  }`}
                />
                {preset.label}
              </button>
            );
          })}
          {activePreset === null && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-cyan-300">
              Custom
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
