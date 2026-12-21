/**
 * Exact report-verified Maharashtra crop ROI economics, monetization models,
 * itemized BOM scaling tables, competitor benchmarks, and ADC noise generator.
 *
 * Purely offline engineering-economic modeling (2024–2026 Maharashtra baselines).
 * Zero external calls, zero PII, NaN/Infinity-safe arithmetic.
 */

export type CropKey = 'export_grapes' | 'pomegranate' | 'domestic_grapes' | 'sugarcane';
export type AssumptionTier = 'conservative' | 'base' | 'optimistic';

export interface CropBaseline {
  key: CropKey;
  label: string;
  belt: string;
  revenuePerAcre: number;
  fertSpendPerAcre: number;
  lateralCostPerAcre: number;
  yieldRate: Record<AssumptionTier, number>;
  fertRate: Record<AssumptionTier, number>;
  emittersPerAcre: number;
}

export interface RoiResult {
  acres: number;
  emitters: number;
  yieldLossAvoided: number;
  fertigationSaved: number;
  lateralLifeSaved: number;
  annualBenefit: number;
  year1Cost: number;
  fiveYearCost: number;
  fiveYearBenefit: number;
  paybackMonths: number;
  fiveYearBcr: number;
}

export const MODEL_B_YEAR1_COST = 6998; // ₹5,999 HW + ₹999 Yr-1 SaaS
export const MODEL_B_FIVE_YEAR_COST = 10994; // ₹5,999 + 5 * ₹999
export const RECURRING_OPEX_YEARLY = 700;

export const CROP_BASELINES: Record<CropKey, CropBaseline> = {
  export_grapes: {
    key: 'export_grapes',
    label: 'Export Grapes',
    belt: 'Nashik / Sangli',
    revenuePerAcre: 650000,
    fertSpendPerAcre: 35000,
    lateralCostPerAcre: 18000,
    yieldRate: { conservative: 0.04, base: 0.08, optimistic: 0.12 },
    fertRate: { conservative: 0.05, base: 0.1, optimistic: 0.12 },
    emittersPerAcre: 1500,
  },
  pomegranate: {
    key: 'pomegranate',
    label: 'Bhagwa Pomegranate',
    belt: 'Solapur / Nashik',
    revenuePerAcre: 605000,
    fertSpendPerAcre: 35000,
    lateralCostPerAcre: 16000,
    yieldRate: { conservative: 0.04, base: 0.08, optimistic: 0.12 },
    fertRate: { conservative: 0.05, base: 0.1, optimistic: 0.12 },
    emittersPerAcre: 1500,
  },
  domestic_grapes: {
    key: 'domestic_grapes',
    label: 'Domestic Grapes',
    belt: 'Sangli / Solapur',
    revenuePerAcre: 360000,
    fertSpendPerAcre: 30000,
    lateralCostPerAcre: 18000,
    yieldRate: { conservative: 0.04, base: 0.07, optimistic: 0.1 },
    fertRate: { conservative: 0.05, base: 0.1, optimistic: 0.12 },
    emittersPerAcre: 1500,
  },
  sugarcane: {
    key: 'sugarcane',
    label: 'Drip Sugarcane',
    belt: 'Pune / Kolhapur / Nagar',
    revenuePerAcre: 187500,
    fertSpendPerAcre: 18000,
    lateralCostPerAcre: 18000,
    yieldRate: { conservative: 0.03, base: 0.06, optimistic: 0.1 },
    fertRate: { conservative: 0.05, base: 0.1, optimistic: 0.12 },
    emittersPerAcre: 1500,
  },
};

