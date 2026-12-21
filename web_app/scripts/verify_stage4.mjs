/**
 * Automated Stage 4 verification suite for Maharashtra crop ROI economics,
 * monetization models, 4-tier itemized BOM COGS, and 12-bit vs 16-bit ADC waveforms.
 *
 * Run with: npm run verify:stage4
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_APP_ROOT = path.resolve(__dirname, '..');

function assertNear(actual, expected, tol, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: got ${actual}, expected ${expected} (±${tol})`);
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
    const econ = await vite.ssrLoadModule('/src/core/economics.ts');

    console.log('=== Stage 4 Economics, BOM & ADC Verification ===');

    // 1. Check all 4 crops x 2 zone sizes (1.0 & 2.5 ac) x 3 tiers
    const expectedBaseAnnual = {
      export_grapes: { 1.0: 58071, 2.5: 145178 },
      pomegranate: { 1.0: 54186, 2.5: 135464 },
      domestic_grapes: { 1.0: 30771, 2.5: 76928 },
      sugarcane: { 1.0: 15621, 2.5: 39053 },
    };

    const tiers = ['conservative', 'base', 'optimistic'];
    for (const cropKey of econ.CROP_ORDER) {
      const crop = econ.CROP_BASELINES[cropKey];
      for (const acres of [1.0, 2.5]) {
        for (const tier of tiers) {
          const roi = econ.computeCropRoi(cropKey, acres, tier);
          for (const field of [
            'yieldLossAvoided',
            'fertigationSaved',
            'lateralLifeSaved',
            'annualBenefit',
            'paybackMonths',
            'fiveYearBcr',
          ]) {
            if (!Number.isFinite(roi[field]) || roi[field] <= 0) {
              throw new Error(`Invalid ${cropKey} ${acres}ac ${tier}.${field} = ${roi[field]}`);
            }
          }

          // Strict PMKSY 7-yr lock-in formula check (NOT hardcoded ₹32,178!)
          const expectedLat = acres * (crop.lateralCostPerAcre / 7);
          assertNear(
            roi.lateralLifeSaved,
            expectedLat,
            1e-6,
            `${cropKey} ${acres}ac lateralLifeSaved`,
          );

          if (tier === 'base') {
            assertNear(
              roi.annualBenefit,
              expectedBaseAnnual[cropKey][acres],
              2.0,
              `${cropKey} ${acres}ac base annualBenefit`,
            );
            console.log(
              `  [OK] ${cropKey.padEnd(16)} ${acres.toFixed(1)} ac base | ` +
                `benefit=${econ.formatINR(roi.annualBenefit).padStart(10)} | ` +
                `lat=${econ.formatINR(roi.lateralLifeSaved).padStart(7)} | ` +
                `payback=${roi.paybackMonths.toFixed(1)} mo | BCR=${roi.fiveYearBcr.toFixed(1)}x`,
            );
          }
        }
      }
    }

    // Specific Export Grapes 2.5 ac base payback (0.6 mo) and 5-yr BCR (66.0x)
    const exp25 = econ.computeCropRoi('export_grapes', 2.5, 'base');
    if (exp25.paybackMonths.toFixed(1) !== '0.6') {
      throw new Error(`Export Grapes 2.5 ac payback rounded to ${exp25.paybackMonths.toFixed(1)}, expected 0.6`);
    }
    if (exp25.fiveYearBcr.toFixed(1) !== '66.0') {
      throw new Error(`Export Grapes 2.5 ac 5-yr BCR rounded to ${exp25.fiveYearBcr.toFixed(1)}, expected 66.0`);
    }
    console.log('  [OK] Export Grapes 2.5 ac base: payback=0.6 mo, 5-yr BCR=66.0x');

    // 2. Check all 4 BOM COGS tiers sum strictly to 3723, 5325, 3730, 2795 (grouped + 11-row itemized)
    const expectedTotals = {
      sem2: 3723,
      pilot100: 5325,
      commercial1000: 3730,
      mass10000: 2795,
    };

    if (econ.ITEMIZED_BOM.length !== 11) {
      throw new Error(`Expected 11 itemized BOM rows, got ${econ.ITEMIZED_BOM.length}`);
    }

    for (const tierRow of econ.COGS_VOLUME_TIERS) {
      const target = expectedTotals[tierRow.id];
      const groupedSum =
        tierRow.sensing +
        tierRow.computeComms +
        tierRow.powerEnclosure +
        tierRow.plumbingTestbed +
        tierRow.assemblyQc;
      if (groupedSum !== target || tierRow.total !== target) {
        throw new Error(`Grouped BOM mismatch for ${tierRow.id}: sum=${groupedSum}, total=${tierRow.total}, expected=${target}`);
      }

      const itemizedSum = econ.ITEMIZED_BOM.reduce((acc, row) => acc + row[tierRow.id], 0);
      if (itemizedSum !== target) {
        throw new Error(`Itemized 11-row BOM mismatch for ${tierRow.id}: sum=${itemizedSum}, expected=${target}`);
      }

      // Per-category cross-check between itemized rows and grouped bars
      const catSums = {
        sensing: 0,
        computeComms: 0,
        powerEnclosure: 0,
        plumbingTestbed: 0,
        assemblyQc: 0,
      };
      for (const row of econ.ITEMIZED_BOM) {
        catSums[row.category] += row[tierRow.id];
      }
      for (const cat of Object.keys(catSums)) {
        if (catSums[cat] !== tierRow[cat]) {
          throw new Error(
            `Category mismatch ${tierRow.id}.${cat}: itemized=${catSums[cat]}, grouped=${tierRow[cat]}`,
          );
        }
      }

      console.log(
        `  [OK] BOM ${tierRow.id.padEnd(15)} | grouped=${groupedSum} | itemized(11)=${itemizedSum} | target=${target}`,
      );
    }

    // 3. Check recurring OpEx sum = ₹700/yr
    const opexSum = econ.OPEX_BREAKDOWN.reduce((acc, s) => acc + s.amount, 0);
    if (opexSum !== 700) {
      throw new Error(`OpEx breakdown sums to ${opexSum}, expected 700`);
    }
    console.log(`  [OK] Recurring OpEx sum = ${econ.formatINR(opexSum)}/yr`);

    // 4. Check 12-bit vs 16-bit ADC waveform series (121 finite pts, RMSE ratio >= 5x)
    const adc = econ.buildAdcComparisonSeries();
    if (adc.length !== 121) {
      throw new Error(`Expected 121 ADC points, got ${adc.length}`);
    }
    let sqErr12 = 0;
    let sqErr16 = 0;
    for (let i = 0; i < adc.length; i += 1) {
      const pt = adc[i];
      for (const k of ['tSec', 'trueP', 'esp32Internal12Bit', 'ads1115External16Bit']) {
        if (!Number.isFinite(pt[k])) {
          throw new Error(`Non-finite adc[${i}].${k} = ${pt[k]}`);
        }
      }
      sqErr12 += Math.pow(pt.esp32Internal12Bit - pt.trueP, 2);
      sqErr16 += Math.pow(pt.ads1115External16Bit - pt.trueP, 2);
    }
    const rmse12 = Math.sqrt(sqErr12 / adc.length);
    const rmse16 = Math.sqrt(sqErr16 / adc.length);
    const ratio = rmse12 / Math.max(rmse16, 1e-9);
    if (ratio < 5.0) {
      throw new Error(`ADS1115 RMSE improvement too small: ${ratio.toFixed(2)}x (expected >= 5x)`);
    }
    console.log(
      `  [OK] ADC waveforms (121 pts): RMSE 12-bit=${rmse12.toFixed(4)} bar, 16-bit=${rmse16.toFixed(4)} bar (${ratio.toFixed(1)}x cleaner)`,
    );

    // 5. Verify hardwareHotspots.ts <-> ITEMIZED_BOM exact price parity
    const hotspotsMod = await vite.ssrLoadModule('/src/components/hardware/hardwareHotspots.ts');
    const bomById = new Map(econ.ITEMIZED_BOM.map((row) => [row.id, row]));
    let benchHotspotSum = 0;
    let commHotspotSum = 0;
    const seenBench = new Set();
    const seenComm = new Set();

    if (hotspotsMod.HARDWARE_HOTSPOTS.length !== 6) {
      throw new Error(`Expected 6 hardware hotspots, got ${hotspotsMod.HARDWARE_HOTSPOTS.length}`);
    }

    for (const h of hotspotsMod.HARDWARE_HOTSPOTS) {
      const benchCalc = h.benchtopBomIds.reduce((acc, id) => {
        const row = bomById.get(id);
        if (!row) throw new Error(`Hotspot #${h.id}: unknown benchtop BOM id "${id}"`);
        if (seenBench.has(id)) throw new Error(`Hotspot #${h.id}: duplicate benchtop BOM id "${id}"`);
        seenBench.add(id);
        return acc + row.sem2;
      }, 0);
      const commCalc = h.commercialBomIds.reduce((acc, id) => {
        const row = bomById.get(id);
        if (!row) throw new Error(`Hotspot #${h.id}: unknown commercial BOM id "${id}"`);
        if (seenComm.has(id)) throw new Error(`Hotspot #${h.id}: duplicate commercial BOM id "${id}"`);
        seenComm.add(id);
        return acc + row.commercial1000;
      }, 0);

      if (h.benchtopCostTotal !== benchCalc) {
        throw new Error(`Hotspot #${h.id} benchtop cost mismatch: ${h.benchtopCostTotal} vs ${benchCalc}`);
      }
      if (h.commercialCostTotal !== commCalc) {
        throw new Error(`Hotspot #${h.id} commercial cost mismatch: ${h.commercialCostTotal} vs ${commCalc}`);
      }
      benchHotspotSum += benchCalc;
      commHotspotSum += commCalc;
      console.log(
        `  [OK] Hotspot #${h.id} | bench=${econ.formatINR(benchCalc).padStart(7)} | comm@1k=${econ.formatINR(commCalc).padStart(6)}`,
      );
    }

    const assemblyRow = bomById.get('assembly_qc');
    if (benchHotspotSum !== expectedTotals.sem2) {
      throw new Error(`Benchtop hotspot sum=${benchHotspotSum}, expected ${expectedTotals.sem2}`);
    }
    if (commHotspotSum + assemblyRow.commercial1000 !== expectedTotals.commercial1000) {
      throw new Error(
        `Commercial hotspot sum+assembly=${commHotspotSum + assemblyRow.commercial1000}, expected ${expectedTotals.commercial1000}`,
      );
    }
    console.log(
      `  [OK] Hotspot BOM parity: bench=${econ.formatINR(benchHotspotSum)} | comm@1k=${econ.formatINR(commHotspotSum)} + assembly ${econ.formatINR(assemblyRow.commercial1000)} = ${econ.formatINR(expectedTotals.commercial1000)}`,
    );

    console.log('\nRESULT: PASS (all Stage 4 economics, BOM, hotspot & ADC checks verified)');
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error('Stage 4 verification error:', err);
  process.exit(1);
});
