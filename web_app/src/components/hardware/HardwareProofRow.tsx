import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildAdcComparisonSeries, COGS_VOLUME_TIERS, formatINR } from '../../core/economics';

interface TotalLabelProps {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  index?: number;
}

function CogsTotalLabel({ x = 0, y = 0, width = 0, height = 0, index = 0 }: TotalLabelProps) {
  const row = COGS_VOLUME_TIERS[index];
  if (!row) return null;
  const cx = Number(x) + Number(width) + 6;
  const cy = Number(y) + Number(height) / 2 + 4;
  return (
    <text
      x={cx}
      y={cy}
      fill="#F8FAFC"
      fontSize={10.5}
      fontWeight={700}
      fontFamily="JetBrains Mono, monospace"
    >
      {formatINR(row.total)}
    </text>
  );
}

export function HardwareProofRow() {
  const [show12Bit, setShow12Bit] = useState(true);
  const [show16Bit, setShow16Bit] = useState(true);

  const adcData = useMemo(() => buildAdcComparisonSeries(), []);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* LEFT CARD: Why External 16-bit ADS1115? (+₹145) */}
      <div className="panel-card flex flex-col rounded-xl p-4">
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
              Why External 16-bit ADS1115? (+&#8377;145)
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Sub-mainline pressure transient resolution comparison
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShow12Bit((prev) => !prev)}
              aria-pressed={show12Bit}
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                show12Bit
                  ? 'border-red-500/50 bg-red-500/15 text-red-300'
                  : 'border-[#243447] bg-[#0B1117] text-slate-500'
              }`}
            >
              ESP32 12-bit (Noisy)
            </button>
            <button
              type="button"
              onClick={() => setShow16Bit((prev) => !prev)}
              aria-pressed={show16Bit}
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                show16Bit
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-[#243447] bg-[#0B1117] text-slate-500'
              }`}
            >
              ADS1115 16-bit (Clean)
            </button>
          </div>
        </div>

        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={adcData} margin={{ top: 8, right: 14, left: -12, bottom: 2 }}>
              <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="tSec"
                type="number"
                domain={[0, 30]}
                ticks={[0, 5, 10, 15, 20, 25, 30]}
                tickFormatter={(v) => `${v}s`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <YAxis
                domain={[0.8, 1.55]}
                ticks={[0.8, 1.0, 1.2, 1.4]}
                tickFormatter={(v) => `${v.toFixed(1)}b`}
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
                labelFormatter={(v) => `t = ${Number(v).toFixed(2)} s`}
                formatter={(val: number, name: string) => [`${val.toFixed(4)} bar`, name]}
              />
              {show12Bit && (
                <Line
                  type="stepAfter"
                  dataKey="esp32Internal12Bit"
                  name="ESP32 12-bit Internal"
                  stroke="#EF4444"
                  strokeOpacity={0.82}
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              {show16Bit && (
                <Line
                  type="monotone"
                  dataKey="ads1115External16Bit"
                  name="ADS1115 16-bit External"
                  stroke="#06B6D4"
                  strokeWidth={2.4}
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <p className="mt-2 rounded-lg border border-cyan-500/30 bg-[#0B1117] px-3 py-2 text-[11px] leading-snug text-slate-300">
          Bypasses ESP32&rsquo;s noisy 12-bit internal ADC to resolve sub-0.01 bar pressure
          variations at 860 SPS &mdash; revealing the subtle +0.06 bar early-clog step at t = 12 s.
        </p>
      </div>

      {/* RIGHT CARD: Hardware COGS Volume Scaling */}
      <div className="panel-card flex flex-col rounded-xl p-4">
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
              Hardware COGS Volume Scaling
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Transition from dev modules to bare ICs &amp; bulk sourcing (INR/unit)
            </p>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-full border border-emerald-500/40 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            Sub-&#8377;4,000 @ 1k+
          </span>
        </div>

        <div className="h-[225px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={[...COGS_VOLUME_TIERS]}
              layout="vertical"
              margin={{ top: 22, right: 54, left: 6, bottom: 2 }}
            >
              <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" horizontal={false} />
              <XAxis
                type="number"
                domain={[0, 6200]}
                ticks={[0, 1000, 2000, 3000, 4000, 5000, 6000]}
                tickFormatter={(v) => `₹${v === 0 ? 0 : `${v / 1000}k`}`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <YAxis
                type="category"
                dataKey="tierLabel"
                width={118}
                stroke="#64748B"
                tick={{ fill: '#CBD5E1', fontSize: 10, fontFamily: 'Inter, sans-serif' }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                contentStyle={{
                  backgroundColor: '#0D141D',
                  borderColor: '#2A3B4E',
                  borderRadius: '8px',
                  fontSize: '11px',
                  fontFamily: 'JetBrains Mono, monospace',
                  color: '#E2E8F0',
                }}
                formatter={(val: number, name: string) => [formatINR(val), name]}
              />
              <Legend wrapperStyle={{ fontSize: '9.5px', fontFamily: 'Inter, sans-serif' }} />
              <ReferenceLine
                x={4000}
                stroke="#E2E8F0"
                strokeDasharray="4 4"
                label={{
                  value: 'Sub-₹4,000 Target',
                  position: 'top',
                  fill: '#E2E8F0',
                  fontSize: 9.5,
                  fontWeight: 600,
                }}
              />
              <Bar dataKey="sensing" name="Sensing" stackId="cogs" fill="#3B82F6" isAnimationActive={false} />
              <Bar dataKey="computeComms" name="Compute & Comms" stackId="cogs" fill="#06B6D4" isAnimationActive={false} />
              <Bar dataKey="powerEnclosure" name="Power & Enclosure" stackId="cogs" fill="#10B981" isAnimationActive={false} />
              <Bar dataKey="plumbingTestbed" name="Plumbing / Testbed" stackId="cogs" fill="#F59E0B" isAnimationActive={false} />
              <Bar
                dataKey="assemblyQc"
                name="Assembly & QC"
                stackId="cogs"
                fill="#64748B"
                radius={[0, 4, 4, 0]}
                isAnimationActive={false}
              >
                <LabelList content={<CogsTotalLabel />} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums sm:grid-cols-4">
          {COGS_VOLUME_TIERS.map((tier) => (
            <div
              key={tier.id}
              className="rounded-md border border-[#1F2D3D] bg-[#0B1117] px-2 py-1 text-center"
            >
              <div className="truncate font-sans text-[9px] text-slate-400">
                {tier.tierLabel.replace(/\s*\(.*\)/, '')}
              </div>
              <div className="font-bold text-white">{formatINR(tier.total)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
