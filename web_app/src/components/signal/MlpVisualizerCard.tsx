import { useMemo, useState } from 'react';
import { BarChart3, Network } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import benchmarkMetrics from '../../data/benchmark_metrics.json';
import { CLASS_NAMES, MODEL_WEIGHTS } from '../../core/tinyml';
import type { MLPInferenceResult, SimulationOutput, SystemDiagnosis } from '../../core/types';

interface MlpVisualizerCardProps {
  sim: SimulationOutput;
  mlp: MLPInferenceResult;
  diagnosis: SystemDiagnosis;
}

const INPUT_LABELS = ['ΔK %', 'Ripple', 'τ_decay', 'Surge', 'Raw P', 'Raw Q'] as const;

const SHORT_CLASS_LABELS = [
  'Healthy / Drift',
  'Early Clog',
  'Severe Clog',
  'Lateral Leak',
  'Clog + Leak',
] as const;

function formatInputVal(idx: number, sim: SimulationOutput): string {
  switch (idx) {
    case 0:
      return `${sim.dK_pct >= 0 ? '+' : ''}${sim.dK_pct.toFixed(1)}%`;
    case 1:
      return `${(sim.pressure_ripple_bar * 1000).toFixed(1)}m`;
    case 2:
      return `${sim.tau_decay_s.toFixed(1)}s`;
    case 3:
      return `${sim.startup_surge_ratio.toFixed(2)}×`;
    case 4:
      return `${sim.P_bar.toFixed(2)}b`;
    case 5:
    default:
      return `${sim.Q_lpm.toFixed(0)}L`;
  }
}

function getOutputColor(idx: number): string {
  switch (idx) {
    case 0:
      return '#10B981';
    case 1:
      return '#F59E0B';
    case 2:
    case 3:
    case 4:
    default:
      return '#EF4444';
  }
}

function maxAbs(arr: readonly number[]): number {
  let m = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const a = Math.abs(arr[i] ?? 0);
    if (Number.isFinite(a) && a > m) m = a;
  }
  return m > 1e-6 ? m : 1;
}

