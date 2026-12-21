import { useEffect } from 'react';
import { Activity, RotateCcw, SlidersHorizontal, Waves, X } from 'lucide-react';
import { PRESET_DEFINITIONS } from '../../core/presets';
import type {
  AiStatus,
  DemoPresetKey,
  EmitterType,
  SimulationInputs,
  SimulationOutput,
} from '../../core/types';

interface ControlsDrawerProps {
  open: boolean;
  inputs: SimulationInputs;
  sim: SimulationOutput;
  aiStatus: AiStatus;
  activePreset: DemoPresetKey | null;
  pcGateEnabled: boolean;
  sensorNoise: boolean;
  isFlushing: boolean;
  onClose: () => void;
  onUpdateInput: <K extends keyof SimulationInputs>(key: K, value: SimulationInputs[K]) => void;
  onTogglePcGate: (enabled: boolean) => void;
  onToggleNoise: (enabled: boolean) => void;
  onSimulateFlush: () => void;
  onResetNormal: () => void;
}

function getStatusDotClass(status: AiStatus): string {
  switch (status) {
    case 'danger':
      return 'bg-red-400';
    case 'warn':
      return 'bg-amber-400';
    case 'gate':
      return 'bg-cyan-400';
    case 'ok':
    default:
      return 'bg-emerald-400';
  }
}

