import { formatINR, ITEMIZED_BOM, type BomLineItem } from '../../core/economics';

export interface HardwareHotspotSpec {
  id: number;
  title: string;
  shortLabel: string;
  benchtopCallout: string;
  commercialCallout: string;
  benchtopPart: string;
  benchtopBomIds: readonly string[];
  benchtopCostTotal: number;
  benchtopCost: string;
  commercialPart: string;
  commercialBomIds: readonly string[];
  commercialCostTotal: number;
  commercialCost: string;
  rationale: string;
}

const BOM_BY_ID: Readonly<Record<string, BomLineItem>> = Object.fromEntries(
  ITEMIZED_BOM.map((row) => [row.id, row]),
);

function resolveBomCost(
  ids: readonly string[],
  tier: 'sem2' | 'commercial1000',
  note?: string,
): { total: number; display: string } {
  const values = ids.map((id) => {
    const row = BOM_BY_ID[id];
    if (!row) {
      throw new Error(`Unknown BOM item id "${id}" in hardwareHotspots.ts`);
    }
    return row[tier];
  });
  const total = values.reduce((sum, val) => sum + val, 0);
  const scaleTag = tier === 'commercial1000' ? ' @ 1k' : '';
  const expr =
    values.length > 1
      ? `${values.map(formatINR).join(' + ')} = ${formatINR(total)}`
      : formatINR(total);
  return {
    total,
    display: `${expr}${scaleTag}${note ? ` · ${note}` : ''}`,
  };
}

interface HotspotSeed {
  id: number;
  title: string;
  shortLabel: string;
  benchtopCallout: string;
  commercialCallout: string;
  benchtopPart: string;
  benchtopBomIds: readonly string[];
  benchtopNote?: string;
  commercialPart: string;
  commercialBomIds: readonly string[];
  commercialNote?: string;
  rationale: string;
}

const HOTSPOT_SEEDS: readonly HotspotSeed[] = [
  {
    id: 1,
    title: 'Fluid Supply & Solar Power',
    shortLabel: 'Tank / 10 W Solar',
    benchtopCallout: '20 L Tank',
    commercialCallout: '10 W Solar',
    benchtopPart: '20 L Recirculating Reservoir Tank',
    benchtopBomIds: ['benchtop_kit'],
    benchtopNote: 'incl. pump & drip kit',
    commercialPart: '10 W Monocrystalline Solar Panel',
    commercialBomIds: ['solar_bat'],
    commercialNote: 'incl. LiFePO4 pack',
    rationale:
      'Lab rig runs closed-loop from a 20 L acrylic tank for repeatable clogging trials. Field pods mount a 10 W solar panel overhead to shade the enclosure and power 24/7 off-grid telemetry.',
  },
  {
    id: 2,
    title: 'Pump Drive / LiFePO4 & IP65 Box',
    shortLabel: 'PWM Pump / IP65 Box',
    benchtopCallout: '12 V PWM Pump',
    commercialCallout: 'IP65 + LiFePO4',
    benchtopPart: '12 V 60 W PWM Diaphragm Pump & Base',
    benchtopBomIds: ['enclosure'],
    benchtopNote: 'box/mount; pump in #1 kit',
    commercialPart: 'LiFePO4 32700 Pack + Light-Gray IP65 Box',
    commercialBomIds: ['enclosure'],
    commercialNote: 'box + PG9; cells in #1 pack',
    rationale:
      'Benchtop PWM driver modulates head pressure cleanly. Field pods use LiFePO4 cells that survive 40–43 °C Deccan summers inside a UV-stabilized light-gray IP65 enclosure with rodent conduit.',
  },
  {
    id: 3,
    title: 'Compute Core & On-Device TinyML',
    shortLabel: 'ESP32 / Custom PCB',
    benchtopCallout: 'ESP32 DevKit',
    commercialCallout: 'ESP32 PCB',
    benchtopPart: 'ESP32 DevKit V1 + Perfboard',
    benchtopBomIds: ['esp32', 'pcb_tvs'],
    commercialPart: 'ESP32-WROOM-32E Custom PCB + TVS + Watchdog',
    commercialBomIds: ['esp32', 'pcb_tvs'],
    rationale:
      'Executes the 837-param (3.35 KB) TinyML MLP locally at ~1–2 ms est. latency. Custom PCB adds TVS surge clamping for rural power transients and an external watchdog for 24/7 auto-recovery.',
  },
  {
    id: 4,
    title: 'Precision ADC & Rural 4G Telemetry',
    shortLabel: 'ADS1115 / 4G SMA',
    benchtopCallout: 'ADS1115 ADC',
    commercialCallout: 'A7670C 4G',
    benchtopPart: 'External 16-bit ADS1115 ADC Module',
    benchtopBomIds: ['ads1115'],
    commercialPart: 'SIMCom A7670C 4G LTE + External SMA + ADS1115',
    commercialBomIds: ['a7670c', 'ads1115'],
    rationale:
      'External 16-bit ADS1115 resolves sub-0.01 bar transients where ESP32’s internal 12-bit ADC fails. A7670C covers Jio 4G LTE with 2G fallback for rural Maharashtra cell towers (no Wi-Fi required).',
  },
  {
    id: 5,
    title: 'Pressure Transducer & Anti-Silt Mount',
    shortLabel: 'Anti-Silt Pressure',
    benchtopCallout: 'SS Pressure',
    commercialCallout: 'Anti-Silt G1/4',
    benchtopPart: 'SS 0–5 bar Transducer (Vertical Tee)',
    benchtopBomIds: ['pressure'],
    commercialPart: 'Vertical 12-o’clock Anti-Silt G1/4 Transducer',
    commercialBomIds: ['pressure'],
    rationale:
      'Mounting the pressure tap vertically at the 12-o’clock crown of the PVC sub-mainline prevents suspended silt and calcite particles from settling into the G1/4 orifice during pump shutoff.',
  },
  {
    id: 6,
    title: 'Flow Sensor & Retrofit Manifold',
    shortLabel: 'Flow / DN40 Unions',
    benchtopCallout: 'Flow + Laterals',
    commercialCallout: 'DN40 + Unions',
    benchtopPart: 'YF-S201 + 4×16 mm Laterals & Micro-Valves',
    benchtopBomIds: ['flow', 'plumbing'],
    benchtopNote: 'laterals in #1 kit',
    commercialPart: 'Brass YF-DN40 Turbine + 63 mm PVC Unions',
    commercialBomIds: ['flow', 'plumbing'],
    rationale:
      'Benchtop micro-valves emulate progressive 0–45% clogging on demand. Field brass DN40 turbine handles high flow rates with PVC union couplings enabling a 10-minute village-plumber retrofit.',
  },
];

export const HARDWARE_HOTSPOTS: readonly HardwareHotspotSpec[] = HOTSPOT_SEEDS.map((seed) => {
  const bench = resolveBomCost(seed.benchtopBomIds, 'sem2', seed.benchtopNote);
  const comm = resolveBomCost(seed.commercialBomIds, 'commercial1000', seed.commercialNote);
  return {
    id: seed.id,
    title: seed.title,
    shortLabel: seed.shortLabel,
    benchtopCallout: seed.benchtopCallout,
    commercialCallout: seed.commercialCallout,
    benchtopPart: seed.benchtopPart,
    benchtopBomIds: seed.benchtopBomIds,
    benchtopCostTotal: bench.total,
    benchtopCost: bench.display,
    commercialPart: seed.commercialPart,
    commercialBomIds: seed.commercialBomIds,
    commercialCostTotal: comm.total,
    commercialCost: comm.display,
    rationale: seed.rationale,
  };
});