export function MlpVisualizerCard({ sim, mlp, diagnosis }: MlpVisualizerCardProps) {
  const [view, setView] = useState<'network' | 'benchmark'>('network');
  const isPcGated = diagnosis.aiVerdict.overrideKind === 'pc_gate';
  const isUpstream = diagnosis.aiVerdict.overrideKind === 'upstream_bottleneck';

  // Precompute normalized SVG node positions for 6 -> 32 -> 16 -> 5 architecture
  const graph = useMemo(() => {
    const xCols = [104, 212, 314, 412] as const;
    const topY = 20;
    const botY = 236;
    const spread = (count: number, padTop = topY, padBot = botY): number[] => {
      if (count <= 1) return [0.5 * (padTop + padBot)];
      const step = (padBot - padTop) / (count - 1);
      return Array.from({ length: count }, (_, i) => padTop + i * step);
    };

    const inY = spread(6, 36, 220);
    const h1Y = spread(32, 16, 240);
    const h2Y = spread(16, 24, 232);
    const outY = spread(5, 40, 216);

    const { input, hidden1, hidden2, output } = mlp.activations;
    const inNorm = maxAbs(input);
    const h1Norm = maxAbs(hidden1);
    const h2Norm = maxAbs(hidden2);

    const winColor = getOutputColor(mlp.predictedIndex);

    // Top active weighted edges for each adjacent layer pair (keeps SVG crisp & fast)
    const selectTopEdges = (
      fromActs: number[],
      W: number[][],
      toY: number[],
      fromY: number[],
      fromX: number,
      toX: number,
      maxKeep: number,
    ) => {
      const candidates: { x1: number; y1: number; x2: number; y2: number; mag: number }[] = [];
      for (let i = 0; i < fromActs.length; i += 1) {
        const a = fromActs[i] ?? 0;
        if (Math.abs(a) < 1e-4) continue;
        const row = W[i];
        if (!row) continue;
        for (let j = 0; j < toY.length; j += 1) {
          const w = row[j] ?? 0;
          const mag = Math.abs(a * w);
          if (mag > 0.01 && Number.isFinite(mag)) {
            candidates.push({ x1: fromX, y1: fromY[i], x2: toX, y2: toY[j], mag });
          }
        }
      }
      candidates.sort((a, b) => b.mag - a.mag);
      const kept = candidates.slice(0, maxKeep);
      const topMag = kept[0]?.mag ?? 1;
      return kept.map((e) => ({ ...e, weight: e.mag / Math.max(topMag, 1e-6) }));
    };

    const e01 = selectTopEdges(input, MODEL_WEIGHTS.layers[0].W, h1Y, inY, xCols[0], xCols[1], 36);
    const e12 = selectTopEdges(hidden1, MODEL_WEIGHTS.layers[1].W, h2Y, h1Y, xCols[1], xCols[2], 36);
    const e23 = selectTopEdges(hidden2, MODEL_WEIGHTS.layers[2].W, outY, h2Y, xCols[2], xCols[3], 24);

    // Subtle static background web so topology reads unmistakably
    const faintBgEdges: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let i = 0; i < inY.length; i += 1) {
      for (let j = 0; j < h1Y.length; j += 4) {
        faintBgEdges.push({ x1: xCols[0], y1: inY[i], x2: xCols[1], y2: h1Y[j] });
      }
    }
    for (let i = 0; i < h1Y.length; i += 4) {
      for (let j = 0; j < h2Y.length; j += 2) {
        faintBgEdges.push({ x1: xCols[1], y1: h1Y[i], x2: xCols[2], y2: h2Y[j] });
      }
    }
    for (let i = 0; i < h2Y.length; i += 2) {
      for (let j = 0; j < outY.length; j += 1) {
        faintBgEdges.push({ x1: xCols[2], y1: h2Y[i], x2: xCols[3], y2: outY[j] });
      }
    }

    return {
      xCols,
      inY,
      h1Y,
      h2Y,
      outY,
      input,
      hidden1,
      hidden2,
      output,
      inNorm,
      h1Norm,
      h2Norm,
      winColor,
      e01,
      e12,
      e23,
      faintBgEdges,
    };
  }, [mlp]);

  // Real 5-fold CV benchmark chart data directly from benchmark_metrics.json
  const cvData = useMemo(() => {
    const { raw_rf, physics_rf, tinyml_mlp } = benchmarkMetrics.models;
    const toPct = (v: number) => Math.round(v * 1000) / 10;

    return [
      {
        metric: 'CV Acc',
        rawRf: toPct(raw_rf.cv_accuracy),
        physicsRf: toPct(physics_rf.cv_accuracy),
        mlp: toPct(tinyml_mlp.cv_accuracy),
      },
      {
        metric: 'Healthy',
        rawRf: toPct(raw_rf.per_class_f1['Healthy / Power Drift']),
        physicsRf: toPct(physics_rf.per_class_f1['Healthy / Power Drift']),
        mlp: toPct(tinyml_mlp.per_class_f1['Healthy / Power Drift']),
      },
      {
        metric: 'Early',
        rawRf: toPct(raw_rf.per_class_f1['Early Clog (6-14%)']),
        physicsRf: toPct(physics_rf.per_class_f1['Early Clog (6-14%)']),
        mlp: toPct(tinyml_mlp.per_class_f1['Early Clog (6-14%)']),
      },
      {
        metric: 'Severe',
        rawRf: toPct(raw_rf.per_class_f1['Severe Clog (15-35%)']),
        physicsRf: toPct(physics_rf.per_class_f1['Severe Clog (15-35%)']),
        mlp: toPct(tinyml_mlp.per_class_f1['Severe Clog (15-35%)']),
      },
      {
        metric: 'Leak',
        rawRf: toPct(raw_rf.per_class_f1['Lateral Leak']),
        physicsRf: toPct(physics_rf.per_class_f1['Lateral Leak']),
        mlp: toPct(tinyml_mlp.per_class_f1['Lateral Leak']),
      },
      {
        metric: 'Mixed',
        rawRf: toPct(raw_rf.per_class_f1['Mixed Clog + Leak']),
        physicsRf: toPct(physics_rf.per_class_f1['Mixed Clog + Leak']),
        mlp: toPct(tinyml_mlp.per_class_f1['Mixed Clog + Leak']),
      },
    ];
  }, []);

  const importance = benchmarkMetrics.physics_rf_feature_importances;
  const physicsTotalPct =
    (importance.dK_pct +
      importance.pressure_ripple_bar +
      importance.tau_decay_s +
      importance.startup_surge_ratio) *
    100;
  const rawTotalPct = (importance.P_bar + importance.Q_lpm) * 100;

  return (
    <div className="panel-card flex flex-col rounded-xl p-4">
      {/* Header + 2-way view toggle */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
              TinyML MLP (6 &rarr; 32 &rarr; 16 &rarr; 5)
            </h2>
            <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-cyan-300">
              {benchmarkMetrics.tinyml_footprint.param_count} Params &middot;{' '}
              {benchmarkMetrics.tinyml_footprint.float32_kb} KB float32
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {view === 'network'
              ? 'Live forward-pass neuron activations from model_weights.json'
              : '5-fold stratified CV accuracy & per-class F1 from benchmark_metrics.json'}
          </p>
        </div>

        {/* 2-way pill toggle */}
        <div className="inline-flex rounded-lg border border-[#243447] bg-[#0B1117] p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setView('network')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
              view === 'network'
                ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Network className="h-3 w-3" />
            Live Network
          </button>
          <button
            type="button"
            onClick={() => setView('benchmark')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
              view === 'benchmark'
                ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="h-3 w-3" />
            5-Fold CV &amp; Features
          </button>
        </div>
      </div>

      {/* Body View */}
      {view === 'network' ? (
        <div className="flex flex-1 flex-col justify-between gap-2">
          {isPcGated && (
            <div className="rounded-md border border-cyan-500/45 bg-cyan-500/12 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200">
              Raw MLP suppressed by PC Gate (P &lt; 0.60 bar) &rarr; Routed to Low Supply Pressure
            </div>
          )}
          {isUpstream && (
            <div className="rounded-md border border-amber-500/45 bg-amber-500/12 px-2.5 py-1.5 text-[11px] font-medium text-amber-200">
              Downstream emitters healthy (&Delta;K &approx; 0%) &rarr; System verdict: Upstream
              Bottleneck
            </div>
          )}
          <div className="rounded-lg border border-[#192534] bg-[#0B1117] p-2">
            <svg
              viewBox="0 0 580 256"
              className="block h-auto w-full select-none"
              role="img"
              aria-label="Live TinyML neural network graph showing 6 inputs, 32 hidden-1 neurons, 16 hidden-2 neurons, and 5 class softmax probabilities"
            >
              {/* Layer headers */}
              <text x={graph.xCols[0]} y="10" textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="JetBrains Mono, monospace">
                INPUT (6)
              </text>
              <text x={graph.xCols[1]} y="10" textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="JetBrains Mono, monospace">
                ReLU (32)
              </text>
              <text x={graph.xCols[2]} y="10" textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="JetBrains Mono, monospace">
                ReLU (16)
              </text>
              <text x={graph.xCols[3]} y="10" textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="JetBrains Mono, monospace">
                SOFTMAX (5)
              </text>

              {/* Faint structural background edges */}
              {graph.faintBgEdges.map((e, i) => (
                <line
                  key={`bg-${i}`}
                  x1={e.x1}
                  y1={e.y1}
                  x2={e.x2}
                  y2={e.y2}
                  stroke="#334155"
                  strokeOpacity="0.16"
                  strokeWidth="0.6"
                />
              ))}

              {/* Strongest active weighted edges */}
              {graph.e01.map((e, i) => (
                <line
                  key={`e01-${i}`}
                  x1={e.x1}
                  y1={e.y1}
                  x2={e.x2}
                  y2={e.y2}
                  stroke="#06B6D4"
                  strokeOpacity={0.18 + e.weight * 0.55}
                  strokeWidth={0.6 + e.weight * 1.1}
                />
              ))}
              {graph.e12.map((e, i) => (
                <line
                  key={`e12-${i}`}
                  x1={e.x1}
                  y1={e.y1}
                  x2={e.x2}
                  y2={e.y2}
                  stroke="#22D3EE"
                  strokeOpacity={0.16 + e.weight * 0.52}
                  strokeWidth={0.55 + e.weight * 1.05}
                />
              ))}
              {graph.e23.map((e, i) => (
                <line
                  key={`e23-${i}`}
                  x1={e.x1}
                  y1={e.y1}
                  x2={e.x2}
                  y2={e.y2}
                  stroke={graph.winColor}
                  strokeOpacity={0.18 + e.weight * 0.58}
                  strokeWidth={0.6 + e.weight * 1.3}
                />
              ))}

              {/* Input nodes (6) + live formatted values */}
              {graph.inY.map((y, idx) => {
                const norm = Math.min(1, Math.abs(graph.input[idx] ?? 0) / graph.inNorm);
                const isPhysics = idx < 4;
                return (
                  <g key={`in-${idx}`}>
                    <text
                      x={graph.xCols[0] - 12}
                      y={y + 3}
                      textAnchor="end"
                      fill={isPhysics ? '#CBD5E1' : '#94A3B8'}
                      fontSize="9.5"
                      fontWeight="500"
                      fontFamily="Inter, sans-serif"
                    >
                      {INPUT_LABELS[idx]}{' '}
                      <tspan fill={isPhysics ? '#67E8F9' : '#94A3B8'} fontFamily="JetBrains Mono, monospace" fontSize="8.8">
                        {formatInputVal(idx, sim)}
                      </tspan>
                    </text>
                    <circle
                      cx={graph.xCols[0]}
                      cy={y}
                      r="5.5"
                      fill={isPhysics ? '#06B6D4' : '#64748B'}
                      fillOpacity={0.28 + norm * 0.72}
                      stroke={isPhysics ? '#22D3EE' : '#94A3B8'}
                      strokeWidth="1.2"
                    />
                  </g>
                );
              })}

              {/* Hidden-1 column (32 ReLU nodes) */}
              {graph.h1Y.map((y, idx) => {
                const act = graph.hidden1[idx] ?? 0;
                const intensity = Math.min(1, Math.max(0, act / graph.h1Norm));
                return (
                  <circle
                    key={`h1-${idx}`}
                    cx={graph.xCols[1]}
                    cy={y}
                    r="2.8"
                    fill={act > 0 ? '#22D3EE' : '#1E293B'}
                    fillOpacity={act > 0 ? 0.25 + intensity * 0.75 : 0.75}
                    stroke={act > 0 ? '#67E8F9' : '#334155'}
                    strokeWidth="0.6"
                  />
                );
              })}

              {/* Hidden-2 column (16 ReLU nodes) */}
              {graph.h2Y.map((y, idx) => {
                const act = graph.hidden2[idx] ?? 0;
                const intensity = Math.min(1, Math.max(0, act / graph.h2Norm));
                return (
                  <circle
                    key={`h2-${idx}`}
                    cx={graph.xCols[2]}
                    cy={y}
                    r="4.2"
                    fill={act > 0 ? '#06B6D4' : '#1E293B'}
                    fillOpacity={act > 0 ? 0.22 + intensity * 0.78 : 0.75}
                    stroke={act > 0 ? '#A5F3FC' : '#334155'}
                    strokeWidth="0.75"
                  />
                );
              })}

              {/* Output nodes (5) + live softmax pills */}
              {graph.outY.map((y, idx) => {
                const prob = graph.output[idx] ?? 0;
                const pct = (prob * 100).toFixed(1);
                const isWinner = idx === mlp.predictedIndex;
                const color = getOutputColor(idx);
                return (
                  <g key={`out-${idx}`} opacity={isPcGated && isWinner ? 0.48 : 1}>
                    {isWinner && (
                      <rect
                        x={graph.xCols[3] + 10}
                        y={y - 10.5}
                        width="150"
                        height="21"
                        rx="5"
                        fill={color}
                        fillOpacity="0.18"
                        stroke={color}
                        strokeOpacity="0.75"
                        strokeWidth="1"
                      />
                    )}
                    <circle
                      cx={graph.xCols[3]}
                      cy={y}
                      r={isWinner ? 6.5 : 5}
                      fill={isWinner ? color : '#1E293B'}
                      fillOpacity={isWinner ? 0.95 : 0.35 + prob * 0.65}
                      stroke={isWinner ? '#FFFFFF' : '#475569'}
                      strokeWidth={isWinner ? 1.2 : 0.9}
                    />
                    <text
                      x={graph.xCols[3] + 16}
                      y={y + 3.2}
                      fill={isWinner ? '#FFFFFF' : '#94A3B8'}
                      fontSize={isWinner ? '9.4' : '8.8'}
                      fontWeight={isWinner ? '700' : '400'}
                      fontFamily="Inter, sans-serif"
                    >
                      {SHORT_CLASS_LABELS[idx]}
                    </text>
                    <text
                      x="556"
                      y={y + 3.2}
                      textAnchor="end"
                      fill={isWinner ? '#FFFFFF' : '#94A3B8'}
                      fontSize="9"
                      fontWeight={isWinner ? '700' : '500'}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F2D3D] bg-[#0B1117] px-3 py-2 font-mono text-[10.5px] text-slate-300 tabular-nums">
            <span>
              ESP32 Target: <strong className="text-cyan-300">3.35 KB flash</strong> &middot; ~1.1 KB
              RAM &middot; ~1&ndash;2 ms est. @ 240 MHz
            </span>
            <span className="text-[10px] text-slate-500">Est., not hardware-measured</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-2.5">
          {/* Grouped BarChart: Raw RF vs Physics RF vs TinyML MLP */}
          <div className="h-[195px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cvData} margin={{ top: 8, right: 8, left: -14, bottom: 2 }}>
                <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="metric"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'Inter, sans-serif' }}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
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
                  formatter={(v: number, name: string) => [`${v.toFixed(1)}%`, name]}
                />
                <Legend
                  wrapperStyle={{ fontSize: '10.5px', fontFamily: 'Inter, sans-serif', paddingTop: '2px' }}
                />
                <Bar
                  dataKey="rawRf"
                  name="Raw (P,Q) RF"
                  fill="#EF4444"
                  fillOpacity={0.82}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="physicsRf"
                  name="Physics RF"
                  fill="#10B981"
                  fillOpacity={0.85}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="mlp"
                  name="TinyML MLP"
                  fill="#06B6D4"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Horizontal stacked bar: Physics RF feature importances */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10.5px] tabular-nums">
              <span className="font-sans font-semibold text-slate-300">
                Physics RF Feature Importance
              </span>
              <span>
                <strong className="text-cyan-300">{physicsTotalPct.toFixed(1)}%</strong> physics vs{' '}
                <strong className="text-slate-400">{rawTotalPct.toFixed(1)}%</strong> raw P,Q
              </span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#111923] ring-1 ring-[#1F2D3D]">
              <div
                style={{ width: `${(importance.dK_pct * 100).toFixed(2)}%` }}
                className="bg-cyan-400"
                title={`dK_pct: ${(importance.dK_pct * 100).toFixed(1)}%`}
              />
              <div
                style={{ width: `${(importance.tau_decay_s * 100).toFixed(2)}%` }}
                className="bg-emerald-400"
                title={`tau_decay_s: ${(importance.tau_decay_s * 100).toFixed(1)}%`}
              />
              <div
                style={{ width: `${(importance.startup_surge_ratio * 100).toFixed(2)}%` }}
                className="bg-amber-400"
                title={`startup_surge_ratio: ${(importance.startup_surge_ratio * 100).toFixed(1)}%`}
              />
              <div
                style={{ width: `${(importance.pressure_ripple_bar * 100).toFixed(2)}%` }}
                className="bg-sky-400"
                title={`pressure_ripple_bar: ${(importance.pressure_ripple_bar * 100).toFixed(1)}%`}
              />
              <div
                style={{ width: `${rawTotalPct.toFixed(2)}%` }}
                className="bg-slate-600"
                title={`Raw P, Q: ${rawTotalPct.toFixed(1)}%`}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[9.5px] text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                &Delta;K {(importance.dK_pct * 100).toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                &tau; {(importance.tau_decay_s * 100).toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Surge {(importance.startup_surge_ratio * 100).toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                Ripple {(importance.pressure_ripple_bar * 100).toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                P,Q {rawTotalPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <p className="text-[10px] leading-snug text-slate-500">
            5-fold CV on {benchmarkMetrics.dataset.total_samples.toLocaleString('en-US')} balanced
            simulated cycles ({CLASS_NAMES.length} classes). {benchmarkMetrics.dataset_note}
          </p>
        </div>
      )}
    </div>
  );
}
