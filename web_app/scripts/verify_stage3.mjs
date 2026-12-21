/**
 * Automated Stage 3 verification suite for waveform builders & physical invariants.
 *
 * Uses Vite's SSR loader to test the exact TypeScript source modules
 * (`src/core/physics.ts`, `src/core/presets.ts`, `src/core/waveforms.ts`).
 *
 * Run with: npm run verify:stage3
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_APP_ROOT = path.resolve(__dirname, '..');

function assertFinitePointFields(points, label, keys) {
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    for (const key of keys) {
      const val = pt[key];
      if (val === null) continue;
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new Error(`Non-finite ${label}[${i}].${key} = ${val}`);
      }
    }
  }
}

async function main() {
  const vite = await createServer({
    root: WEB_APP_ROOT,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const physics = await vite.ssrLoadModule('/src/core/physics.ts');
    const presets = await vite.ssrLoadModule('/src/core/presets.ts');
    const waveforms = await vite.ssrLoadModule('/src/core/waveforms.ts');

    const baseNpc = physics.simulateCycle(
      { clogFrac: 0, voltageV: 415, hStaticM: 15, leakLpmNominal: 0, filterFouling: 0, emitterType: 'NPC' },
      false,
    );
    const basePc = physics.simulateCycle(
      { clogFrac: 0, voltageV: 415, hStaticM: 15, leakLpmNominal: 0, filterFouling: 0, emitterType: 'PC' },
      false,
    );

    const cases = [
      ...Object.keys(presets.PRESET_DEFINITIONS).map((k) => ({
        name: k,
        inputs: presets.PRESET_DEFINITIONS[k].inputs,
        base: baseNpc,
      })),
      {
        name: 'ZERO_FLOW_EXTREME',
        inputs: {
          clogFrac: 0.45,
          voltageV: 300,
          hStaticM: 35,
          leakLpmNominal: 30,
          filterFouling: 1,
          emitterType: 'NPC',
        },
        base: baseNpc,
      },
      {
        name: 'PC_LOW_PRESSURE_SAG',
        inputs: {
          clogFrac: 0.1,
          voltageV: 352.75,
          hStaticM: 19,
          leakLpmNominal: 0,
          filterFouling: 0,
          emitterType: 'PC',
        },
        base: basePc,
      },
      {
        name: 'LATERAL_LEAK_15',
        inputs: {
          clogFrac: 0,
          voltageV: 415,
          hStaticM: 15,
          leakLpmNominal: 15,
          filterFouling: 0,
          emitterType: 'NPC',
        },
        base: baseNpc,
      },
    ];

    console.log('=== Stage 3 Waveform & Physics Invariant Check ===');

    const simMap = {};
    for (const c of cases) {
      const sim = physics.simulateCycle(c.inputs, false);
      simMap[c.name] = sim;

      for (const noiseFlag of [false, true]) {
        const step = waveforms.buildStepComparisonSeries(sim, c.base, noiseFlag);
        const cycle = waveforms.buildCycleTransientSeries(sim, c.base, noiseFlag);

        if (step.length !== 91) {
          throw new Error(`${c.name} (noise=${noiseFlag}): expected 91 step points, got ${step.length}`);
        }
        if (cycle.length !== 145) {
          throw new Error(`${c.name} (noise=${noiseFlag}): expected 145 cycle points, got ${cycle.length}`);
        }

        assertFinitePointFields(step, `${c.name}.step(n=${noiseFlag})`, ['tMin', 'qLpm', 'dKPct']);
        assertFinitePointFields(cycle, `${c.name}.cycle(n=${noiseFlag})`, [
          'tSec',
          'pBar',
          'qLpm',
          'pRefNormal',
          'pRefSlowClog',
          'pRefFastLeak',
        ]);

        // Ensure reference decay curves are strictly null outside Stage 3 [540, 660]
        for (const pt of cycle) {
          const inDecay = pt.tSec >= 540 && pt.tSec <= 660;
          if (!inDecay && (pt.pRefNormal !== null || pt.pRefSlowClog !== null || pt.pRefFastLeak !== null)) {
            throw new Error(`${c.name}: unexpected non-null ref curve at t=${pt.tSec}s`);
          }
          if (inDecay && (pt.pRefNormal === null || pt.pRefSlowClog === null || pt.pRefFastLeak === null)) {
            throw new Error(`${c.name}: missing ref curve at t=${pt.tSec}s`);
          }
        }
      }

      // Deterministic check: calling with noise=true twice yields identical points
      const noisyA = waveforms.buildStepComparisonSeries(sim, c.base, true);
      const noisyB = waveforms.buildStepComparisonSeries(sim, c.base, true);
      if (noisyA[60].qLpm !== noisyB[60].qLpm || noisyA[60].dKPct !== noisyB[60].dKPct) {
        throw new Error(`${c.name}: seeded noise is not deterministic`);
      }

      console.log(
        `  [OK] ${c.name.padEnd(20)} | step=91 | cycle=145 | Q=${sim.Q_lpm.toFixed(2).padStart(6)} | ` +
          `P=${sim.P_bar.toFixed(3)} | tau=${sim.tau_decay_s.toFixed(2).padStart(5)}s | ` +
          `ripple=${sim.pressure_ripple_bar.toFixed(4)}`,
      );
    }

    // Specific invariant 1: VOLTAGE_SAG_15 keeps |dKPct| < 0.05 at t = 15 min while Q drops ~ -19.85%
    const sagStep = waveforms.buildStepComparisonSeries(simMap.VOLTAGE_SAG_15, baseNpc, false);
    const sagEnd = sagStep[sagStep.length - 1];
    const sagDqPct = ((sagEnd.qLpm - baseNpc.Q_lpm) / baseNpc.Q_lpm) * 100;
    if (Math.abs(sagEnd.dKPct) >= 0.05) {
      throw new Error(`VOLTAGE_SAG_15 t=15m dKPct=${sagEnd.dKPct} (expected |dK| < 0.05)`);
    }
    if (Math.abs(sagDqPct - -19.85) > 0.25) {
      throw new Error(`VOLTAGE_SAG_15 t=15m dQ=${sagDqPct.toFixed(2)}% (expected ~ -19.85%)`);
    }
    console.log(
      `\n  [OK] Invariant VOLTAGE_SAG_15 t=15m: dQ=${sagDqPct.toFixed(2)}%, dK=${sagEnd.dKPct.toFixed(4)}%`,
    );

    // Specific invariant 2: EARLY_CLOG_10 has slower tau than NORMAL; LATERAL_LEAK_15 has faster tau
    const tauNormal = simMap.NORMAL.tau_decay_s;
    const tauClog = simMap.EARLY_CLOG_10.tau_decay_s;
    const tauLeak = simMap.LATERAL_LEAK_15.tau_decay_s;
    if (!(tauClog > tauNormal)) {
      throw new Error(`Expected EARLY_CLOG_10 tau (${tauClog}) > NORMAL tau (${tauNormal})`);
    }
    if (!(tauLeak < tauNormal)) {
      throw new Error(`Expected LATERAL_LEAK_15 tau (${tauLeak}) < NORMAL tau (${tauNormal})`);
    }
    console.log(
      `  [OK] Invariant tau ordering: Leak ${tauLeak.toFixed(2)}s < Normal ${tauNormal.toFixed(2)}s < Early Clog ${tauClog.toFixed(2)}s`,
    );

    // Specific invariant 3: ZERO_FLOW_EXTREME stays cleanly at 0 flow & pressure
    const zeroCycle = waveforms.buildCycleTransientSeries(simMap.ZERO_FLOW_EXTREME, baseNpc, true);
    if (zeroCycle.some((pt) => pt.qLpm !== 0 || pt.pBar !== 0)) {
      throw new Error('ZERO_FLOW_EXTREME produced non-zero Q or P even with noise enabled');
    }
    console.log('  [OK] Invariant ZERO_FLOW_EXTREME: flat 0 flow & pressure (zero NaN/Inf)');

    // Specific invariant 4: PC_LOW_PRESSURE_SAG dips below 0.60 bar gate
    if (!(simMap.PC_LOW_PRESSURE_SAG.P_bar < 0.6)) {
      throw new Error(`PC_LOW_PRESSURE_SAG P=${simMap.PC_LOW_PRESSURE_SAG.P_bar} did not fall below 0.60 bar`);
    }
    console.log(
      `  [OK] Invariant PC_LOW_PRESSURE_SAG: P=${simMap.PC_LOW_PRESSURE_SAG.P_bar.toFixed(3)} bar < 0.60 bar gate`,
    );

    // Specific invariant 5: Stage 1 flow surge peak occurs near 25..30 s
    const normalCycle = waveforms.buildCycleTransientSeries(simMap.NORMAL, baseNpc, false);
    const stage1 = normalCycle.filter((pt) => pt.tSec < 90);
    const peakPt = stage1.reduce((best, cur) => (cur.qLpm > best.qLpm ? cur : best), stage1[0]);
    if (peakPt.tSec < 20 || peakPt.tSec > 35 || peakPt.qLpm < 140) {
      throw new Error(`Unexpected NORMAL startup surge peak: t=${peakPt.tSec}s, Q=${peakPt.qLpm}`);
    }
    console.log(
      `  [OK] Invariant startup surge peak (NORMAL): t=${peakPt.tSec}s, Q=${peakPt.qLpm.toFixed(1)} LPM (ratio=${(peakPt.qLpm / baseNpc.Q_lpm).toFixed(2)}x)`,
    );

    console.log('\nRESULT: PASS (all Stage 3 waveform & invariant checks verified)');
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error('Stage 3 verification error:', err);
  process.exit(1);
});