export const CROP_ORDER: readonly CropKey[] = [
  'export_grapes',
  'pomegranate',
  'domestic_grapes',
  'sugarcane',
];

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${inrFormatter.format(safe)}`;
}

export function computeCropRoi(
  cropKey: CropKey,
  acresInput: number,
  tier: AssumptionTier,
): RoiResult {
  const crop = CROP_BASELINES[cropKey];
  const acres = Number.isFinite(acresInput) ? Math.max(0.5, Math.min(5.0, acresInput)) : 2.5;

  const yieldLossAvoided = acres * crop.revenuePerAcre * crop.yieldRate[tier];
  const fertigationSaved = acres * crop.fertSpendPerAcre * crop.fertRate[tier];
  // Extending lateral life from 3.5 to 7 yrs avoids 1 unsubsidized replacement in the 7-yr PMKSY lock-in.
  const lateralLifeSaved = acres * (crop.lateralCostPerAcre / 7);
  const annualBenefit = yieldLossAvoided + fertigationSaved + lateralLifeSaved;

  const paybackMonths = annualBenefit > 0 ? (MODEL_B_YEAR1_COST / annualBenefit) * 12 : 0;
  const fiveYearBenefit = annualBenefit * 5;
  const fiveYearBcr = fiveYearBenefit / MODEL_B_FIVE_YEAR_COST;

  return {
    acres,
    emitters: Math.round(acres * crop.emittersPerAcre),
    yieldLossAvoided,
    fertigationSaved,
    lateralLifeSaved,
    annualBenefit,
    year1Cost: MODEL_B_YEAR1_COST,
    fiveYearCost: MODEL_B_FIVE_YEAR_COST,
    fiveYearBenefit,
    paybackMonths,
    fiveYearBcr,
  };
}

// ---------------------------------------------------------------------------
// Three Monetization Models (3-Year Unit Economics, OpEx = ₹700/yr)
// ---------------------------------------------------------------------------
export interface MonetizationModel {
  id: 'A' | 'B' | 'C';
  name: string;
  badge?: string;
  pricingLabel: string;
  channelMarginLabel: string;
  netRevenue3Yr: number;
  directCost1k: number;
  contribution1k: number;
  marginPct1k: number;
  contribution10k: number;
  marginPct10k: number;
  recommended: boolean;
}

export const MONETIZATION_MODELS: readonly MonetizationModel[] = [
  {
    id: 'A',
    name: 'Model A: Pure CapEx (3-Yr SIM)',
    pricingLabel: '₹8,499 one-time',
    channelMarginLabel: '20% dealer',
    netRevenue3Yr: 6799,
    directCost1k: 5830,
    contribution1k: 969,
    marginPct1k: 14.3,
    contribution10k: 1904,
    marginPct10k: 28.0,
    recommended: false,
  },
  {
    id: 'B',
    name: 'Model B: Hybrid HW + SaaS',
    badge: 'Recommended',
    pricingLabel: '₹5,999 + ₹999/yr',
    channelMarginLabel: '18% on HW only',
    netRevenue3Yr: 7916,
    directCost1k: 5830,
    contribution1k: 2086,
    marginPct1k: 26.4,
    contribution10k: 3021,
    marginPct10k: 38.2,
    recommended: true,
  },
  {
    id: 'C',
    name: 'Model C: B2B FPO / Sugar-Mill Bulk',
    pricingLabel: '₹4,999 + ₹600/yr',
    channelMarginLabel: '8% bulk',
    netRevenue3Yr: 6399,
    directCost1k: 5830,
    contribution1k: 569,
    marginPct1k: 8.9,
    contribution10k: 1504,
    marginPct10k: 23.5,
    recommended: false,
  },
];

export interface OpexSlice {
  label: string;
  amount: number;
  colorClass: string;
}

export const OPEX_BREAKDOWN: readonly OpexSlice[] = [
  { label: 'Pooled M2M SIM', amount: 420, colorClass: 'bg-cyan-400' },
  { label: 'Cloud / OTA', amount: 120, colorClass: 'bg-emerald-400' },
  { label: 'Warranty Reserve', amount: 120, colorClass: 'bg-amber-400' },
  { label: 'WA / IVR Alerts', amount: 40, colorClass: 'bg-sky-400' },
];

// ---------------------------------------------------------------------------
// Competitor Year-1 Outlay Benchmarks (INR)
// ---------------------------------------------------------------------------
export interface CompetitorBenchmark {
  name: string;
  shortLabel: string;
  year1Inr: number;
  note: string;
  kind: 'app' | 'ours_b' | 'ours_a' | 'competitor';
}

export const COMPETITOR_BENCHMARKS: readonly CompetitorBenchmark[] = [
  {
    name: 'BharatAgri (App Only)',
    shortLabel: 'BharatAgri',
    year1Inr: 1200,
    note: 'No hydraulic sensing',
    kind: 'app',
  },
  {
    name: 'Ours — Model B (Hybrid)',
    shortLabel: 'Ours · Model B',
    year1Inr: 6998,
    note: '1–3 ac zone',
    kind: 'ours_b',
  },
  {
    name: 'Ours — Model A (CapEx)',
    shortLabel: 'Ours · Model A',
    year1Inr: 8499,
    note: '1–3 ac zone',
    kind: 'ours_a',
  },
  {
    name: 'Fasal IoT Sensor',
    shortLabel: 'Fasal IoT',
    year1Inr: 39000,
    note: '5.6× Model B',
    kind: 'competitor',
  },
  {
    name: 'CultYvate Auto Drip',
    shortLabel: 'CultYvate',
    year1Inr: 100000,
    note: '14.3× Model B',
    kind: 'competitor',
  },
  {
    name: 'Netafim NetBeat',
    shortLabel: 'NetBeat',
    year1Inr: 449000,
    note: '64× Model B',
    kind: 'competitor',
  },
];

// ---------------------------------------------------------------------------
// Grouped Hardware COGS Volume Scaling (INR / unit)
// ---------------------------------------------------------------------------
export interface CogsTierRow {
  id: 'sem2' | 'pilot100' | 'commercial1000' | 'mass10000';
  tierLabel: string;
  sensing: number;
  computeComms: number;
  powerEnclosure: number;
  plumbingTestbed: number;
  assemblyQc: number;
  total: number;
}

export const COGS_VOLUME_TIERS: readonly CogsTierRow[] = [
  {
    id: 'sem2',
    tierLabel: 'Sem-2 Lab Rig (1u)',
    sensing: 1458,
    computeComms: 715,
    powerEnclosure: 250,
    plumbingTestbed: 1300,
    assemblyQc: 0,
    total: 3723,
  },
  {
    id: 'pilot100',
    tierLabel: 'Field Pilot (100u)',
    sensing: 1930,
    computeComms: 1295,
    powerEnclosure: 1330,
    plumbingTestbed: 320,
    assemblyQc: 450,
    total: 5325,
  },
  {
    id: 'commercial1000',
    tierLabel: 'Commercial (1,000u)',
    sensing: 1430,
    computeComms: 880,
    powerEnclosure: 920,
    plumbingTestbed: 220,
    assemblyQc: 280,
    total: 3730,
  },
  {
    id: 'mass10000',
    tierLabel: 'Mass Scale (10,000u)',
    sensing: 1100,
    computeComms: 675,
    powerEnclosure: 680,
    plumbingTestbed: 160,
    assemblyQc: 180,
    total: 2795,
  },
];

// ---------------------------------------------------------------------------
// Full 11-Row Itemized BOM (each category sums strictly to COGS_VOLUME_TIERS)
// ---------------------------------------------------------------------------
export type BomCategory =
  | 'sensing'
  | 'computeComms'
  | 'powerEnclosure'
  | 'plumbingTestbed'
  | 'assemblyQc';

export interface BomLineItem {
  id: string;
  component: string;
  category: BomCategory;
  specNote: string;
  sem2: number;
  pilot100: number;
  commercial1000: number;
  mass10000: number;
}

export const ITEMIZED_BOM: readonly BomLineItem[] = [
  {
    id: 'esp32',
    component: 'ESP32 MCU',
    category: 'computeComms',
    specNote: 'DevKit V1 (lab) → WROOM-32E bare module',
    sem2: 450,
    pilot100: 340,
    commercial1000: 240,
    mass10000: 195,
  },
  {
    id: 'ads1115',
    component: 'ADS1115 16-bit ADC',
    category: 'sensing',
    specNote: 'I²C PGA external ADC (+₹145 vs 12-bit)',
    sem2: 145,
    pilot100: 145,
    commercial1000: 110,
    mass10000: 85,
  },
  {
    id: 'pressure',
    component: 'SS Pressure Transducer',
    category: 'sensing',
    specNote: '0–5 bar, G1/4, 12-o’clock vertical anti-silt mount',
    sem2: 963,
    pilot100: 985,
    commercial1000: 740,
    mass10000: 575,
  },
  {
    id: 'flow',
    component: 'Flow Sensor',
    category: 'sensing',
    specNote: 'YF-S201 (lab) → Brass YF-DN40 turbine (field)',
    sem2: 350,
    pilot100: 800,
    commercial1000: 580,
    mass10000: 440,
  },
  {
    id: 'a7670c',
    component: 'SIMCom A7670C 4G + SMA',
    category: 'computeComms',
    specNote: '4G LTE (Jio) + 2G fallback + external antenna',
    sem2: 0,
    pilot100: 620,
    commercial1000: 440,
    mass10000: 340,
  },
  {
    id: 'pcb_tvs',
    component: 'Custom PCB, TVS & Watchdog',
    category: 'computeComms',
    specNote: 'Perfboard (lab) → 2-layer surge-protected PCB',
    sem2: 265,
    pilot100: 335,
    commercial1000: 200,
    mass10000: 140,
  },
  {
    id: 'solar_bat',
    component: '10 W Solar + LiFePO4 32700',
    category: 'powerEnclosure',
    specNote: '12 V adapter (lab) → high-temp Deccan battery pack',
    sem2: 0,
    pilot100: 780,
    commercial1000: 540,
    mass10000: 400,
  },
  {
    id: 'enclosure',
    component: 'IP65 Enclosure + PG9 + Conduit',
    category: 'powerEnclosure',
    specNote: 'Light-gray UV box + rodent-armored cable conduit',
    sem2: 250,
    pilot100: 550,
    commercial1000: 380,
    mass10000: 280,
  },
  {
    id: 'plumbing',
    component: 'PVC Saddle / Tee / Unions',
    category: 'plumbingTestbed',
    specNote: '63 mm union manifold (10-min plumber retrofit)',
    sem2: 180,
    pilot100: 320,
    commercial1000: 220,
    mass10000: 160,
  },
  {
    id: 'benchtop_kit',
    component: '20 L Tank, 12 V Pump & Drip Kit',
    category: 'plumbingTestbed',
    specNote: 'Recirculating Sem-2 PBL closed-loop test rig',
    sem2: 1120,
    pilot100: 0,
    commercial1000: 0,
    mass10000: 0,
  },
  {
    id: 'assembly_qc',
    component: 'Assembly, Calibration & QC',
    category: 'assemblyQc',
    specNote: 'Student-assembled (lab) → jig-calibrated hydro QC',
    sem2: 0,
    pilot100: 450,
    commercial1000: 280,
    mass10000: 180,
  },
];

// ---------------------------------------------------------------------------
// Deterministic 12-bit vs 16-bit ADC Waveform Comparison (121 pts, 0..30 s)
// ---------------------------------------------------------------------------
export interface AdcComparisonPoint {
  tSec: number;
  trueP: number;
  esp32Internal12Bit: number;
  ads1115External16Bit: number;
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededGaussian(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function buildAdcComparisonSeries(): AdcComparisonPoint[] {
  const points: AdcComparisonPoint[] = [];
  const rng = createSeededRng(0x51a72b4d);
  const totalSteps = 120; // 121 points: 0.00, 0.25, ..., 30.00 s

  for (let i = 0; i <= totalSteps; i += 1) {
    const tSec = i * 0.25;
    // Underlying smooth pressure transient + subtle +0.06 bar early-clog step near t = 12 s
    const stepShift = 0.06 / (1 + Math.exp(-(tSec - 12.0) / 1.1));
    const microWave = 0.022 * Math.sin(tSec * 0.65) + 0.009 * Math.sin(tSec * 1.9 + 0.4);
    const trueP = 1.12 + stepShift + microWave;

    // ESP32 internal 12-bit SAR ADC: non-linear DNL quantization + ~±0.14 bar RF/power jitter
    const nonLinearity = 0.018 * Math.sin(trueP * 14.0);
    const rawNoisy12 = trueP + nonLinearity + seededGaussian(rng) * 0.095 + (rng() - 0.5) * 0.14;
    const esp32Internal12Bit = Math.max(0.2, Math.round(rawNoisy12 / 0.045) * 0.045);

    // External 16-bit ADS1115 + PGA: razor-sharp trace within ±0.008 bar
    const adsNoise = seededGaussian(rng) * 0.0032;
    const clampedAdsDelta = Math.max(-0.0075, Math.min(0.0075, adsNoise));
    const ads1115External16Bit = Math.max(0.2, trueP + clampedAdsDelta);

    points.push({
      tSec: Math.round(tSec * 100) / 100,
      trueP: round4(trueP),
      esp32Internal12Bit: round4(esp32Internal12Bit),
      ads1115External16Bit: round4(ads1115External16Bit),
    });
  }

  return points;
}