export function ControlsDrawer({
  open,
  inputs,
  sim,
  aiStatus,
  activePreset,
  pcGateEnabled,
  sensorNoise,
  isFlushing,
  onClose,
  onUpdateInput,
  onTogglePcGate,
  onToggleNoise,
  onSimulateFlush,
  onResetNormal,
}: ControlsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const presetMeta = activePreset ? PRESET_DEFINITIONS[activePreset] : null;
  const isNormal = activePreset === 'NORMAL';

  return (
    <div
      className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${
        open ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Simulation controls drawer"
      aria-hidden={!open}
    >
      {/* Soft translucent backdrop keeps the live vineyard animating visibly */}
      <button
        type="button"
        tabIndex={open ? 0 : -1}
        aria-label="Close controls drawer"
        onClick={onClose}
        className={`absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-over panel from the left */}
      <aside
        className={`relative z-10 flex h-full w-full max-w-[360px] flex-col border-r border-[#24364B] bg-gradient-to-b from-[#111A26] via-[#0D151F] to-[#0A1018] shadow-[16px_0_48px_rgba(0,0,0,0.62)] transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1F2F42] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-500/35 bg-cyan-500/12">
              <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
            </span>
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-white">
                Simulation Controls
              </h2>
              <p className="font-mono text-[9.5px] text-slate-400">
                {inputs.emitterType} Mode &middot; Live Hydraulic Overrides
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close controls"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#243447] bg-[#0B1117] text-slate-300 transition hover:border-cyan-500/45 hover:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body (compact enough that all controls fit cleanly at 768px height) */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-2.5">
          {/* Active Scenario Summary */}
          <div className="rounded-lg border border-[#243447] bg-[#0B1117]/90 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${getStatusDotClass(aiStatus)}`} />
                <span className="text-xs font-semibold text-white">
                  {presetMeta ? presetMeta.label : 'Custom Scenario'}
                </span>
              </div>
              <span className="rounded border border-[#243447] bg-[#111923] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-300">
                {presetMeta ? 'PRESET' : 'CUSTOM'}
              </span>
            </div>
            <p className="mt-1 text-[10.5px] leading-snug text-slate-400">
              {presetMeta
                ? presetMeta.description
                : 'Manual hydraulic overrides active. Watch vineyard flow and dK respond live.'}
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-2 border-t border-[#1F2D3D] pt-1.5 font-mono text-[9.5px] tabular-nums">
              <div>
                <span className="text-slate-500">Pump </span>
                <span className="font-semibold text-slate-200">{inputs.voltageV.toFixed(0)}V</span>
              </div>
              <div>
                <span className="text-slate-500">RPM </span>
                <span className="font-semibold text-slate-200">{(sim.nSpeed * 100).toFixed(0)}%</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Lift </span>
                <span className="font-semibold text-slate-200">{inputs.hStaticM.toFixed(1)}m</span>
              </div>
            </div>
          </div>

          {/* Emitter Mode Toggle (NPC / PC) + PC Gate */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117]/80 p-2.5">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-300">
                Emitter Mode
              </span>
              <span className="font-mono text-[9.5px] text-slate-500">
                {inputs.emitterType === 'PC' ? 'x = 0.04 (regulated)' : 'x = 0.50 (orifice)'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#1F2D3D] bg-[#111923] p-1">
              {(['NPC', 'PC'] as const satisfies readonly EmitterType[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateInput('emitterType', mode)}
                  className={`rounded-md py-1 font-mono text-[11px] font-semibold transition ${
                    inputs.emitterType === mode
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/45'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {inputs.emitterType === 'PC' && (
              <button
                type="button"
                onClick={() => onTogglePcGate(!pcGateEnabled)}
                aria-pressed={pcGateEnabled}
                className="mt-2 flex w-full items-center justify-between rounded-lg border border-[#243447] bg-[#111923] px-2.5 py-1.5 text-[11px] transition hover:border-cyan-500/40"
              >
                <span className="text-slate-200">PC Gate (P &ge; 0.60 bar)</span>
                <span
                  className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors ${
                    pcGateEnabled ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                      pcGateEnabled ? 'translate-x-[17px]' : 'translate-x-[2px]'
                    }`}
                  />
                </span>
              </button>
            )}
          </div>

          {/* All 5 Manual Sliders */}
          <div className="space-y-2.5 rounded-lg border border-[#1F2D3D] bg-[#0B1117]/80 p-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-300">
              Manual Hydraulic Parameters
            </div>

            {/* 1. Emitter Clogging */}
            <label className="block">
              <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                <span className="text-slate-200">Emitter Clogging</span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums">
                  {Math.round(inputs.clogFrac * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={1}
                value={Math.round(inputs.clogFrac * 100)}
                onChange={(e) => onUpdateInput('clogFrac', Number(e.target.value) / 100)}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#F59E0B' }}
              />
            </label>

            {/* 2. MSEDCL Grid Voltage */}
            <label className="block">
              <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                <span className="text-slate-200">MSEDCL Grid Voltage</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    inputs.voltageV < 380 ? 'text-amber-300' : 'text-cyan-300'
                  }`}
                >
                  {inputs.voltageV.toFixed(0)} V
                </span>
              </div>
              <input
                type="range"
                min={340}
                max={460}
                step={1}
                value={Math.round(inputs.voltageV)}
                onChange={(e) => onUpdateInput('voltageV', Number(e.target.value))}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#06B6D4' }}
              />
            </label>

            {/* 3. Borewell Static Lift */}
            <label className="block">
              <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                <span className="text-slate-200">Borewell Static Lift</span>
                <span className="font-mono font-semibold text-sky-300 tabular-nums">
                  {inputs.hStaticM.toFixed(1)} m
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={25}
                step={0.5}
                value={inputs.hStaticM}
                onChange={(e) => onUpdateInput('hStaticM', Number(e.target.value))}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#38BDF8' }}
              />
            </label>

            {/* 4. Lateral Leak */}
            <label className="block">
              <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                <span className="text-slate-200">Lateral Leak</span>
                <span className="font-mono font-semibold text-red-300 tabular-nums">
                  {inputs.leakLpmNominal.toFixed(0)} LPM
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={1}
                value={Math.round(inputs.leakLpmNominal)}
                onChange={(e) => onUpdateInput('leakLpmNominal', Number(e.target.value))}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#EF4444' }}
              />
            </label>

            {/* 5. Filter Fouling */}
            <label className="block">
              <div className="mb-0.5 flex items-center justify-between text-[11.5px]">
                <span className="text-slate-200">Filter Fouling</span>
                <span className="font-mono font-semibold text-amber-200 tabular-nums">
                  {Math.round(inputs.filterFouling * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(inputs.filterFouling * 100)}
                onChange={(e) => onUpdateInput('filterFouling', Number(e.target.value) / 100)}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#D97706' }}
              />
            </label>
          </div>

          {/* Sensor Noise Toggle */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117]/80 p-2.5">
            <button
              type="button"
              onClick={() => onToggleNoise(!sensorNoise)}
              aria-pressed={sensorNoise}
              className="flex w-full items-center justify-between text-xs transition hover:text-white"
            >
              <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                <Activity className="h-3.5 w-3.5 text-slate-400" />
                Sensor Noise
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                  sensorNoise
                    ? 'border border-amber-500/45 bg-amber-500/15 text-amber-300'
                    : 'border border-[#243447] bg-[#111923] text-slate-400'
                }`}
              >
                {sensorNoise ? 'ON' : 'OFF'}
              </span>
            </button>
            <p className="mt-1 text-[9.5px] leading-snug text-slate-500">
              {sensorNoise
                ? 'Live telemetry jitter (600 ms). Pipe flow stays silky smooth.'
                : 'Deterministic physics mode (recommended for demos).'}
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="space-y-1.5 border-t border-[#1F2F42] bg-[#0B1117]/95 px-3.5 py-2.5">
          {inputs.clogFrac > 0.01 && (
            <button
              type="button"
              disabled={isFlushing}
              onClick={onSimulateFlush}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/18 px-3 py-1.5 text-xs font-semibold text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.16)] transition hover:bg-emerald-500/28 disabled:cursor-wait disabled:opacity-70"
            >
              <Waves className={`h-3.5 w-3.5 ${isFlushing ? 'animate-pulse' : ''}`} />
              {isFlushing ? 'Flushing Laterals...' : 'Simulate 5-Min Flush'}
            </button>
          )}
          <button
            type="button"
            disabled={isNormal}
            onClick={onResetNormal}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#243447] bg-[#111923] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/45 hover:bg-cyan-500/10 hover:text-cyan-100 disabled:cursor-default disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Normal
          </button>
        </div>
      </aside>
    </div>
  );
}
