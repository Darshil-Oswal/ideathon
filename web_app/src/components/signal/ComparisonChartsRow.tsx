import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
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
import { Q0_LPM, X_NPC, X_PC } from '../../core/physics';
import type { StepComparisonPoint } from '../../core/waveforms';
import type { MLPInferenceResult, SimulationOutput, SystemDiagnosis } from '../../core/types';

interface ComparisonChartsRowProps {
  sim: SimulationOutput;
  mlp: MLPInferenceResult;
  diagnosis: SystemDiagnosis;
  stepData: StepComparisonPoint[];
}

function getNaiveBadgeMeta(sim: SimulationOutput, diagnosis: SystemDiagnosis): {
  text: string;
  className: string;
  lineColor: string;
  icon: typeof AlertTriangle;
} {
  const { status, label } = diagnosis.naiveVerdict;
  if (status === 'false_alarm') {
    return {
      text: `FALSE ALARM: ${sim.dQ_pct < -10 ? 'CLOG' : 'LEAK'}`,
      className: 'border-red-500/45 bg-red-500/15 text-red-300',
      lineColor: '#EF4444',
      icon: ShieldAlert,
    };
  }
  if (status === 'missed') {
    return {
      text: 'MISSED FAULT',
      className: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
      lineColor: '#F59E0B',
      icon: AlertTriangle,
    };
  }
  if (status === 'warn') {
    const detectedText = label.includes('LEAK') ? 'LEAK DETECTED' : 'CLOG DETECTED';
    return {
      text: detectedText,
      className: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
      lineColor: '#F59E0B',
      icon: AlertTriangle,
    };
  }
  return {
    text: 'NORMAL',
    className: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
    lineColor: '#06B6D4',
    icon: CheckCircle2,
  };
}

function getPhysicsBadgeMeta(
  sim: SimulationOutput,
  mlp: MLPInferenceResult,
  diagnosis: SystemDiagnosis,
): {
  text: string;
  className: string;
  lineColor: string;
  icon: typeof CheckCircle2;
} {
  if (diagnosis.aiVerdict.overrideKind === 'pc_gate') {
    return {
      text: 'PC GATE ACTIVE (P < 0.60 bar)',
      className: 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200',
      lineColor: '#06B6D4',
      icon: Info,
    };
  }
  if (mlp.predictedIndex === 4) {
    return {
      text: 'ΔK MASKED — SEE TRANSIENTS BELOW',
      className: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
      lineColor: '#F59E0B',
      icon: AlertTriangle,
    };
  }
  if (diagnosis.aiVerdict.overrideKind === 'upstream_bottleneck') {
    return {
      text: `NO CLOG — ΔK ${sim.dK_pct.toFixed(2)}% (Upstream Drop)`,
      className: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
      lineColor: '#10B981',
      icon: CheckCircle2,
    };
  }
  if (mlp.predictedIndex === 0) {
    return {
      text: `HEALTHY — ΔK ${sim.dK_pct >= 0 ? '+' : ''}${sim.dK_pct.toFixed(2)}%`,
      className: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
      lineColor: '#10B981',
      icon: CheckCircle2,
    };
  }
  if (mlp.predictedIndex === 1) {
    return {
      text: `EARLY CLOG — ΔK ${sim.dK_pct.toFixed(2)}%`,
      className: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
      lineColor: '#F59E0B',
      icon: AlertTriangle,
    };
  }
  return {
    text:
      mlp.predictedIndex === 3
        ? `LATERAL LEAK — ΔK +${sim.dK_pct.toFixed(2)}%`
        : `SEVERE CLOG — ΔK ${sim.dK_pct.toFixed(2)}%`,
    className: 'border-red-500/45 bg-red-500/15 text-red-300',
    lineColor: '#EF4444',
    icon: ShieldAlert,
  };
}

