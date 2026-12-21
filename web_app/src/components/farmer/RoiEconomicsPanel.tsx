import { useMemo, useState } from 'react';
import { BarChart3, Clock, Coins, Layers, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  COMPETITOR_BENCHMARKS,
  computeCropRoi,
  CROP_BASELINES,
  CROP_ORDER,
  formatINR,
  MODEL_B_FIVE_YEAR_COST,
  MODEL_B_YEAR1_COST,
  MONETIZATION_MODELS,
  OPEX_BREAKDOWN,
  RECURRING_OPEX_YEARLY,
  type AssumptionTier,
  type CropKey,
} from '../../core/economics';

const TIER_OPTIONS: readonly { key: AssumptionTier; label: string }[] = [
  { key: 'conservative', label: 'Conservative' },
  { key: 'base', label: 'Base' },
  { key: 'optimistic', label: 'Optimistic' },
];

export function RoiEconomicsPanel() {
  const [view, setView] = useState<'roi' | 'models'>('roi');
  const [cropKey, setCropKey] = useState<CropKey>('export_grapes');
  const [acres, setAcres] = useState(2.5);
  const [tier, setTier] = useState<AssumptionTier>('base');

  const crop = CROP_BASELINES[cropKey];
  const roi = useMemo(() => computeCropRoi(cropKey, acres, tier), [cropKey, acres, tier]);

  // Exact proportions for the 3-stream stacked bar
  const yieldPct = roi.annualBenefit > 0 ? (roi.yieldLossAvoided / roi.annualBenefit) * 100 : 0;
  const fertPct = roi.annualBenefit > 0 ? (roi.fertigationSaved / roi.annualBenefit) * 100 : 0;
  const latPct = roi.annualBenefit > 0 ? (roi.lateralLifeSaved / roi.annualBenefit) * 100 : 0;
  const deviceTickPct =
    roi.annualBenefit > 0 ? Math.min(98, (MODEL_B_YEAR1_COST / roi.annualBenefit) * 100) : 0;

  return (
    <section className="panel-card flex flex-col gap-3 rounded-xl p-4">
      {/* Header + 2-way view toggle */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold tracking-tight text-white">
            Live Maharashtra Unit Economics &amp; Payback
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {view === 'roi'
              ? `Model B Hybrid (${formatINR(MODEL_B_YEAR1_COST)} Yr 1) · 2024–2026 crop baselines`
              : '3-year unit economics across pricing & channel models (₹700/yr recurring OpEx)'}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#243447] bg-[#0B1117] p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setView('roi')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
              view === 'roi'
                ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="h-3 w-3" />
            Farmer ROI
          </button>
          <button
            type="button"
            onClick={() => setView('models')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
              view === 'models'
                ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="h-3 w-3" />
            3-Model Unit Economics
          </button>
        </div>
      </div>

      {view === 'roi' ? (
        <div className="flex flex-1 flex-col gap-3">
          {/* 4 Crop Selector Pills */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {CROP_ORDER.map((key) => {
              const item = CROP_BASELINES[key];
              const active = cropKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCropKey(key)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11.5px] font-semibold transition ${
                    active
                      ? 'border-cyan-400/75 bg-cyan-500/18 text-cyan-100 shadow-[0_0_14px_rgba(6,182,212,0.18)]'
                      : 'border-[#243447] bg-[#0B1117] text-slate-300 hover:border-slate-500/70'
                  }`}
                >
                  <div className="truncate">{item.label}</div>
                  <div className="mt-0.5 truncate text-[9.5px] font-normal text-slate-400">
                    {item.belt}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Zone Size Slider + 3-way Assumption Pill */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">Zone Irrigation Area</span>
                <span className="font-mono font-bold text-cyan-300 tabular-nums">
                  {acres.toFixed(1)} Acres
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={5.0}
                step={0.5}
                value={acres}
                onChange={(e) => setAcres(Number(e.target.value))}
                className="hyd-slider"
                style={{ ['--slider-thumb' as string]: '#06B6D4' }}
              />
              <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                {roi.acres.toFixed(1)} Acres &middot; {roi.emitters.toLocaleString('en-IN')} Emitters
                &middot; {crop.belt}
              </div>
            </div>

            <div className="inline-flex shrink-0 rounded-lg border border-[#243447] bg-[#111923] p-0.5 text-[10.5px] font-medium">
              {TIER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTier(opt.key)}
                  className={`rounded-md px-2.5 py-1.5 transition ${
                    tier === opt.key
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Big Glowing KPI Cards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="kpi-glow-cyan rounded-xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/12 to-[#0B1117] p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-200">
                <Clock className="h-3.5 w-3.5 text-cyan-400" />
                Payback Period
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
                {roi.paybackMonths.toFixed(1)} mo
              </div>
              <div className="mt-0.5 text-[10.5px] text-slate-400">
                vs {formatINR(MODEL_B_YEAR1_COST)} Yr-1 cost
              </div>
            </div>

            <div className="kpi-glow-emerald rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/12 to-[#0B1117] p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
                <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
                5-Year BCR
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                {roi.fiveYearBcr.toFixed(1)}&times;
              </div>
              <div className="mt-0.5 text-[10.5px] text-slate-400">
                vs {formatINR(MODEL_B_FIVE_YEAR_COST)} 5-yr cost
              </div>
            </div>

            <div className="kpi-glow-amber rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/12 to-[#0B1117] p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                Annual Benefit
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
                {formatINR(roi.annualBenefit)}
                <span className="ml-1 text-xs font-normal text-slate-400">/ yr</span>
              </div>
              <div className="mt-0.5 text-[10.5px] capitalize text-slate-400">
                {tier} modeled estimate
              </div>
            </div>
          </div>

          {/* 3-Stream Horizontal Stacked Bar */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Annual Value Streams ({roi.acres.toFixed(1)}-Acre Zone)
              </span>
              <span className="font-mono font-bold text-white tabular-nums">
                Total: {formatINR(roi.annualBenefit)} / yr
              </span>
            </div>

            <div className="relative h-8 w-full overflow-hidden rounded-lg bg-[#16202E] ring-1 ring-[#243447]">
              <div className="flex h-full w-full">
                <div
                  style={{ width: `${yieldPct.toFixed(2)}%` }}
                  className="bg-cyan-500/85 transition-all duration-300"
                  title={`Avoided Yield/Grade Loss: ${formatINR(roi.yieldLossAvoided)}`}
                />
                <div
                  style={{ width: `${fertPct.toFixed(2)}%` }}
                  className="bg-emerald-500/85 transition-all duration-300"
                  title={`Saved Fertigation: ${formatINR(roi.fertigationSaved)}`}
                />
                <div
                  style={{ width: `${latPct.toFixed(2)}%` }}
                  className="bg-amber-500/85 transition-all duration-300"
                  title={`Lateral Life Extension: ${formatINR(roi.lateralLifeSaved)}`}
                />
              </div>
              {/* Vertical tick for Year-1 Device Cost (₹6,998) */}
              <div
                style={{ left: `${deviceTickPct.toFixed(2)}%` }}
                className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_8px_#FFFFFF]"
                title={`Year-1 Device Cost: ${formatINR(MODEL_B_YEAR1_COST)}`}
              />
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3 font-mono text-[10.5px] tabular-nums">
              <div className="rounded-md border border-cyan-500/30 bg-[#111923] px-2.5 py-1.5">
                <div className="flex items-center gap-1.5 font-sans text-[10px] text-cyan-300">
                  <span className="h-2 w-2 rounded-full bg-cyan-400" />
                  Avoided Yield/Grade Loss
                </div>
                <div className="mt-0.5 font-bold text-white">
                  {formatINR(roi.yieldLossAvoided)} / yr
                </div>
              </div>
              <div className="rounded-md border border-emerald-500/30 bg-[#111923] px-2.5 py-1.5">
                <div className="flex items-center gap-1.5 font-sans text-[10px] text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Saved Fertigation
                </div>
                <div className="mt-0.5 font-bold text-white">
                  {formatINR(roi.fertigationSaved)} / yr
                </div>
              </div>
              <div className="rounded-md border border-amber-500/30 bg-[#111923] px-2.5 py-1.5">
                <div className="flex items-center gap-1.5 font-sans text-[10px] text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  Lateral Life Extension
                </div>
                <div className="mt-0.5 font-bold text-white">
                  {formatINR(roi.lateralLifeSaved)} / yr
                </div>
                <div className="font-sans text-[9px] text-slate-400">7-yr PMKSY lock-in</div>
              </div>
            </div>
            <div className="mt-1.5 font-mono text-[9.5px] text-slate-400">
              White vertical tick = Year-1 Model B cost ({formatINR(MODEL_B_YEAR1_COST)})
            </div>
          </div>

          {/* Competitor Price Snapshot (Log-scale Recharts BarChart) */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                Competitor Year-1 Outlay (Log Scale, INR)
              </span>
              <span className="font-mono text-[10px] text-cyan-300">
                5.6&times; &lt; Fasal &middot; 14.3&times; &lt; CultYvate &middot; 64&times; &lt;
                NetBeat
              </span>
            </div>

            <div className="h-[175px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...COMPETITOR_BENCHMARKS]}
                  layout="vertical"
                  margin={{ top: 2, right: 20, left: 4, bottom: 2 }}
                >
                  <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    scale="log"
                    domain={[1000, 600000]}
                    ticks={[1000, 10000, 100000, 500000]}
                    tickFormatter={(v) =>
                      v >= 100000 ? `₹${v / 100000}L` : `₹${v / 1000}k`
                    }
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortLabel"
                    width={96}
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
                    formatter={(val: number, _name: string, props: { payload?: { note?: string } }) => [
                      `${formatINR(val)} (${props?.payload?.note ?? ''})`,
                      'Year-1 Outlay',
                    ]}
                  />
                  <Bar dataKey="year1Inr" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                    {COMPETITOR_BENCHMARKS.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={
                          entry.kind === 'ours_b'
                            ? '#06B6D4'
                            : entry.kind === 'ours_a'
                              ? '#10B981'
                              : entry.kind === 'app'
                                ? '#64748B'
                                : '#EF4444'
                        }
                        fillOpacity={entry.kind === 'competitor' ? 0.72 : 0.92}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <p className="text-[10px] leading-snug text-slate-500">
            Engineering-economic modeling from 2024&ndash;2026 Maharashtra crop baselines (not field
            RCT measurements).
          </p>
        </div>
      ) : (
        /* 3-Model Unit Economics View */
        <div className="flex flex-1 flex-col gap-3">
          <div className="overflow-x-auto rounded-lg border border-[#1F2D3D] bg-[#0B1117]">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F2D3D] bg-[#0E1621] text-[10.5px] uppercase tracking-wider text-slate-400">
                  <th className="px-3 py-2.5 font-semibold">Model</th>
                  <th className="px-3 py-2.5 font-semibold">Pricing</th>
                  <th className="px-3 py-2.5 font-semibold">Margin</th>
                  <th className="px-3 py-2.5 text-right font-semibold">3-Yr Net Rev</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Direct Cost (1k)</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Contrib @ 1k</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Contrib @ 10k</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {MONETIZATION_MODELS.map((m) => (
                  <tr
                    key={m.id}
                    className={`border-b border-[#1F2D3D]/70 last:border-b-0 ${
                      m.recommended ? 'bg-cyan-500/8' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <td className="px-3 py-3 font-sans">
                      <div className="font-semibold text-white">{m.name}</div>
                      {m.badge && (
                        <span className="mt-1 inline-block rounded-full border border-cyan-500/45 bg-cyan-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-cyan-200">
                          {m.badge}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-200">{m.pricingLabel}</td>
                    <td className="px-3 py-3 font-sans text-slate-300">{m.channelMarginLabel}</td>
                    <td className="px-3 py-3 text-right font-semibold text-white">
                      {formatINR(m.netRevenue3Yr)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-400">
                      {formatINR(m.directCost1k)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className={m.recommended ? 'font-bold text-cyan-300' : 'text-slate-200'}>
                        {formatINR(m.contribution1k)}
                      </div>
                      <div className="text-[10px] text-slate-400">{m.marginPct1k.toFixed(1)}%</div>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className={m.recommended ? 'font-bold text-emerald-300' : 'text-slate-200'}>
                        {formatINR(m.contribution10k)}
                      </div>
                      <div className="text-[10px] text-slate-400">{m.marginPct10k.toFixed(1)}%</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Recurring OpEx Breakdown Bar (₹700/yr) */}
          <div className="rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                Recurring Annual OpEx Breakdown
              </span>
              <span className="font-mono font-bold text-cyan-300 tabular-nums">
                {formatINR(RECURRING_OPEX_YEARLY)} / yr per node
              </span>
            </div>
            <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#16202E] ring-1 ring-[#243447]">
              {OPEX_BREAKDOWN.map((slice) => (
                <div
                  key={slice.label}
                  style={{ width: `${((slice.amount / RECURRING_OPEX_YEARLY) * 100).toFixed(2)}%` }}
                  className={slice.colorClass}
                  title={`${slice.label}: ${formatINR(slice.amount)}/yr`}
                />
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono text-[10.5px] tabular-nums">
              {OPEX_BREAKDOWN.map((slice) => (
                <div key={slice.label} className="flex items-center gap-1.5 text-slate-300">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${slice.colorClass}`} />
                  <span className="truncate font-sans text-[10.5px] text-slate-400">
                    {slice.label}:
                  </span>
                  <strong className="text-white">{formatINR(slice.amount)}</strong>
                </div>
              ))}
            </div>
          </div>

          {/* Farmer affordability callout */}
          <div className="mt-auto rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-100">
            At <strong className="font-mono text-white">&#8377;999/yr</strong>, renewal equals{' '}
            <strong>~10 kg export grapes</strong> or{' '}
            <strong>6&ndash;7 kg export Bhagwa pomegranate</strong> &mdash; a negligible annual
            insurance cost versus catching 10% early clogging before yield damage begins.
          </div>

          <p className="text-[10px] leading-snug text-slate-500">
            Direct 3-yr cost = hardware COGS ({formatINR(3730)} @ 1k / {formatINR(2795)} @ 10k) +
            3 &times; {formatINR(RECURRING_OPEX_YEARLY)} OpEx.
          </p>
        </div>
      )}
    </section>
  );
}
