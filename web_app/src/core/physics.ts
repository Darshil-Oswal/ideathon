/**
 * Exact TypeScript mirror of `python_ml/physics_engine.py`.
 *
 * Models a 1-acre drip-irrigation zone: 5 HP 3-phase centrifugal pump,
 * 63 mm PVC sub-mainline, and 25 LDPE laterals x 60 emitters @ 4 LPH
 * (1,500 emitters, nominal Q0 = 100.0 LPM, nominal V0 = 415.0 V,
 * baseline static borewell lift H_static0 = 15.0 m, 1 bar = 10.0 m head).
 *
 * Purely offline, deterministic physics with zero external calls.
 */

import type {
  EmitterType,
  GateStatus,
  KortewegMoensResult,
  SimulationInputs,
  SimulationOutput,
} from './types';

// ---------------------------------------------------------------------------
// Calibrated coupled-network constants (identical to physics_engine.py)
// ---------------------------------------------------------------------------
export const Q0_LPM = 100.0;
export const V0_VOLTS = 415.0;
export const H_STATIC0_M = 15.0;
export const M_PER_BAR = 10.0;

export const H_SHUT0_M = 32.0;
export const R_SYS_M_PER_LPM2 = 0.000597;
export const R_FILTER_MAX_M_PER_LPM2 = 0.0012;
export const H0_M = 11.03; // 32.0 - 15.0 - 0.000597 * 100.0**2
export const P0_BAR = H0_M / M_PER_BAR; // 1.103 bar

export const X_NPC = 0.5;
export const X_PC = 0.04;
export const X_LEAK = 0.5;
export const PC_KNEE_BAR = 0.55;
export const PC_KNEE_M = PC_KNEE_BAR * M_PER_BAR; // 5.5 m
export const PC_GATE_BAR = 0.6;

export const K0_NPC = Q0_LPM / Math.pow(H0_M, X_NPC);
export const K0_PC = Q0_LPM / Math.pow(H0_M, X_PC);

// Input clamping bounds (physical safe ranges)
export const CLOG_RANGE: readonly [number, number] = [0.0, 0.45];
export const VOLTAGE_RANGE: readonly [number, number] = [300.0, 480.0];
export const LIFT_RANGE: readonly [number, number] = [10.0, 35.0];
export const LEAK_RANGE: readonly [number, number] = [0.0, 30.0];
export const FILTER_RANGE: readonly [number, number] = [0.0, 1.0];

// Realistic low-cost sensor noise standard deviations
export const SIGMA_P_BAR = 0.008;
export const SIGMA_Q_REL = 0.012; // 1.2% relative flow noise
export const SIGMA_SURGE = 0.04;
export const SIGMA_TAU_S = 0.8;
export const SIGMA_RIPPLE_BAR = 0.0018;

// Transient signature baselines
export const SURGE_BASELINE = 1.6;
export const TAU_BASELINE_S = 18.0;
export const RIPPLE_BASELINE_BAR = 0.012;

export const FEATURE_NAMES: readonly string[] = [
  'dK_pct',
  'pressure_ripple_bar',
  'tau_decay_s',
  'startup_surge_ratio',
  'P_bar',
  'Q_lpm',
];

export function clamp(value: number, lo: number, hi: number): number {
  const v = Number(value);
  if (!Number.isFinite(v)) {
    return lo;
  }
  return Math.max(lo, Math.min(hi, v));
}

function normalizeEmitterType(emitterType: string): EmitterType {
  const upper = String(emitterType).toUpperCase();
  if (upper === 'PC') return 'PC';
  if (upper === 'NPC') return 'NPC';
  return 'NPC';
}