export function ComparisonChartsRow({
  sim,
  mlp,
  diagnosis,
  stepData,
}: ComparisonChartsRowProps) {
  const naiveBadge = getNaiveBadgeMeta(sim, diagnosis);
  const physicsBadge = getPhysicsBadgeMeta(sim, mlp, diagnosis);
  const NaiveIcon = naiveBadge.icon;
  const PhysicsIcon = physicsBadge.icon;

  const xExp = sim.inputs.emitterType === 'PC' ? X_PC : X_NPC;
  const xLabel = xExp.toFixed(2);
  const isMixed = mlp.predictedIndex === 4;

  // Auto-expand ΔK Y-axis beyond ±25% when severe clogging or large leaks occur
  const absMaxDk = Math.max(
    Math.abs(sim.dK_pct),
    ...stepData.map((d) => Math.abs(d.dKPct)),
  );
  const dkBound = absMaxDk > 24 ? Math.ceil((absMaxDk + 6) / 5) * 5 : 25;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* LEFT CARD: Naive Raw Flow Q (LPM) */}
      <div className="panel-card flex flex-col rounded-xl p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
              Naive Sensor: Raw Flow Q (LPM)
            </h2>
            <p className="mt-0.5 text-[11.5px] text-slate-400">
              Simple &plusmn;10% flow threshold (no pressure compensation)
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10.5px] font-semibold tracking-wide ${naiveBadge.className}`}
          >
            <NaiveIcon className="h-3.5 w-3.5" />
            {naiveBadge.text}
          </span>
        </div>

        <div className="h-[225px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={stepData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
              <CartesianGrid stroke="#1E2B3A" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="tMin"
                type="number"
                domain={[0, 15]}
                ticks={[0, 3, 5, 7, 10, 12, 15]}
                tickFormatter={(v) => `${v}m`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <YAxis
                domain={[0, 130]}
                ticks={[0, 30, 60, 90, 100, 110, 130]}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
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
                labelFormatter={(val) => `t = ${Number(val).toFixed(1)} min`}
                formatter={(val: number) => [`${val.toFixed(1)} LPM`, 'Raw Flow Q']}
              />
              <ReferenceLine
                x={5}
                stroke="#64748B"
                strokeDasharray="4 4"
                label={{
                  value: 'Fault Onset',
                  position: 'insideTopRight',
                  fill: '#94A3B8',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={90}
                stroke="#EF4444"
                strokeDasharray="5 4"
                label={{
                  value: '-10% Clog Alarm (90 LPM)',
                  position: 'insideBottomRight',
                  fill: '#FCA5A5',
                  fontSize: 9.5,
                }}
              />
              {sim.Q_lpm > 105 && (
                <ReferenceLine
                  y={110}
                  stroke="#F59E0B"
                  strokeDasharray="5 4"
                  label={{
                    value: '+10% Leak Alarm (110 LPM)',
                    position: 'insideTopRight',
                    fill: '#FCD34D',
                    fontSize: 9.5,
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="qLpm"
                stroke={naiveBadge.lineColor}
                strokeWidth={2.4}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117] px-3 py-2 font-mono text-[11px] tabular-nums">
          <span className="text-slate-300">
            Current Q: <strong className="text-white">{sim.Q_lpm.toFixed(1)} LPM</strong>
          </span>
          <span className="text-slate-400">Nominal: {Q0_LPM.toFixed(1)} LPM</span>
          <span className={Math.abs(sim.dQ_pct) >= 10 ? 'text-amber-300' : 'text-slate-300'}>
            Delta: {sim.dQ_pct >= 0 ? '+' : ''}
            {sim.dQ_pct.toFixed(2)}%
          </span>
        </div>
      </div>

      {/* RIGHT CARD: Physics AI Normalized Conductance ΔK (%) */}
      <div className="panel-card flex flex-col rounded-xl p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
              Physics AI: Normalized Conductance &Delta;K (%)
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              K_norm = Q / H^{xLabel} (x = {xLabel}) &middot; {sim.inputs.emitterType} emitters
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wide ${physicsBadge.className}`}
          >
            <PhysicsIcon className="h-3.5 w-3.5" />
            {physicsBadge.text}
          </span>
        </div>

        {isMixed && (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Steady-state &Delta;K &approx; 0% (leak masks clog) &mdash; caught via &tau;_decay &amp;
              ripple below.
            </span>
          </div>
        )}

        <div className={`${isMixed ? 'h-[191px]' : 'h-[225px]'} w-full`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={stepData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
              <CartesianGrid stroke="#1E2B3A" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="tMin"
                type="number"
                domain={[0, 15]}
                ticks={[0, 3, 5, 7, 10, 12, 15]}
                tickFormatter={(v) => `${v}m`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <YAxis
                domain={[-dkBound, dkBound]}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <ReferenceArea
                y1={-3}
                y2={3}
                fill="#10B981"
                fillOpacity={0.14}
                stroke="#10B981"
                strokeOpacity={0.35}
                strokeDasharray="3 3"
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
                labelFormatter={(val) => `t = ${Number(val).toFixed(1)} min`}
                formatter={(val: number) => [
                  `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`,
                  'Conductance ΔK',
                ]}
              />
              <ReferenceLine
                x={5}
                stroke="#64748B"
                strokeDasharray="4 4"
                label={{
                  value: 'Fault Onset',
                  position: 'insideTopRight',
                  fill: '#94A3B8',
                  fontSize: 10,
                }}
              />
              <ReferenceLine y={0} stroke="#10B981" strokeOpacity={0.5} strokeDasharray="3 3" />
              <Line
                type="monotone"
                dataKey="dKPct"
                stroke={physicsBadge.lineColor}
                strokeWidth={2.4}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117] px-3 py-2 font-mono text-[11px] tabular-nums">
          <span className="text-slate-300">
            K_norm:{' '}
            <strong className="text-cyan-300">
              {sim.K_norm.toFixed(2)} LPM/m^{xLabel}
            </strong>
          </span>
          <span className="text-slate-300">
            &Delta;K:{' '}
            <strong className={Math.abs(sim.dK_pct) >= 5 ? 'text-amber-300' : 'text-emerald-300'}>
              {sim.dK_pct >= 0 ? '+' : ''}
              {sim.dK_pct.toFixed(2)}%
            </strong>
          </span>
          <span className="truncate text-emerald-300">{diagnosis.aiVerdict.label}</span>
        </div>
      </div>
    </div>
  );
}
