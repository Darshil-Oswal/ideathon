/**
 * Deterministic waveform builders for Tab 2: Signal & AI Lab.
 *
 * Uses a seeded Mulberry32 PRNG (zero unseeded Math.random() calls) and clamps
 * all outputs so NaN / Infinity can never occur even at zero flow or pressure.
 */

import { SIGMA_P_BAR, SIGMA_Q_REL } from './physics';
import type { SimulationOutput } from './types';

export interface StepComparisonPoint {
  tMin: number;
  qLpm: number;
  dKPct: number;
}

export type CycleStageId = 'startup' | 'steady' | 'decay' | 'sleep';

export interface CycleTransientPoint {
  tSec: number;
  stage: CycleStageId;
  stageLabel: string;
  pBar: number;
  qLpm: number;
  pRefNormal: number | null;
  pRefSlowClog: number | null;
  pRefFastLeak: number | null;
}

export const REF_TAU_SLOW_CLOG_S = 38.0;
export const REF_TAU_FAST_LEAK_S = 5.5;

function finiteOr(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function clampNonNeg(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function smoothstep(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/** Deterministic Mulberry32 PRNG returning uniform [0, 1). */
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

function round3(value: number): number {
  return Math.round(finiteOr(value, 0) * 1000) / 1000;
}

function round4(value: number): number {
  return Math.round(finiteOr(value, 0) * 10000) / 10000;
}

/**
 * Derive a stable integer seed from simulation parameters so noise traces stay
 * deterministic across renders for the same operating point.
 */
function seedFromSim(sim: SimulationOutput, salt: number): number {
  const { clogFrac, voltageV, hStaticM, leakLpmNominal, filterFouling } = sim.inputs;
  const raw =
    Math.round(clogFrac * 10000) * 31 +
    Math.round(voltageV * 100) * 17 +
    Math.round(hStaticM * 100) * 13 +
    Math.round(leakLpmNominal * 100) * 7 +
    Math.round(filterFouling * 1000) * 29 +
    salt;
  return (raw ^ 0x9e3779b9) >>> 0;
}

/**
 * Build 91-point 0..15 min step comparison series (every 10 s / 0.167 min).
 * t < 5.0 min holds baseline (baseSim); t >= 5.0 min smoothly transitions over
 * 30 s (0.5 min) into active `sim`.
 */
export function buildStepComparisonSeries(
  sim: SimulationOutput,
  baseSim: SimulationOutput,
  sensorNoiseEnabled = false,
): StepComparisonPoint[] {
  const points: StepComparisonPoint[] = [];
  const totalSteps = 90; // 91 points: 0, 10s, 20s, ..., 900s (15.0 min)
  const rng = createSeededRng(seedFromSim(sim, 101));

  const qBase = clampNonNeg(baseSim.Q_lpm_true);
  const qTarget = clampNonNeg(sim.Q_lpm_true);
  const dkTarget = finiteOr(sim.dK_pct_true, 0);

  for (let i = 0; i <= totalSteps; i += 1) {
    const tMin = (i * 15.0) / totalSteps;
    const alpha = tMin < 5.0 ? 0 : smoothstep((tMin - 5.0) / 0.5);

    let qLpm = qBase + (qTarget - qBase) * alpha;
    let dKPct = dkTarget * alpha;

    if (sensorNoiseEnabled && qLpm > 0) {
      const qNoise = seededGaussian(rng) * (SIGMA_Q_REL * qLpm);
      // Consistent conductance noise (~relative flow noise combined with P jitter)
      const pRef = Math.max(baseSim.P_bar_true * (1 - alpha) + sim.P_bar_true * alpha, 0.25);
      const xExp = sim.inputs.emitterType === 'PC' ? 0.04 : 0.5;
      const dkNoise =
        seededGaussian(rng) * (SIGMA_Q_REL * 100 * 0.6 + (SIGMA_P_BAR / pRef) * xExp * 100);
      qLpm = Math.max(0, qLpm + qNoise);
      dKPct = dKPct + dkNoise;
    }

    points.push({
      tMin: round3(tMin),
      qLpm: round3(qLpm),
      dKPct: round3(dKPct),
    });
  }

  return points;
}

function getStageMeta(tSec: number): { stage: CycleStageId; stageLabel: string } {
  if (tSec < 90) {
    return { stage: 'startup', stageLabel: '1. Startup & 90s Debounce' };
  }
  if (tSec < 540) {
    return { stage: 'steady', stageLabel: '2. Steady-State Window' };
  }
  if (tSec <= 660) {
    return { stage: 'decay', stageLabel: '3. Post-Shutoff Decay (τ)' };
  }
  return { stage: 'sleep', stageLabel: '4. Inter-Cycle Sleep' };
}

/**
 * Build 145-point 12-minute (0..720 s, every 5 s) irrigation cycle transient series.
 *
 * Stages:
 *   0–90 s   : Startup fill-surge & debounce (flow peaks near t = 27 s at Q * surge_ratio)
 *   90–540 s : Steady-state window with deterministic RMS pressure ripple
 *   540–660 s: Post-shutoff pressure decay τ + 3 dashed reference curves
 *   660–720 s: Inter-cycle sleep (Q = 0, P approaching 0)
 */
export function buildCycleTransientSeries(
  sim: SimulationOutput,
  baseSim: SimulationOutput,
  sensorNoiseEnabled = false,
): CycleTransientPoint[] {
  const points: CycleTransientPoint[] = [];
  const stepSec = 5;
  const maxSec = 720;
  const rng = createSeededRng(seedFromSim(sim, 307));

  const qSteady = clampNonNeg(sim.Q_lpm_true);
  const pSteady = clampNonNeg(sim.P_bar_true);
  const surgeRatio = Math.max(1.0, finiteOr(sim.startup_surge_ratio_true, 1.0));
  const tauActive = Math.max(1.0, finiteOr(sim.tau_decay_s_true, 18.0));
  const tauNormal = Math.max(1.0, finiteOr(baseSim.tau_decay_s_true, 18.0));
  const rippleRms = clampNonNeg(sim.pressure_ripple_bar_true);
  const isZeroFlow = qSteady <= 1e-6 || pSteady <= 1e-6;

  // Unit-RMS 3-harmonic deterministic ripple basis: sqrt(0.5*(1^2 + 0.72^2 + 0.69^2)) ~= 0.9986
  const rippleWave = (t: number): number =>
    rippleRms *
    (1.0 * Math.sin(t * 0.41) +
      0.72 * Math.sin(t * 1.13 + 0.9) +
      0.69 * Math.cos(t * 0.77 + 2.1));

  for (let tSec = 0; tSec <= maxSec; tSec += stepSec) {
    const { stage, stageLabel } = getStageMeta(tSec);

    if (isZeroFlow) {
      const inRefWindow = tSec >= 540 && tSec <= 660;
      points.push({
        tSec,
        stage,
        stageLabel,
        pBar: 0,
        qLpm: 0,
        pRefNormal: inRefWindow ? 0 : null,
        pRefSlowClog: inRefWindow ? 0 : null,
        pRefFastLeak: inRefWindow ? 0 : null,
      });
      continue;
    }

    let pBar = 0;
    let qLpm = 0;
    let pRefNormal: number | null = null;
    let pRefSlowClog: number | null = null;
    let pRefFastLeak: number | null = null;

    if (tSec < 90) {
      // Stage 1: Startup Fill-Surge & Debounce
      const pStart = Math.min(0.05, pSteady);
      const damped = 1.0 - Math.exp(-tSec / 18.0) * (Math.cos(tSec / 14.0) + 0.12 * Math.sin(tSec / 14.0));
      const pRaw = pStart + (pSteady - pStart) * damped;
      // Smoothly blend last 15 s into steady-state window to avoid any seam
      const endBlend = smoothstep((tSec - 75) / 15);
      pBar = pRaw * (1 - endBlend) + pSteady * endBlend;

      // Flow ramps up quickly and peaks at t ~= 25–30 s at Q_steady * startup_surge_ratio
      const fillRamp = 1.0 - Math.exp(-tSec / 5.5);
      const peakGauss = Math.exp(-0.5 * Math.pow((tSec - 27.0) / 14.0, 2));
      const settleMask = 1.0 - smoothstep((tSec - 70.0) / 20.0);
      const targetAtPeak = qSteady * surgeRatio;
      const baseQ = qSteady * fillRamp;
      const surgeAddon = Math.max(0, targetAtPeak - baseQ) * peakGauss * Math.min(1, tSec / 10.0) * settleMask;
      qLpm = baseQ + surgeAddon;
    } else if (tSec < 540) {
      // Stage 2: Steady-State Window with physical RMS pressure ripple
      // Taper ripple cleanly at the exact start/end edges so transitions stay crisp
      const edgeFade = smoothstep((tSec - 90) / 10) * (1 - smoothstep((tSec - 530) / 10));
      pBar = Math.max(0, pSteady + rippleWave(tSec) * edgeFade);
      qLpm = qSteady;
    } else if (tSec <= 660) {
      // Stage 3: Post-Shutoff Decay (t = 540..660 s)
      const dt = tSec - 540;
      pBar = pSteady * Math.exp(-dt / tauActive);
      // Flow shuts down smoothly over ~10 s
      qLpm = dt >= 15 ? 0 : qSteady * Math.exp(-dt / 2.8);

      pRefNormal = round4(pSteady * Math.exp(-dt / tauNormal));
      pRefSlowClog = round4(pSteady * Math.exp(-dt / REF_TAU_SLOW_CLOG_S));
      pRefFastLeak = round4(pSteady * Math.exp(-dt / REF_TAU_FAST_LEAK_S));
    } else {
      // Stage 4: Inter-Cycle Sleep (t = 665..720 s)
      const dt = tSec - 540;
      pBar = pSteady * Math.exp(-dt / tauActive);
      qLpm = 0;
    }

    if (sensorNoiseEnabled && tSec < 545 && qLpm > 0) {
      pBar = Math.max(0, pBar + seededGaussian(rng) * SIGMA_P_BAR);
      qLpm = Math.max(0, qLpm + seededGaussian(rng) * (SIGMA_Q_REL * qLpm));
    } else if (sensorNoiseEnabled && tSec >= 545 && pBar > 0.01) {
      pBar = Math.max(0, pBar + seededGaussian(rng) * (SIGMA_P_BAR * 0.6));
    }

    points.push({
      tSec,
      stage,
      stageLabel,
      pBar: round4(pBar),
      qLpm: round3(qLpm),
      pRefNormal,
      pRefSlowClog,
      pRefFastLeak,
    });
  }

  return points;
}