function gaussianRandom(): number {
  // Box-Muller transform; clamp u1 away from 0 to avoid -Infinity from log(0)
  const u1 = Math.max(Math.random(), 1e-12);
  const u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

export function pumpSpeedRatio(voltageV: number): number {
  const vClamped = clamp(voltageV, VOLTAGE_RANGE[0], VOLTAGE_RANGE[1]);
  return 1.0 + (2.0 / 3.0) * ((vClamped - V0_VOLTS) / V0_VOLTS);
}

export function emitterFlowLpm(
  hM: number,
  clogFrac: number,
  emitterType: EmitterType = 'NPC',
): number {
  const h = Number.isFinite(hM) ? Math.max(0.0, hM) : 0.0;
  if (h === 0.0) {
    return 0.0;
  }
  const health = 1.0 - clamp(clogFrac, CLOG_RANGE[0], CLOG_RANGE[1]);
  const etype = normalizeEmitterType(emitterType);
  if (etype === 'PC') {
    const qKnee = health * K0_PC * Math.pow(PC_KNEE_M, X_PC);
    if (h >= PC_KNEE_M) {
      return health * K0_PC * Math.pow(h, X_PC);
    }
    return qKnee * Math.pow(h / PC_KNEE_M, X_NPC);
  }
  return health * K0_NPC * Math.pow(h, X_NPC);
}

export function leakFlowLpm(hM: number, leakLpmNominal: number): number {
  const h = Number.isFinite(hM) ? Math.max(0.0, hM) : 0.0;
  if (h === 0.0) {
    return 0.0;
  }
  const leakNom = clamp(leakLpmNominal, LEAK_RANGE[0], LEAK_RANGE[1]);
  if (leakNom <= 0.0) {
    return 0.0;
  }
  const kLeak = leakNom / Math.pow(H0_M, X_LEAK);
  return kLeak * Math.pow(h, X_LEAK);
}

export function kortewegMoensSpeeds(lengthM = 60.0): KortewegMoensResult {
  const kWaterPa = 2.15e9;
  const rhoKgM3 = 1000.0;
  const c0MS = Math.sqrt(kWaterPa / rhoKgM3);
  const safeLength = Number.isFinite(lengthM) ? Math.max(0.0, lengthM) : 60.0;

  const pipes = {
    DN50_steel: { E_pa: 200.0e9, d_inner_mm: 53.0, wall_mm: 3.5 },
    PVC_63mm: { E_pa: 3.0e9, d_inner_mm: 57.0, wall_mm: 3.0 },
    LDPE_16mm: { E_pa: 0.25e9, d_inner_mm: 13.6, wall_mm: 1.2 },
  } as const;

  const round2 = (x: number): number => Math.round(x * 100) / 100;

  const computePipe = (spec: { E_pa: number; d_inner_mm: number; wall_mm: number }) => {
    const complianceRatio = (kWaterPa / spec.E_pa) * (spec.d_inner_mm / spec.wall_mm);
    const waveSpeedMS = c0_safe_div(c0MS, Math.sqrt(1.0 + complianceRatio));
    const roundTripMs = ((2.0 * safeLength) / waveSpeedMS) * 1000.0;
    return {
      wave_speed_m_s: round2(waveSpeedMS),
      round_trip_ms_60m: round2(roundTripMs),
      E_gpa: spec.E_pa / 1.0e9,
      d_inner_mm: spec.d_inner_mm,
      wall_mm: spec.wall_mm,
    };
  };

  return {
    DN50_steel: computePipe(pipes.DN50_steel),
    PVC_63mm: computePipe(pipes.PVC_63mm),
    LDPE_16mm: computePipe(pipes.LDPE_16mm),
  };
}

function c0_safe_div(num: number, den: number): number {
  return den > 0 ? num / den : 0;
}

function computeTransients(
  clogFrac: number,
  leakLpmNominal: number,
  filterFouling: number,
  hSubM: number,
  qTotalLpm: number,
): [number, number, number] {
  if (qTotalLpm <= 0.0 || hSubM <= 0.0) {
    return [0.0, 0.0, 0.0];
  }

  const leakFrac = leakLpmNominal / Q0_LPM;

  // 1. Startup fill surge ratio (Q_peak_30s / Q_steady)
  const surgeDenom = Math.max(1.0 - clogFrac + 0.8 * leakFrac, 0.35);
  const startupSurgeRatio = (SURGE_BASELINE * (1.0 - 0.15 * clogFrac)) / surgeDenom;

  // 2. Post-shutoff viscoelastic pressure decay time constant (s)
  const drainageFactor = Math.pow(1.0 - clogFrac, 2.0) + 12.0 * leakFrac;
  const tauDecayS = TAU_BASELINE_S / Math.max(drainageFactor, 0.1);

  // 3. Steady-state RMS pressure ripple (bar)
  const headMod = 0.6 + 0.4 * Math.sqrt(Math.max(hSubM, 0.0) / H0_M);
  const rippleBase =
    RIPPLE_BASELINE_BAR +
    0.045 * clogFrac +
    0.055 * leakFrac +
    1.8 * clogFrac * leakFrac +
    0.006 * filterFouling;
  const pressureRippleBar = rippleBase * headMod;

  return [startupSurgeRatio, tauDecayS, pressureRippleBar];
}

function solveHeadBisection(
  residual: (hM: number) => number,
  hiBound: number,
): number {
  // residual(h) is strictly decreasing on [0, hiBound]
  const fLo = residual(0.0);
  if (fLo <= 0.0) {
    return 0.0;
  }
  const fHi = residual(hiBound);
  if (fHi >= 0.0) {
    return hiBound;
  }

  let lo = 0.0;
  let hi = hiBound;
  for (let i = 0; i < 120; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi || hi - lo <= 1e-12) {
      return mid;
    }
    const fMid = residual(mid);
    if (fMid === 0.0) {
      return mid;
    }
    if (fMid > 0.0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

export function simulateCycle(
  params: Partial<SimulationInputs> = {},
  addNoise = false,
): SimulationOutput {
  const etype = normalizeEmitterType(params.emitterType ?? 'NPC');
  const clog = clamp(params.clogFrac ?? 0.0, CLOG_RANGE[0], CLOG_RANGE[1]);
  const voltage = clamp(params.voltageV ?? V0_VOLTS, VOLTAGE_RANGE[0], VOLTAGE_RANGE[1]);
  const hStatic = clamp(params.hStaticM ?? H_STATIC0_M, LIFT_RANGE[0], LIFT_RANGE[1]);
  const leakNom = clamp(params.leakLpmNominal ?? 0.0, LEAK_RANGE[0], LEAK_RANGE[1]);
  const fouling = clamp(params.filterFouling ?? 0.0, FILTER_RANGE[0], FILTER_RANGE[1]);

  const nSpeed = pumpSpeedRatio(voltage);
  const rFilter = fouling * R_FILTER_MAX_M_PER_LPM2;
  const rTotal = R_SYS_M_PER_LPM2 + rFilter;
  const hNetShut = nSpeed * nSpeed * H_SHUT0_M - hStatic;

  let hTrue = 0.0;
  let qEmitTrue = 0.0;
  let qLeakTrue = 0.0;
  let qTrue = 0.0;

  if (hNetShut > 0.0) {
    const residual = (hM: number): number => {
      const qM = emitterFlowLpm(hM, clog, etype) + leakFlowLpm(hM, leakNom);
      return hNetShut - rTotal * (qM * qM) - hM;
    };

    hTrue = solveHeadBisection(residual, hNetShut);
    qEmitTrue = emitterFlowLpm(hTrue, clog, etype);
    qLeakTrue = leakFlowLpm(hTrue, leakNom);
    qTrue = qEmitTrue + qLeakTrue;
  }

  const pTrue = hTrue / M_PER_BAR;
  const [surgeTrue, tauTrue, rippleTrue] = computeTransients(
    clog,
    leakNom,
    fouling,
    hTrue,
    qTrue,
  );

  let pMeas = pTrue;
  let qMeas = qTrue;
  let surgeMeas = surgeTrue;
  let tauMeas = tauTrue;
  let rippleMeas = rippleTrue;

  if (addNoise) {
    if (qTrue > 0.0) {
      pMeas = Math.max(0.0, pTrue + gaussianRandom() * SIGMA_P_BAR);
      qMeas = Math.max(0.0, qTrue + gaussianRandom() * (SIGMA_Q_REL * qTrue));
      surgeMeas = Math.max(0.0, surgeTrue + gaussianRandom() * SIGMA_SURGE);
      tauMeas = Math.max(0.5, tauTrue + gaussianRandom() * SIGMA_TAU_S);
      rippleMeas = Math.max(0.0, rippleTrue + gaussianRandom() * SIGMA_RIPPLE_BAR);
    } else {
      pMeas = 0.0;
      qMeas = 0.0;
      surgeMeas = 0.0;
      tauMeas = 0.0;
      rippleMeas = 0.0;
    }
  }

  const hMeas = pMeas * M_PER_BAR;
  const xAssumed = etype === 'PC' ? X_PC : X_NPC;
  const k0Assumed = etype === 'PC' ? K0_PC : K0_NPC;

  const kNormTrue = qTrue > 0.0 ? qTrue / Math.pow(Math.max(hTrue, 1e-4), xAssumed) : 0.0;
  const dkPctTrue = (100.0 * (kNormTrue - k0Assumed)) / k0Assumed;

  const kNorm = qMeas > 0.0 ? qMeas / Math.pow(Math.max(hMeas, 1e-4), xAssumed) : 0.0;
  const dkPct = (100.0 * (kNorm - k0Assumed)) / k0Assumed;
  const dqPct = (100.0 * (qMeas - Q0_LPM)) / Q0_LPM;
  const dpPct = (100.0 * (pMeas - P0_BAR)) / P0_BAR;

  const gateStatus: GateStatus =
    etype === 'PC' && pMeas < PC_GATE_BAR ? 'LOW_PRESSURE_GATE' : 'ACTIVE';

  const features: [number, number, number, number, number, number] = [
    dkPct,
    rippleMeas,
    tauMeas,
    surgeMeas,
    pMeas,
    qMeas,
  ];

  return {
    inputs: {
      clogFrac: clog,
      voltageV: voltage,
      hStaticM: hStatic,
      leakLpmNominal: leakNom,
      filterFouling: fouling,
      emitterType: etype,
    },
    nSpeed,
    rFilter,
    H_sub_m_true: hTrue,
    P_bar_true: pTrue,
    Q_emit_lpm_true: qEmitTrue,
    Q_leak_lpm_true: qLeakTrue,
    Q_lpm_true: qTrue,
    K_norm_true: kNormTrue,
    dK_pct_true: dkPctTrue,
    startup_surge_ratio_true: surgeTrue,
    tau_decay_s_true: tauTrue,
    pressure_ripple_bar_true: rippleTrue,
    H_sub_m: hMeas,
    P_bar: pMeas,
    Q_lpm: qMeas,
    K_norm: kNorm,
    dQ_pct: dqPct,
    dP_pct: dpPct,
    dK_pct: dkPct,
    startup_surge_ratio: surgeMeas,
    tau_decay_s: tauMeas,
    pressure_ripple_bar: rippleMeas,
    gate_status: gateStatus,
    feature_names: [...FEATURE_NAMES],
    features,
  };
}
