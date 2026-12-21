import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { DigitalTwinTab } from './components/tabs/DigitalTwinTab';
import { FarmerRoiTab } from './components/tabs/FarmerRoiTab';
import { HardwareTwinTab } from './components/tabs/HardwareTwinTab';
import { SignalLabTab } from './components/tabs/SignalLabTab';
import { simulateCycle } from './core/physics';
import { diagnoseSystem, matchPresetKey, PRESET_DEFINITIONS } from './core/presets';
import { runTinyML } from './core/tinyml';
import type { DemoPresetKey, SimulationInputs, TabId } from './core/types';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('digital_twin');
  const [inputs, setInputs] = useState<SimulationInputs>(() => ({
    ...PRESET_DEFINITIONS.EARLY_CLOG_10.inputs,
  }));
  const [pcGateEnabled, setPcGateEnabled] = useState(true);
  const [sensorNoise, setSensorNoise] = useState(false);
  const [noiseTick, setNoiseTick] = useState(0);
  const [isFlushing, setIsFlushing] = useState(false);
  const flushRafRef = useRef<number | null>(null);

  // Sample realistic sensor jitter every 600 ms when Sensor Noise is ON
  useEffect(() => {
    if (!sensorNoise) {
      return;
    }
    const timer = window.setInterval(() => {
      setNoiseTick((tick) => tick + 1);
    }, 600);
    return () => window.clearInterval(timer);
  }, [sensorNoise]);

  // Cancel any running flush animation on unmount
  useEffect(() => {
    return () => {
      if (flushRafRef.current !== null) {
        window.cancelAnimationFrame(flushRafRef.current);
      }
    };
  }, []);

  const cancelFlush = useCallback(() => {
    if (flushRafRef.current !== null) {
      window.cancelAnimationFrame(flushRafRef.current);
      flushRafRef.current = null;
    }
    setIsFlushing(false);
  }, []);

  const handleSelectPreset = useCallback(
    (key: DemoPresetKey) => {
      cancelFlush();
      setInputs({ ...PRESET_DEFINITIONS[key].inputs });
    },
    [cancelFlush],
  );

  const handleUpdateInput = useCallback(
    <K extends keyof SimulationInputs>(key: K, value: SimulationInputs[K]) => {
      cancelFlush();
      setInputs((prev) => ({ ...prev, [key]: value }));
    },
    [cancelFlush],
  );

  const handleTestPcSag = useCallback(() => {
    cancelFlush();
    setPcGateEnabled(true);
    setInputs({
      clogFrac: 0.1,
      voltageV: 352.75,
      hStaticM: 19.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.0,
      emitterType: 'PC',
    });
  }, [cancelFlush]);

  const handleSimulateFlush = useCallback(() => {
    cancelFlush();
    const startClog = inputs.clogFrac;
    if (startClog <= 0.005) {
      return;
    }
    setIsFlushing(true);
    const startTime = performance.now();
    const durationMs = 1350;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      // Smooth ease-out cubic flush curve
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextClog = startClog * (1 - eased);
      setInputs((prev) => ({
        ...prev,
        clogFrac: progress >= 1 ? 0 : nextClog,
      }));
      if (progress < 1) {
        flushRafRef.current = window.requestAnimationFrame(step);
      } else {
        flushRafRef.current = null;
        setIsFlushing(false);
      }
    };

    flushRafRef.current = window.requestAnimationFrame(step);
  }, [cancelFlush, inputs.clogFrac]);

  const activePreset = useMemo(() => matchPresetKey(inputs), [inputs]);

  // Single-source-of-truth simulation & TinyML inference
  // noiseTick is intentionally included to trigger fresh sensor samples every 600 ms when enabled.
  const sim = useMemo(() => {
    void noiseTick;
    return simulateCycle(inputs, sensorNoise);
  }, [inputs, sensorNoise, noiseTick]);

  const mlp = useMemo(() => runTinyML(sim.features), [sim.features]);

  const diagnosis = useMemo(
    () => diagnoseSystem(sim, mlp, pcGateEnabled),
    [sim, mlp, pcGateEnabled],
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1117] text-slate-100">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
      />

      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col px-4 py-3 lg:px-5">
        {activeTab === 'digital_twin' ? (
          <DigitalTwinTab
            inputs={inputs}
            sim={sim}
            mlp={mlp}
            diagnosis={diagnosis}
            activePreset={activePreset}
            pcGateEnabled={pcGateEnabled}
            sensorNoise={sensorNoise}
            isFlushing={isFlushing}
            onUpdateInput={handleUpdateInput}
            onTogglePcGate={setPcGateEnabled}
            onToggleNoise={setSensorNoise}
            onSimulateFlush={handleSimulateFlush}
            onNavigateFarmerRoi={() => setActiveTab('farmer_roi')}
          />
        ) : activeTab === 'signal_lab' ? (
          <SignalLabTab
            inputs={inputs}
            sim={sim}
            mlp={mlp}
            diagnosis={diagnosis}
            pcGateEnabled={pcGateEnabled}
            sensorNoise={sensorNoise}
            onChangeEmitterType={(mode) => handleUpdateInput('emitterType', mode)}
            onTogglePcGate={setPcGateEnabled}
            onTestPcSag={handleTestPcSag}
          />
        ) : activeTab === 'farmer_roi' ? (
          <FarmerRoiTab
            inputs={inputs}
            sim={sim}
            diagnosis={diagnosis}
            onSimulateFlush={handleSimulateFlush}
          />
        ) : (
          <HardwareTwinTab />
        )}
      </main>

      <footer className="border-t border-[#1F2D3D] bg-[#0B1117]/90 px-4 py-2.5 text-center text-[11px] text-slate-400">
        AISSMS IOIT IIEDC &mdash; Pune, MH &middot; 1-Acre Coupled Hydraulic Model (1,500 Emitters)
        &middot; Phase-1 Simulated Benchmark &mdash; Not Live Field Telemetry
      </footer>
    </div>
  );
}
