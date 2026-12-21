import { useCallback, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Gauge,
  MessageCircle,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Waves,
} from 'lucide-react';
import { emitterFlowLpm } from '../../core/physics';
import { PRESET_DEFINITIONS } from '../../core/presets';
import { CLASS_NAMES } from '../../core/tinyml';
import type {
  AiStatus,
  DemoPresetKey,
  MLPInferenceResult,
  NaiveStatus,
  SimulationInputs,
  SimulationOutput,
  SystemDiagnosis,
} from '../../core/types';
import { VineyardTwinSvg } from '../VineyardTwinSvg';
import { ControlsDrawer } from '../twin/ControlsDrawer';

interface DigitalTwinTabProps {
  inputs: SimulationInputs;
  sim: SimulationOutput;
  mlp: MLPInferenceResult;
  diagnosis: SystemDiagnosis;
  activePreset: DemoPresetKey | null;
  pcGateEnabled: boolean;
  sensorNoise: boolean;
  isFlushing: boolean;
  onUpdateInput: <K extends keyof SimulationInputs>(key: K, value: SimulationInputs[K]) => void;
  onTogglePcGate: (enabled: boolean) => void;
  onToggleNoise: (enabled: boolean) => void;
  onSimulateFlush: () => void;
  onNavigateFarmerRoi: () => void;
}

function formatSigned(val: number, decimals = 1): string {
  const fixed = val.toFixed(decimals);
  return val >= 0 ? `+${fixed}` : fixed;
}

function getNaiveBadge(status: NaiveStatus): {
  bg: string;
  text: string;
  border: string;
  tag: string;
} {
  switch (status) {
    case 'false_alarm':
      return {
        bg: 'bg-red-500/12',
        text: 'text-red-300',
        border: 'border-red-500/40',
        tag: 'False Alarm',
      };
    case 'missed':
      return {
        bg: 'bg-amber-500/12',
        text: 'text-amber-300',
        border: 'border-amber-500/40',
        tag: 'Missed Fault',
      };
    case 'warn':
      return {
        bg: 'bg-amber-500/10',
        text: 'text-amber-200',
        border: 'border-amber-500/35',
        tag: 'Threshold Hit',
      };
    case 'ok':
    default:
      return {
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-300',
        border: 'border-emerald-500/35',
        tag: 'In Band',
      };
  }
}

function getAiBadge(status: AiStatus): {
  bg: string;
  text: string;
  border: string;
  dot: string;
  pill: string;
} {
  switch (status) {
    case 'danger':
      return {
        bg: 'bg-red-500/12',
        text: 'text-red-300',
        border: 'border-red-500/40',
        dot: 'bg-red-400',
        pill: 'border-red-500/45 bg-red-500/15 text-red-200',
      };
    case 'warn':
      return {
        bg: 'bg-amber-500/12',
        text: 'text-amber-300',
        border: 'border-amber-500/40',
        dot: 'bg-amber-400',
        pill: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
      };
    case 'gate':
      return {
        bg: 'bg-cyan-500/12',
        text: 'text-cyan-300',
        border: 'border-cyan-500/40',
        dot: 'bg-cyan-400',
        pill: 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200',
      };
    case 'ok':
    default:
      return {
        bg: 'bg-emerald-500/12',
        text: 'text-emerald-300',
        border: 'border-emerald-500/40',
        dot: 'bg-emerald-400',
        pill: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200',
      };
  }
}

function getClassBarColor(idx: number, isTop: boolean): string {
  if (!isTop) return 'bg-slate-600/80';
  switch (idx) {
    case 0:
      return 'bg-gradient-to-r from-emerald-500 to-cyan-400';
    case 1:
      return 'bg-gradient-to-r from-amber-500 to-yellow-400';
    case 2:
    case 3:
    case 4:
    default:
      return 'bg-gradient-to-r from-red-500 to-orange-400';
  }
}

function getDkTone(dkPct: number): string {
  if (Math.abs(dkPct) >= 15) {
    return 'border-red-500/45 bg-red-500/10 text-red-300';
  }
  if (Math.abs(dkPct) >= 5) {
    return 'border-amber-500/45 bg-amber-500/10 text-amber-300';
  }
  return 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300';
}

