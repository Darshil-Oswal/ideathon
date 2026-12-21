import { useMemo } from 'react';
import { ShieldCheck, Zap } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import benchmarkMetrics from '../../data/benchmark_metrics.json';
import type { EmitterType, SimulationInputs, SimulationOutput } from '../../core/types';

interface PcGatingCardProps {
  inputs: SimulationInputs;
  sim: SimulationOutput;
  pcGateEnabled: boolean;
  onChangeEmitterType: (mode: EmitterType) => void;
  onTogglePcGate: (enabled: boolean) => void;
  onTestPcSag: () => void;
}

export function PcGatingCard({
  inputs,
  sim,
  pcGateEnabled,
  onChangeEmitterType,
  onTogglePcGate,
  onTestPcSag,
}: PcGatingCardProps) {
  const pcBench = benchmarkMetrics.pc_gating_benchmark;

  const chartData = useMemo(() => {
    return pcBench.clog_levels_pct.map((clogPct, i) => ({
      clogPct,
      gatedPc: Math.round((pcBench.recall.gated_pc[i] ?? 0) * 10000) / 100,
      npc: Math.round((pcBench.recall.npc[i] ?? 0) * 10000) / 100,
      ungatedPc: Math.round((pcBench.recall.ungated_pc[i] ?? 0) * 10000) / 100,
    }));
  }, [pcBench]);

  const currentClogPct = Math.round(inputs.clogFrac * 1000) / 10;
  const showClogMarker = currentClogPct >= 0 && currentClogPct <= 12;
  const isGateBlockingNow =
    inputs.emitterType === 'PC' && pcGateEnabled && sim.P_bar < 0.6;

  return (
    <div className="panel-card flex flex-col rounded-xl p-4">
      {/* Header */}
      <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
            PC Emitter Pressure-Regime Gating
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Recall at 5% FPR under random voltage &amp; lift drift (simulated)
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
            isGateBlockingNow
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
              : inputs.emitterType === 'PC' && !pcGateEnabled
                ? 'border-red-500/45 bg-red-500/15 text-red-300'
                : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
          }`}
        >
          <ShieldCheck className="h-3 w-3" />
          {isGateBlockingNow
            ? `GATED (${sim.P_bar.toFixed(2)} bar)`
            : inputs.emitterType === 'PC' && !pcGateEnabled
              ? 'UNGATED PC'
              : `${inputs.emitterType} · ${sim.P_bar.toFixed(2)} bar`}
        </span>
      </div>

      {/* Compact interactive control strip synced to global App.tsx state */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117] px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#243447] bg-[#111923] p-0.5 font-mono text-[10.5px]">
            {(['NPC', 'PC'] as const satisfies readonly EmitterType[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeEmitterType(mode)}
                className={`rounded px-2 py-0.5 font-semibold transition ${
                  inputs.emitterType === mode
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onTogglePcGate(!pcGateEnabled)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10.5px] font-semibold transition ${
              pcGateEnabled
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : 'border-red-500/40 bg-red-500/12 text-red-300'
            }`}
          >
            Gate: {pcGateEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={onTestPcSag}
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
        >
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          Test PC Sag
        </button>
      </div>

      {/* Recharts recall comparison curve directly from benchmark_metrics.json */}
      <div className="h-[222px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 2 }}>
            <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" vertical={false} />
            <ReferenceArea
              x1={4}
              x2={8}
              fill="#06B6D4"
              fillOpacity={0.11}
              label={{
                value: 'Target Early Warning',
                position: 'insideTop',
                fill: '#67E8F9',
                fontSize: 9.5,
              }}
            />
            <XAxis
              dataKey="clogPct"
              type="number"
              domain={[0, 12]}
              ticks={[0, 2, 4, 6, 8, 10, 12]}
              tickFormatter={(v) => `${v}%`}
              stroke="#64748B"
              tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            />
            <YAxis
              domain={[0, 105]}
              ticks={[0, 25, 50, 75, 95, 100]}
              tickFormatter={(v) => `${v}%`}
              stroke="#64748B"
              tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0D141D',
                borderColor: '#2A3B4E',
                borderRadius: '8px',
                fontSize: '11px',
                fontFamily: 'JetBrains Mono, monospace',
                color: '#E2E8F0',
              }}
              labelFormatter={(v) => `Clogging Severity: ${v}%`}
              formatter={(v: number, name: string) => [`${v.toFixed(1)}%`, name]}
            />
            <Legend
              wrapperStyle={{ fontSize: '10px', fontFamily: 'Inter, sans-serif', paddingTop: '2px' }}
            />
            <ReferenceLine
              y={95}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              label={{
                value: '95% Target Recall',
                position: 'insideBottomLeft',
                fill: '#CBD5E1',
                fontSize: 9.5,
              }}
            />
            {showClogMarker && (
              <ReferenceLine
                x={currentClogPct}
                stroke="#F59E0B"
                strokeWidth={1.6}
                strokeDasharray="3 3"
                label={{
                  value: `${currentClogPct.toFixed(0)}%`,
                  position: 'insideBottomRight',
                  fill: '#FCD34D',
                  fontSize: 9.5,
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="gatedPc"
              name="Gated PC (P ≥ 0.60 bar)"
              stroke="#06B6D4"
              strokeWidth={2.8}
              dot={{ r: 2.5, fill: '#06B6D4' }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="npc"
              name="NPC (x = 0.50)"
              stroke="#10B981"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="ungatedPc"
              name="Ungated PC (Failed)"
              stroke="#EF4444"
              strokeWidth={2.2}
              dot={{ r: 2.2, fill: '#EF4444' }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Exact 5% FPR threshold & 6% recall footer strip from benchmark_metrics.json */}
      <div className="mt-2 space-y-1.5">
        <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
          <div className="rounded-md border border-cyan-500/35 bg-[#0B1117] px-2 py-1.5">
            <div className="text-[9px] text-cyan-300">Gated PC (6% clog)</div>
            <div className="font-bold text-white">
              {(pcBench.recall_at_6pct.gated_pc * 100).toFixed(1)}%
            </div>
            <div className="text-[8.5px] text-slate-500">
              thr {pcBench.thresholds_dK_pct.gated_pc.toFixed(2)}%
            </div>
          </div>
          <div className="rounded-md border border-emerald-500/35 bg-[#0B1117] px-2 py-1.5">
            <div className="text-[9px] text-emerald-300">NPC (6% clog)</div>
            <div className="font-bold text-white">
              {(pcBench.recall_at_6pct.npc * 100).toFixed(1)}%
            </div>
            <div className="text-[8.5px] text-slate-500">
              thr {pcBench.thresholds_dK_pct.npc.toFixed(2)}%
            </div>
          </div>
          <div className="rounded-md border border-red-500/35 bg-[#0B1117] px-2 py-1.5">
            <div className="text-[9px] text-red-300">Ungated PC (6%)</div>
            <div className="font-bold text-red-300">
              {(pcBench.recall_at_6pct.ungated_pc * 100).toFixed(1)}%
            </div>
            <div className="text-[8.5px] text-slate-500">
              thr {pcBench.thresholds_dK_pct.ungated_pc.toFixed(2)}%
            </div>
          </div>
        </div>
        <p className="text-center text-[10px] text-slate-500">
          Visible plant wilting begins at 30&ndash;40% clogging ({pcBench.trials_per_level}{' '}
          trials/level, simulated)
        </p>
      </div>
    </div>
  );
}
