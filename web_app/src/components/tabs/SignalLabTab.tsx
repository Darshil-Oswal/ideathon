import { useMemo } from 'react';
import { simulateCycle } from '../../core/physics';
import { buildCycleTransientSeries, buildStepComparisonSeries } from '../../core/waveforms';
import type {
  EmitterType,
  MLPInferenceResult,
  SimulationInputs,
  SimulationOutput,
  SystemDiagnosis,
} from '../../core/types';
import { ComparisonChartsRow } from '../signal/ComparisonChartsRow';
import { CycleOscilloscope } from '../signal/CycleOscilloscope';
import { MlpVisualizerCard } from '../signal/MlpVisualizerCard';
import { PcGatingCard } from '../signal/PcGatingCard';

interface SignalLabTabProps {
  inputs: SimulationInputs;
  sim: SimulationOutput;
  mlp: MLPInferenceResult;
  diagnosis: SystemDiagnosis;
  pcGateEnabled: boolean;
  sensorNoise: boolean;
  onChangeEmitterType: (mode: EmitterType) => void;
  onTogglePcGate: (enabled: boolean) => void;
  onTestPcSag: () => void;
}

export function SignalLabTab({
  inputs,
  sim,
  mlp,
  diagnosis,
  pcGateEnabled,
  sensorNoise,
  onChangeEmitterType,
  onTogglePcGate,
  onTestPcSag,
}: SignalLabTabProps) {
  // Clean nominal baseline matching the active emitter mode (NPC or PC)
  const baseSim = useMemo(
    () =>
      simulateCycle(
        {
          clogFrac: 0.0,
          voltageV: 415.0,
          hStaticM: 15.0,
          leakLpmNominal: 0.0,
          filterFouling: 0.0,
          emitterType: inputs.emitterType,
        },
        false,
      ),
    [inputs.emitterType],
  );

  const stepData = useMemo(
    () => buildStepComparisonSeries(sim, baseSim, sensorNoise),
    [sim, baseSim, sensorNoise],
  );

  const cycleData = useMemo(
    () => buildCycleTransientSeries(sim, baseSim, sensorNoise),
    [sim, baseSim, sensorNoise],
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Row 1: Side-by-Side Comparison Charts (Naive Raw Flow vs Physics AI dK) */}
      <ComparisonChartsRow sim={sim} mlp={mlp} diagnosis={diagnosis} stepData={stepData} />

      {/* Row 2: Full-Width 4-Stage Cycle Transient Oscilloscope */}
      <CycleOscilloscope sim={sim} cycleData={cycleData} />

      {/* Row 3: Two Side-by-Side AI Proof Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MlpVisualizerCard sim={sim} mlp={mlp} diagnosis={diagnosis} />
        <PcGatingCard
          inputs={inputs}
          sim={sim}
          pcGateEnabled={pcGateEnabled}
          onChangeEmitterType={onChangeEmitterType}
          onTogglePcGate={onTogglePcGate}
          onTestPcSag={onTestPcSag}
        />
      </div>
    </div>
  );
}