export function DigitalTwinTab({
  inputs,
  sim,
  mlp,
  diagnosis,
  activePreset,
  pcGateEnabled,
  sensorNoise,
  isFlushing,
  onUpdateInput,
  onTogglePcGate,
  onToggleNoise,
  onSimulateFlush,
  onNavigateFarmerRoi,
}: DigitalTwinTabProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const handleResetNormal = useCallback(() => {
    const normal = PRESET_DEFINITIONS.NORMAL.inputs;
    (Object.keys(normal) as Array<keyof SimulationInputs>).forEach((key) => {
      onUpdateInput(key, normal[key]);
    });
  }, [onUpdateInput]);

  const presetMeta = activePreset ? PRESET_DEFINITIONS[activePreset] : null;
  const isCustom = activePreset === null;
  const naiveStyle = getNaiveBadge(diagnosis.naiveVerdict.status);
  const aiStyle = getAiBadge(diagnosis.aiVerdict.status);

  // Exact Zone 1 (13 healthy laterals) vs Zone 2 (12 monitored laterals) split
  // guaranteed to sum strictly to sim.Q_lpm even under clogging, leaks, and sensor noise.
  let zone1Lpm = 0;
  let zone2Lpm = 0;
  if (sim.Q_lpm > 0 && sim.Q_lpm_true > 0) {
    const qHealthyRef = emitterFlowLpm(sim.H_sub_m_true, 0.0, inputs.emitterType) * (13 / 25);
    const noiseScale = sim.Q_lpm / sim.Q_lpm_true;
    zone1Lpm = Math.min(sim.Q_lpm, qHealthyRef * noiseScale);
    zone2Lpm = Math.max(0, sim.Q_lpm - zone1Lpm);
  }

  // Display rounding check guaranteeing z1Disp + z2Disp === totalDisp strictly
  const totalDisp = Number(sim.Q_lpm.toFixed(1));
  const zone1Disp = Math.min(totalDisp, Number(zone1Lpm.toFixed(1)));
  const zone2Disp = Math.max(0, Number((totalDisp - zone1Disp).toFixed(1)));

  return (
    <>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12 xl:items-stretch">
        {/* ================= HERO SIMULATION CARD (9/12 cols) ================= */}
        <section className="panel-card flex min-w-0 flex-col overflow-hidden rounded-xl p-2.5 xl:col-span-9">
          {/* Compact Single-Row Header Strip */}
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2D3D]/80 pb-2 lg:flex-nowrap">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[13.5px] font-semibold tracking-tight text-white">
                1-Acre Vineyard Digital Twin
              </h1>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${aiStyle.pill}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${aiStyle.dot}`} />
                {presetMeta ? presetMeta.shortLabel : 'Custom'}
              </span>
              <span className="hidden truncate text-[10.5px] text-slate-400 md:inline">
                25 Laterals &middot; 1,500 Emitters &middot; 63 mm PVC
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {inputs.clogFrac > 0.01 && (
                <button
                  type="button"
                  disabled={isFlushing}
                  onClick={onSimulateFlush}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/55 bg-gradient-to-r from-emerald-500/20 to-cyan-500/18 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.18)] transition hover:from-emerald-500/30 hover:to-cyan-500/26 disabled:cursor-wait disabled:opacity-70"
                >
                  <Waves className={`h-3.5 w-3.5 text-emerald-300 ${isFlushing ? 'animate-pulse' : ''}`} />
                  {isFlushing ? 'Flushing...' : 'Simulate 5-Min Flush'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleNoise(!sensorNoise)}
                aria-pressed={sensorNoise}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[10.5px] font-semibold transition ${
                  sensorNoise
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/22'
                    : 'border-[#243447] bg-[#0B1117] text-slate-300 hover:border-slate-500/70 hover:text-white'
                }`}
              >
                <Activity className={`h-3 w-3 ${sensorNoise ? 'text-amber-300' : 'text-slate-400'}`} />
                Noise: {sensorNoise ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-expanded={drawerOpen}
                className="relative inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-500/20 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
                Adjust Sliders
                {isCustom && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
                    title="Custom manual overrides active"
                  />
                )}
              </button>
            </div>
          </div>

          {/* Scaled Pure-SVG Isometric Digital Twin Canvas */}
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <VineyardTwinSvg
              sim={sim}
              aiStatus={diagnosis.aiVerdict.status}
              zone1Lpm={zone1Lpm}
              zone2Lpm={zone2Lpm}
            />
          </div>

          {/* Compact Docked Bottom Telemetry Strip */}
          <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117]/90 px-3 py-1.5 font-mono text-[11px] tabular-nums sm:grid-cols-5">
            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0">
              <span className="text-[9px] uppercase tracking-[0.09em] text-slate-400">
                Sub-Main P
              </span>
              <span className="font-semibold text-cyan-300">{sim.P_bar.toFixed(3)} bar</span>
            </div>
            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0">
              <span className="text-[9px] uppercase tracking-[0.09em] text-slate-400">
                Total Flow Q
              </span>
              <span className="font-semibold text-white">{totalDisp.toFixed(1)} LPM</span>
            </div>
            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0">
              <span className="text-[9px] uppercase tracking-[0.09em] text-slate-400">
                K_norm
              </span>
              <span className="font-semibold text-emerald-300">{sim.K_norm.toFixed(2)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0">
              <span className="text-[9px] uppercase tracking-[0.09em] text-slate-400">
                Zone 1 (13 lat)
              </span>
              <span className="font-semibold text-cyan-300">{zone1Disp.toFixed(1)} LPM</span>
            </div>
            <div className="col-span-2 flex items-baseline justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-start sm:gap-0">
              <span className="text-[9px] uppercase tracking-[0.09em] text-slate-400">
                Zone 2 (12 lat)
              </span>
              <span
                className={`font-semibold ${
                  inputs.clogFrac >= 0.15
                    ? 'text-red-300'
                    : inputs.clogFrac >= 0.05
                      ? 'text-amber-300'
                      : 'text-cyan-300'
                }`}
              >
                {zone2Disp.toFixed(1)} LPM
              </span>
            </div>
          </div>
        </section>

        {/* ================= COMPACT RIGHT TELEMETRY RAIL (3/12 cols) ================= */}
        <aside className="flex min-w-0 flex-col gap-1.5 xl:col-span-3 xl:min-w-[310px] 2xl:gap-2.5">
          {/* Card 1: Live Hydraulics */}
          <div className="panel-card rounded-xl p-2 2xl:p-3">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                <Gauge className="h-3.5 w-3.5 text-cyan-400" />
                Live Hydraulics
              </h2>
              <span className="font-mono text-[9px] text-slate-500">
                {sensorNoise ? 'NOISY 1.6 Hz' : 'EXACT MODEL'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {/* Flow Q */}
              <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-1.5 2xl:p-2">
                <div className="text-[9px] font-medium text-slate-400">Flow Q</div>
                <div className="mt-0.5 font-mono text-[15px] font-bold leading-none text-white tabular-nums 2xl:text-[16px]">
                  {sim.Q_lpm.toFixed(1)}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[9px] tabular-nums">
                  <span className="text-slate-500">LPM</span>
                  <span className={Math.abs(sim.dQ_pct) >= 10 ? 'text-amber-300' : 'text-slate-400'}>
                    {formatSigned(sim.dQ_pct)}%
                  </span>
                </div>
              </div>

              {/* Pressure P */}
              <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-1.5 2xl:p-2">
                <div className="text-[9px] font-medium text-slate-400">Pressure P</div>
                <div className="mt-0.5 font-mono text-[15px] font-bold leading-none text-cyan-300 tabular-nums 2xl:text-[16px]">
                  {sim.P_bar.toFixed(2)}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[9px] tabular-nums">
                  <span className="text-slate-500">bar</span>
                  <span className={sim.dP_pct <= -15 ? 'text-amber-300' : 'text-slate-400'}>
                    {formatSigned(sim.dP_pct)}%
                  </span>
                </div>
              </div>

              {/* Conductance dK */}
              <div className={`rounded-lg border p-1.5 2xl:p-2 ${getDkTone(sim.dK_pct)}`}>
                <div className="text-[9px] font-semibold opacity-90">dK</div>
                <div className="mt-0.5 font-mono text-[15px] font-bold leading-none tabular-nums 2xl:text-[16px]">
                  {formatSigned(sim.dK_pct)}%
                </div>
                <div className="mt-1 truncate text-[8.5px] opacity-80">Conductance</div>
              </div>
            </div>

            <div className="mt-1 flex items-center justify-between border-t border-[#1F2D3D]/80 pt-1 font-mono text-[9px] text-slate-400 tabular-nums">
              <span>&tau; = {sim.tau_decay_s.toFixed(1)} s</span>
              <span>Ripple = {(sim.pressure_ripple_bar * 1000).toFixed(1)} mbar</span>
              <span>Surge = {sim.startup_surge_ratio.toFixed(2)}&times;</span>
            </div>
          </div>

          {/* Card 2: Diagnostic Comparison (fixed min-h-[108px] prevents noisy layout bounce) */}
          <div className="panel-card rounded-xl p-2 2xl:p-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                Diagnostic Comparison
              </span>
              <span className="font-mono text-[9px] text-slate-500">{inputs.emitterType}</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {/* Naive Flow Sensor */}
              <div
                className={`flex min-h-[108px] flex-col rounded-lg border p-2 ${naiveStyle.bg} ${naiveStyle.border}`}
              >
                <span className="text-[9.5px] font-semibold text-slate-300">
                  Naive Flow Sensor
                </span>
                <div className={`mt-1 flex items-center gap-1 text-[11px] font-bold leading-tight ${naiveStyle.text}`}>
                  {diagnosis.naiveVerdict.status === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{diagnosis.naiveVerdict.label}</span>
                </div>
                <span
                  className={`mt-1 inline-block w-fit rounded bg-[#0B1117]/55 px-1.5 py-0.5 font-mono text-[9px] font-semibold ${naiveStyle.text}`}
                >
                  {naiveStyle.tag}
                </span>
                <p className="mt-1 text-[9.5px] leading-[1.25] text-slate-300/90">
                  {diagnosis.naiveVerdict.detail}
                </p>
              </div>

              {/* Hydraulic Signature AI */}
              <div
                className={`flex min-h-[108px] flex-col rounded-lg border p-2 ${aiStyle.bg} ${aiStyle.border}`}
              >
                <span className="text-[9.5px] font-semibold text-slate-200">
                  Hydraulic Signature AI
                </span>
                <div className={`mt-1 flex items-start gap-1 text-[10px] font-bold leading-[1.14] ${aiStyle.text}`}>
                  {diagnosis.aiVerdict.status === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : diagnosis.aiVerdict.status === 'danger' ? (
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{diagnosis.aiVerdict.label}</span>
                </div>
                <p className="mt-1 text-[9.5px] leading-[1.18] text-slate-200/90">
                  {diagnosis.aiVerdict.detail}
                </p>
              </div>
            </div>
          </div>

          {/* Card 3: TinyML MLP Confidence Bars */}
          <div className="panel-card rounded-xl p-2 2xl:p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold text-white">TinyML MLP</h2>
              <span className="font-mono text-[9px] text-cyan-300 tabular-nums">
                837 params &middot; 3.35 KB
              </span>
            </div>

            {diagnosis.aiVerdict.overrideKind === 'pc_gate' && (
              <div className="mb-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 px-2 py-0.5 text-[9px] font-medium leading-snug text-cyan-200">
                PC Gate Active (P &lt; 0.60 bar) &mdash; emitter diagnosis paused.
              </div>
            )}

            {diagnosis.aiVerdict.overrideKind === 'upstream_bottleneck' && (
              <div className="mb-1 rounded-md border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[9px] font-medium leading-snug text-amber-200">
                Upstream Bottleneck Override (dP &lt; -15%, healthy K).
              </div>
            )}

            <div className="space-y-1 2xl:space-y-1.5">
              {CLASS_NAMES.map((label, idx) => {
                const prob = mlp.probabilities[idx] ?? 0;
                const pct = prob * 100;
                const isTop = idx === mlp.predictedIndex;
                return (
                  <div key={label}>
                    <div className="mb-0.5 flex items-center justify-between text-[10px] leading-tight 2xl:text-[10.5px]">
                      <span className={isTop ? 'font-semibold text-white' : 'text-slate-400'}>
                        {label}
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          isTop ? 'font-bold text-white' : 'text-slate-400'
                        }`}
                      >
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#0B1117] ring-1 ring-inset ring-[#1F2D3D] 2xl:h-1.5">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ease-out ${getClassBarColor(
                          idx,
                          isTop,
                        )}`}
                        style={{ width: `${Math.max(pct, 0.5).toFixed(2)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 4: Farmer Alert Preview (Marathi Unicode) */}
          <div className="panel-card rounded-xl p-2 2xl:p-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                Farmer Alert Preview
              </span>
              <span className="font-mono text-[9px] text-slate-500">MR / EN</span>
            </div>

            <div className={`rounded-lg border p-1.5 2xl:p-2 ${aiStyle.bg} ${aiStyle.border}`}>
              <p className="font-devanagari text-[12px] font-semibold leading-snug text-white 2xl:text-[12.5px]">
                &ldquo;{diagnosis.marathiAlert.headline}&rdquo;
              </p>
              <p className="mt-0.5 text-[9.5px] leading-snug text-slate-300 2xl:text-[10px]">
                {diagnosis.marathiAlert.english}
              </p>
            </div>

            <button
              type="button"
              onClick={onNavigateFarmerRoi}
              className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#243447] bg-[#0D141D] px-3 py-1 text-[11px] font-medium text-cyan-200 transition hover:border-cyan-500/45 hover:bg-cyan-500/10 2xl:mt-2 2xl:py-1.5 2xl:text-[11.5px]"
            >
              View Full Alert &amp; ROI
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>
      </div>

      {/* Slide-Over Manual Controls Drawer */}
      <ControlsDrawer
        open={drawerOpen}
        inputs={inputs}
        sim={sim}
        aiStatus={diagnosis.aiVerdict.status}
        activePreset={activePreset}
        pcGateEnabled={pcGateEnabled}
        sensorNoise={sensorNoise}
        isFlushing={isFlushing}
        onClose={handleCloseDrawer}
        onUpdateInput={onUpdateInput}
        onTogglePcGate={onTogglePcGate}
        onToggleNoise={onToggleNoise}
        onSimulateFlush={onSimulateFlush}
        onResetNormal={handleResetNormal}
      />
    </>
  );
}
