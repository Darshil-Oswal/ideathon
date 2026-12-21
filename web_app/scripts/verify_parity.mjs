/**
 * Automated Python <-> TypeScript parity verifier.
 *
 * Uses Vite's SSR module loader to execute the exact TypeScript source modules
 * (`src/core/physics.ts` and `src/core/tinyml.ts`) against all 6 parity_vectors
 * exported by Python into `src/data/model_weights.json`.
 *
 * Run with: npm run verify:parity
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_APP_ROOT = path.resolve(__dirname, '..');
const WEIGHTS_PATH = path.join(WEB_APP_ROOT, 'src', 'data', 'model_weights.json');

const TOLERANCE = 1e-4;

async function main() {
  if (!fs.existsSync(WEIGHTS_PATH)) {
    throw new Error(`Missing model_weights.json at ${WEIGHTS_PATH}`);
  }

  const weights = JSON.parse(fs.readFileSync(WEIGHTS_PATH, 'utf-8'));
  const parityEntries = Object.entries(weights.parity_vectors);
  if (parityEntries.length !== 6) {
    throw new Error(`Expected 6 parity vectors, found ${parityEntries.length}`);
  }

  const vite = await createServer({
    root: WEB_APP_ROOT,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const physics = await vite.ssrLoadModule('/src/core/physics.ts');
    const tinyml = await vite.ssrLoadModule('/src/core/tinyml.ts');

    let globalMaxErr = 0;
    const failures = [];

    console.log('=== Python <-> TypeScript Parity Check (6 Canonical Presets) ===');
    for (const [presetName, expected] of parityEntries) {
      const inp = expected.inputs;
      const sim = physics.simulateCycle(
        {
          clogFrac: inp.clog_frac,
          voltageV: inp.voltage_v,
          hStaticM: inp.h_static_m,
          leakLpmNominal: inp.leak_lpm_nominal,
          filterFouling: inp.filter_fouling,
          emitterType: inp.emitter_type,
        },
        false,
      );

      const mlp = tinyml.runTinyML(sim.features, weights);
      const probSum = mlp.probabilities.reduce((acc, v) => acc + v, 0);

      let presetMaxErr = 0;
      const track = (label, actual, target) => {
        const err = Math.abs(actual - target);
        if (err > presetMaxErr) presetMaxErr = err;
        if (err > globalMaxErr) globalMaxErr = err;
        if (!Number.isFinite(err) || err >= TOLERANCE) {
          failures.push(
            `${presetName}.${label}: ts=${actual} py=${target} err=${err.toExponential(3)}`,
          );
        }
      };

      track('Q_lpm', sim.Q_lpm, expected.Q_lpm);
      track('P_bar', sim.P_bar, expected.P_bar);
      track('dK_pct', sim.dK_pct, expected.dK_pct);

      for (let i = 0; i < expected.features.length; i += 1) {
        track(`feature[${i}]`, sim.features[i], expected.features[i]);
      }
      for (let i = 0; i < expected.probabilities.length; i += 1) {
        track(`prob[${i}]`, mlp.probabilities[i], expected.probabilities[i]);
      }

      const sumErr = Math.abs(probSum - 1.0);
      if (sumErr >= 1e-5) {
        failures.push(`${presetName}.prob_sum: ${probSum} (err=${sumErr.toExponential(3)})`);
      }

      if (mlp.predictedIndex !== expected.predicted_class) {
        failures.push(
          `${presetName}.predicted_class: ts=${mlp.predictedIndex} py=${expected.predicted_class}`,
        );
      }

      console.log(
        `  [OK] ${presetName.padEnd(18)} | Q=${sim.Q_lpm.toFixed(3).padStart(7)} LPM | ` +
          `P=${sim.P_bar.toFixed(4)} bar | dK=${sim.dK_pct.toFixed(2).padStart(6)}% | ` +
          `class=${mlp.predictedIndex} (${(mlp.confidence * 100).toFixed(2)}%) | ` +
          `sum(p)=${probSum.toFixed(6)} | maxErr=${presetMaxErr.toExponential(2)}`,
      );
    }

    // Verify finite outputs for extreme boundary cases
    const edge = physics.simulateCycle(
      { clogFrac: 0.45, voltageV: 300, hStaticM: 35, leakLpmNominal: 30, filterFouling: 1, emitterType: 'PC' },
      false,
    );
    if (!Number.isFinite(edge.Q_lpm) || !Number.isFinite(edge.P_bar) || edge.Q_lpm !== 0 || edge.P_bar !== 0) {
      failures.push(`Extreme zero-head check failed: Q=${edge.Q_lpm}, P=${edge.P_bar}`);
    }

    console.log(`\nGlobal max absolute error across all 6 presets: ${globalMaxErr.toExponential(3)}`);
    console.log(`Threshold: < ${TOLERANCE.toExponential(1)}`);

    if (failures.length > 0) {
      console.error('\nPARITY FAILURES:');
      for (const f of failures) {
        console.error(`  - ${f}`);
      }
      process.exitCode = 1;
    } else {
      console.log('RESULT: PASS (Python <-> TypeScript exact parity verified)');
    }
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error('Parity script error:', err);
  process.exit(1);
});
