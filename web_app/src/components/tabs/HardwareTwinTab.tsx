import { useState } from 'react';
import { ChevronDown, Cpu, Wrench } from 'lucide-react';
import { COGS_VOLUME_TIERS, formatINR, ITEMIZED_BOM } from '../../core/economics';
import { HARDWARE_HOTSPOTS } from '../hardware/hardwareHotspots';
import { HardwareProofRow } from '../hardware/HardwareProofRow';
import { HardwareSchematicCard } from '../hardware/HardwareSchematicCard';

export function HardwareTwinTab() {
  const [selectedHotspotId, setSelectedHotspotId] = useState(5);
  const [hoveredHotspotId, setHoveredHotspotId] = useState<number | null>(null);
  const [showFullBom, setShowFullBom] = useState(false);

  const activeId = hoveredHotspotId ?? selectedHotspotId;
  const selected =
    HARDWARE_HOTSPOTS.find((h) => h.id === activeId) ?? HARDWARE_HOTSPOTS[0];

  return (
    <div className="flex flex-col gap-4">
      {/* Row 1: Side-by-Side Interactive Hardware Comparison + Shared Inspector */}
      <section className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <HardwareSchematicCard
            variant="benchtop"
            selectedId={selectedHotspotId}
            hoveredId={hoveredHotspotId}
            onSelect={setSelectedHotspotId}
            onHover={setHoveredHotspotId}
          />
          <HardwareSchematicCard
            variant="commercial"
            selectedId={selectedHotspotId}
            hoveredId={hoveredHotspotId}
            onSelect={setSelectedHotspotId}
            onHover={setHoveredHotspotId}
          />
        </div>

        {/* Shared Interactive Component Inspector Strip */}
        <div className="panel-card rounded-xl border-cyan-500/35 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 font-mono text-sm font-bold text-cyan-200 ring-1 ring-cyan-500/50">
                {selected.id}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">{selected.title}</h3>
                  <span className="inline-flex items-center gap-1 rounded border border-[#243447] bg-[#0B1117] px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                    <Cpu className="h-3 w-3" />
                    Paired Benchtop &harr; Field Mapping
                  </span>
                </div>

                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-md border border-[#1F2D3D] bg-[#0B1117] px-3 py-1.5 text-xs">
                    <span className="font-mono text-[9.5px] uppercase tracking-wider text-cyan-400">
                      Sem-2 Lab Rig
                    </span>
                    <div className="mt-0.5 font-medium text-slate-200">
                      {selected.benchtopPart}{' '}
                      <span className="font-mono text-cyan-300">({selected.benchtopCost})</span>
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F2D3D] bg-[#0B1117] px-3 py-1.5 text-xs">
                    <span className="font-mono text-[9.5px] uppercase tracking-wider text-amber-400">
                      Commercial Solar Pod
                    </span>
                    <div className="mt-0.5 font-medium text-slate-200">
                      {selected.commercialPart}{' '}
                      <span className="font-mono text-amber-300">({selected.commercialCost})</span>
                    </div>
                  </div>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  <strong className="text-emerald-300">Engineering Rationale:</strong>{' '}
                  {selected.rationale}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowFullBom((prev) => !prev)}
              aria-expanded={showFullBom}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/12 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <Wrench className="h-3.5 w-3.5" />
              {showFullBom ? 'Hide Full 11-Item BOM' : 'Show Full 11-Item BOM'}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showFullBom ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {/* Expandable Full 11-Item 4-Tier BOM Table */}
          {showFullBom && (
            <div className="mt-3 overflow-x-auto rounded-lg border border-[#1F2D3D] bg-[#0B1117]">
              <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2D3D] bg-[#0E1621] text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="px-3 py-2 font-semibold">Component</th>
                    <th className="px-3 py-2 font-semibold">Engineering Spec / Delta</th>
                    <th className="px-3 py-2 text-right font-semibold">Sem-2 (1u)</th>
                    <th className="px-3 py-2 text-right font-semibold">Pilot (100u)</th>
                    <th className="px-3 py-2 text-right font-semibold">Comm (1k)</th>
                    <th className="px-3 py-2 text-right font-semibold">Mass (10k)</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {ITEMIZED_BOM.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-[#1F2D3D]/60 last:border-b-0 hover:bg-white/[0.02]"
                    >
                      <td className="px-3 py-1.5 font-sans font-medium text-white">
                        {row.component}
                      </td>
                      <td className="px-3 py-1.5 font-sans text-[11px] text-slate-400">
                        {row.specNote}
                      </td>
                      <td className="px-3 py-1.5 text-right text-slate-300">
                        {formatINR(row.sem2)}
                      </td>
                      <td className="px-3 py-1.5 text-right text-slate-300">
                        {formatINR(row.pilot100)}
                      </td>
                      <td className="px-3 py-1.5 text-right text-cyan-300">
                        {formatINR(row.commercial1000)}
                      </td>
                      <td className="px-3 py-1.5 text-right text-emerald-300">
                        {formatINR(row.mass10000)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-cyan-500/35 bg-[#111923] font-bold">
                    <td className="px-3 py-2 font-sans text-white" colSpan={2}>
                      Total Unit COGS (INR / node)
                    </td>
                    {COGS_VOLUME_TIERS.map((tier) => (
                      <td
                        key={tier.id}
                        className={`px-3 py-2 text-right ${
                          tier.id === 'commercial1000'
                            ? 'text-cyan-300'
                            : tier.id === 'mass10000'
                              ? 'text-emerald-300'
                              : 'text-white'
                        }`}
                      >
                        {formatINR(tier.total)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Two Technical Proof Cards */}
      <HardwareProofRow />
    </div>
  );
}
