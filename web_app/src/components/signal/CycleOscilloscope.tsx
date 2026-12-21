import { useState } from 'react';
import { HelpCircle, Waves, X } from 'lucide-react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import benchmarkMetrics from '../../data/benchmark_metrics.json';
import { PC_GATE_BAR, RIPPLE_BASELINE_BAR, SURGE_BASELINE, TAU_BASELINE_S } from '../../core/physics';
import type { CycleTransientPoint } from '../../core/waveforms';
import type { SimulationOutput } from '../../core/types';

interface CycleOscilloscopeProps {
  sim: SimulationOutput;
  cycleData: CycleTransientPoint[];
}

function formatTimeTick(tSec: number): string {
  if (tSec === 0) return '0s';
  if (tSec === 90) return '90s';
  return `${Math.round(tSec / 60)}m`;
}

function getTauTag(tauS: number, qLpm: number): { label: string; className: string } {
  if (qLpm <= 0.1) {
    return { label: 'Zero Flow', className: 'text-slate-400 border-slate-600/50 bg-slate-800/40' };
  }
  if (tauS >= 21.5) {
    return { label: 'Slow (Clog)', className: 'text-amber-300 border-amber-500/40 bg-amber-500/15' };
  }
  if (tauS <= 13.5) {
    return { label: 'Fast (Leak)', className: 'text-red-300 border-red-500/40 bg-red-500/15' };
  }
  return { label: 'Normal', className: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15' };
}

export function CycleOscilloscope({ sim, cycleData }: CycleOscilloscopeProps) {
  const [showKmInfo, setShowKmInfo] = useState(false);

  const km = benchmarkMetrics.korteweg_moens_speeds;
  const tauTag = getTauTag(sim.tau_decay_s, sim.Q_lpm);
  const isRippleElevated = sim.pressure_ripple_bar >= 0.022;

  const maxFlow = Math.max(200, Math.ceil((sim.Q_lpm * Math.max(sim.startup_surge_ratio, 1.0) + 15) / 20) * 20);
  const maxPressure = Math.max(2.2, Math.ceil((sim.P_bar * 1.35 + 0.1) * 10) / 10);

  return (
    <section className="panel-card rounded-xl p-4">
      {/* Header + Why Not Water-Hammer info toggle */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold tracking-tight text-white">
            4-Stage Irrigation Cycle Transient Signature
          </h2>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            Low-frequency cycle signatures (20&ndash;100 Hz) bypass viscoelastic polymer pipe damping
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowKmInfo((prev) => !prev)}
          aria-expanded={showKmInfo}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
            showKmInfo
              ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
              : 'border-[#243447] bg-[#0D141D] text-cyan-300 hover:border-cyan-500/45'
          }`}
        >
          {showKmInfo ? <X className="h-3.5 w-3.5" /> : <HelpCircle className="h-3.5 w-3.5" />}
          Why Not Water-Hammer?
        </button>
      </div>

      {/* Expandable Korteweg-Moens physics strip */}
      {showKmInfo && (
        <div className="mb-3 rounded-lg border border-cyan-500/35 bg-[#0C1622] p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-cyan-200">
            <Waves className="h-4 w-4 text-cyan-400" />
            Korteweg-Moens Wave Speeds (60 m round-trip) &mdash; Viscoelastic Polymer Damping
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-md border border-[#1F2D3D] bg-[#0B1117] px-3 py-2 font-mono text-[11px] tabular-nums">
              <div className="text-[10px] text-slate-400">DN50 Steel (Rigid)</div>
              <div className="mt-0.5 font-bold text-emerald-300">
                {km.DN50_steel.wave_speed_m_s.toLocaleString('en-US', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{' '}
                m/s
              </div>
              <div className="text-[10px] text-slate-500">
                60 m round-trip: {km.DN50_steel.round_trip_ms_60m.toFixed(1)} ms
              </div>
            </div>
            <div className="rounded-md border border-[#1F2D3D] bg-[#0B1117] px-3 py-2 font-mono text-[11px] tabular-nums">
              <div className="text-[10px] text-slate-400">63 mm PVC Sub-Main</div>
              <div className="mt-0.5 font-bold text-cyan-300">
                {km.PVC_63mm.wave_speed_m_s.toFixed(1)} m/s
              </div>
              <div className="text-[10px] text-slate-500">
                60 m round-trip: {km.PVC_63mm.round_trip_ms_60m.toFixed(1)} ms
              </div>
            </div>
            <div className="rounded-md border border-amber-500/35 bg-[#0B1117] px-3 py-2 font-mono text-[11px] tabular-nums">
              <div className="text-[10px] text-amber-300">16 mm LDPE Laterals</div>
              <div className="mt-0.5 font-bold text-amber-300">
                {km.LDPE_16mm.wave_speed_m_s.toFixed(1)} m/s
              </div>
              <div className="text-[10px] text-slate-500">
                60 m round-trip: {km.LDPE_16mm.round_trip_ms_60m.toFixed(1)} ms
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Soft LDPE drip lines (E = 0.25 GPa) absorb high-frequency kHz water-hammer echoes ~9&times;
            slower than steel pipes, masking micro-clog reflections. Low-frequency cycle signatures
            (&tau;_decay, startup fill surge, RMS ripple) survive viscoelastic damping reliably on a
            low-cost ESP32 node.
          </p>
        </div>
      )}

      {/* Main 2-part layout: Oscilloscope (~78%) + Cycle Metrics Sidebar (~22%) */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_235px]">
        <div className="flex flex-col">
          <div className="h-[275px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={cycleData} margin={{ top: 18, right: 12, left: -4, bottom: 4 }}>
                <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" vertical={false} />

                {/* 4 shaded irrigation cycle stage bands */}
                <ReferenceArea
                  x1={0}
                  x2={90}
                  yAxisId="p"
                  fill="#06B6D4"
                  fillOpacity={0.07}
                  label={{
                    value: '1. Startup & 90s Debounce',
                    position: 'insideTop',
                    fill: '#67E8F9',
                    fontSize: 9.5,
                  }}
                />
                <ReferenceArea
                  x1={90}
                  x2={540}
                  yAxisId="p"
                  fill="#10B981"
                  fillOpacity={0.055}
                  label={{
                    value: '2. Steady-State Window',
                    position: 'insideTop',
                    fill: '#6EE7B7',
                    fontSize: 9.5,
                  }}
                />
                <ReferenceArea
                  x1={540}
                  x2={660}
                  yAxisId="p"
                  fill="#F59E0B"
                  fillOpacity={0.08}
                  label={{
                    value: '3. Post-Shutoff Decay (τ)',
                    position: 'insideTop',
                    fill: '#FCD34D',
                    fontSize: 9.5,
                  }}
                />
                <ReferenceArea
                  x1={660}
                  x2={720}
                  yAxisId="p"
                  fill="#475569"
                  fillOpacity={0.08}
                  label={{
                    value: '4. Sleep',
                    position: 'insideTop',
                    fill: '#94A3B8',
                    fontSize: 9.5,
                  }}
                />

                <XAxis
                  dataKey="tSec"
                  type="number"
                  domain={[0, 720]}
                  ticks={[0, 90, 120, 240, 360, 480, 540, 600, 660, 720]}
                  tickFormatter={formatTimeTick}
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                />
                <YAxis
                  yAxisId="p"
                  orientation="left"
                  domain={[0, maxPressure]}
                  stroke="#06B6D4"
                  tick={{ fill: '#67E8F9', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  label={{
                    value: 'P (bar)',
                    angle: -90,
                    position: 'insideLeft',
                    offset: 12,
                    fill: '#67E8F9',
                    fontSize: 10,
                  }}
                />
                <YAxis
                  yAxisId="q"
                  orientation="right"
                  domain={[0, maxFlow]}
                  stroke="#F59E0B"
                  tick={{ fill: '#FCD34D', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  label={{
                    value: 'Q (LPM)',
                    angle: 90,
                    position: 'insideRight',
                    offset: 14,
                    fill: '#FCD34D',
                    fontSize: 10,
                  }}
                />

                {sim.inputs.emitterType === 'PC' && (
                  <ReferenceLine
                    yAxisId="p"
                    y={PC_GATE_BAR}
                    stroke="#22D3EE"
                    strokeDasharray="4 4"
                    label={{
                      value: 'PC Gate (0.60 bar)',
                      position: 'insideBottomLeft',
                      fill: '#67E8F9',
                      fontSize: 9.5,
                    }}
                  />
                )}

                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D141D',
                    borderColor: '#2A3B4E',
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'JetBrains Mono, monospace',
                    color: '#E2E8F0',
                  }}
                  labelFormatter={(val, payload) => {
                    const sec = Number(val);
                    const stageName = payload?.[0]?.payload?.stageLabel ?? '';
                    return `t = ${sec}s (${(sec / 60).toFixed(2)}m) · ${stageName}`;
                  }}
                  formatter={(val: number, name: string) => {
                    if (name === 'pBar') return [`${val.toFixed(3)} bar`, 'Active P'];
                    if (name === 'qLpm') return [`${val.toFixed(1)} LPM`, 'Active Q'];
                    if (name === 'pRefSlowClog') return [`${val.toFixed(3)} bar`, 'Ref: Slow Clog (38s)'];
                    if (name === 'pRefNormal') return [`${val.toFixed(3)} bar`, 'Ref: Normal (18s)'];
                    if (name === 'pRefFastLeak') return [`${val.toFixed(3)} bar`, 'Ref: Fast Leak (5.5s)'];
                    return [String(val), name];
                  }}
                />

                {/* Dashed Stage 3 Reference Decay Curves */}
                <Line
                  yAxisId="p"
                  type="monotone"
                  dataKey="pRefSlowClog"
                  stroke="#F59E0B"
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="p"
                  type="monotone"
                  dataKey="pRefNormal"
                  stroke="#10B981"
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="p"
                  type="monotone"
                  dataKey="pRefFastLeak"
                  stroke="#EF4444"
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />

                {/* Active Flow Q (Amber) & Pressure P (Cyan) */}
                <Line
                  yAxisId="q"
                  type="monotone"
                  dataKey="qLpm"
                  stroke="#F59E0B"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="p"
                  type="monotone"
                  dataKey="pBar"
                  stroke="#06B6D4"
                  strokeWidth={2.6}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Compact legend strip */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 px-2 font-mono text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-cyan-400" /> Active P (bar)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-amber-400" /> Active Q (LPM)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t border-dashed border-amber-400" /> Slow Clog (38s)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t border-dashed border-emerald-400" /> Normal (18s)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t border-dashed border-red-400" /> Fast Leak (5.5s)
            </span>
          </div>
        </div>

        {/* Cycle Metrics Sidebar (~22%) */}
        <div className="flex flex-col justify-between gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3 font-mono tabular-nums">
          <div className="border-b border-[#1F2D3D] pb-1.5 font-sans text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-300">
            Cycle Metrics
          </div>

          <div className="rounded-md border border-[#1A2533] bg-[#111923] px-2.5 py-2">
            <div className="font-sans text-[10px] text-slate-400">Startup Surge</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="text-sm font-bold text-amber-300">
                {sim.startup_surge_ratio.toFixed(2)}&times;
              </span>
              <span className="text-[10px] text-slate-500">base {SURGE_BASELINE.toFixed(2)}&times;</span>
            </div>
          </div>

          <div className="rounded-md border border-[#1A2533] bg-[#111923] px-2.5 py-2">
            <div className="font-sans text-[10px] text-slate-400">Steady Pressure</div>
            <div className="mt-0.5 text-sm font-bold text-cyan-300">{sim.P_bar.toFixed(3)} bar</div>
          </div>

          <div className="rounded-md border border-[#1A2533] bg-[#111923] px-2.5 py-2">
            <div className="font-sans text-[10px] text-slate-400">Steady Flow</div>
            <div className="mt-0.5 text-sm font-bold text-white">{sim.Q_lpm.toFixed(1)} LPM</div>
          </div>

          <div className="rounded-md border border-[#1A2533] bg-[#111923] px-2.5 py-2">
            <div className="flex items-center justify-between gap-1">
              <span className="font-sans text-[10px] text-slate-400">Shutoff Decay &tau;</span>
              <span
                className={`rounded border px-1.5 py-0.5 font-sans text-[9px] font-semibold ${tauTag.className}`}
              >
                {tauTag.label}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="text-sm font-bold text-slate-100">{sim.tau_decay_s.toFixed(1)} s</span>
              <span className="text-[10px] text-slate-500">base {TAU_BASELINE_S.toFixed(0)} s</span>
            </div>
          </div>

          <div className="rounded-md border border-[#1A2533] bg-[#111923] px-2.5 py-2">
            <div className="flex items-center justify-between gap-1">
              <span className="font-sans text-[10px] text-slate-400">Pressure Ripple</span>
              {isRippleElevated && (
                <span className="rounded border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 font-sans text-[9px] font-semibold text-red-300">
                  Elevated
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className={`text-sm font-bold ${isRippleElevated ? 'text-red-300' : 'text-slate-100'}`}>
                {sim.pressure_ripple_bar.toFixed(4)} bar
              </span>
              <span className="text-[10px] text-slate-500">
                RMS
              </span>
            </div>
            <div className="mt-0.5 text-[9.5px] text-slate-500">
              base {(RIPPLE_BASELINE_BAR * 1000).toFixed(0)} mbar
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
