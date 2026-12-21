import { PC_GATE_BAR } from './physics';
import type {
  AiVerdict,
  DemoPresetKey,
  MarathiAlert,
  MLPInferenceResult,
  NaiveVerdict,
  PresetDefinition,
  PresetKey,
  SimulationInputs,
  SimulationOutput,
  SystemDiagnosis,
} from './types';

export const PRESET_DEFINITIONS: Record<PresetKey, PresetDefinition> = {
  NORMAL: {
    key: 'NORMAL',
    label: 'Normal',
    shortLabel: 'Normal',
    description: '415 V nominal 3-phase supply, clean screen filter, zero emitter clogging or leak.',
    accent: 'emerald',
    inputs: {
      clogFrac: 0.0,
      voltageV: 415.0,
      hStaticM: 15.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.0,
      emitterType: 'NPC',
    },
  },
  VOLTAGE_SAG_15: {
    key: 'VOLTAGE_SAG_15',
    label: 'Voltage Sag (-15%)',
    shortLabel: 'Voltage Sag (-15%)',
    description: 'MSEDCL voltage dips to 352.75 V (-10% RPM). Flow drops ~20%, but emitter K is unchanged.',
    accent: 'cyan',
    inputs: {
      clogFrac: 0.0,
      voltageV: 352.75,
      hStaticM: 15.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.0,
      emitterType: 'NPC',
    },
  },
  BOREWELL_DRAW_6M: {
    key: 'BOREWELL_DRAW_6M',
    label: 'Borewell Drawdown (+6 m)',
    shortLabel: 'Borewell +6m',
    description: 'Summer static lift rises from 15 m to 21 m. Flow drops ~20% while K_norm stays flat.',
    accent: 'cyan',
    inputs: {
      clogFrac: 0.0,
      voltageV: 415.0,
      hStaticM: 21.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.0,
      emitterType: 'NPC',
    },
  },
  EARLY_CLOG_10: {
    key: 'EARLY_CLOG_10',
    label: 'Early Clog (10%)',
    shortLabel: 'Early Clog (10%)',
    description: 'Calcite scaling blocks 10% of emitter channels in Zone 2. Pressure rises slightly as dK drops -10%.',
    accent: 'amber',
    inputs: {
      clogFrac: 0.1,
      voltageV: 415.0,
      hStaticM: 15.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.0,
      emitterType: 'NPC',
    },
  },
  MIXED_CLOG_LEAK: {
    key: 'MIXED_CLOG_LEAK',
    label: 'Clog + Leak',
    shortLabel: 'Clog + Leak',
    description: '10% clogging + 10 LPM lateral leak cancel out Q and P completely—only transients expose the fault.',
    accent: 'red',
    inputs: {
      clogFrac: 0.1,
      voltageV: 415.0,
      hStaticM: 15.0,
      leakLpmNominal: 10.0,
      filterFouling: 0.0,
      emitterType: 'NPC',
    },
  },
  DIRTY_FILTER: {
    key: 'DIRTY_FILTER',
    label: 'Dirty Filter',
    shortLabel: 'Dirty Filter',
    description: 'Screen filter 65% fouled upstream of sensor pod. P and Q both drop while dripper K stays intact.',
    accent: 'amber',
    inputs: {
      clogFrac: 0.0,
      voltageV: 415.0,
      hStaticM: 15.0,
      leakLpmNominal: 0.0,
      filterFouling: 0.65,
      emitterType: 'NPC',
    },
  },
};

export const DEMO_PRESET_KEYS: readonly DemoPresetKey[] = [
  'NORMAL',
  'VOLTAGE_SAG_15',
  'EARLY_CLOG_10',
  'MIXED_CLOG_LEAK',
  'DIRTY_FILTER',
];

export const BOREWELL_DRAW_6M: PresetDefinition = PRESET_DEFINITIONS.BOREWELL_DRAW_6M;

export function matchPresetKey(inputs: SimulationInputs): DemoPresetKey | null {
  for (const key of DEMO_PRESET_KEYS) {
    const p = PRESET_DEFINITIONS[key].inputs;
    if (
      Math.abs(inputs.clogFrac - p.clogFrac) < 1e-4 &&
      Math.abs(inputs.voltageV - p.voltageV) < 0.05 &&
      Math.abs(inputs.hStaticM - p.hStaticM) < 0.05 &&
      Math.abs(inputs.leakLpmNominal - p.leakLpmNominal) < 0.05 &&
      Math.abs(inputs.filterFouling - p.filterFouling) < 1e-3 &&
      inputs.emitterType === p.emitterType
    ) {
      return key;
    }
  }
  return null;
}

export function diagnoseSystem(
  sim: SimulationOutput,
  mlp: MLPInferenceResult,
  pcGateEnabled: boolean,
): SystemDiagnosis {
  const { clogFrac, leakLpmNominal, emitterType } = sim.inputs;
  const hasRealEmitterFault = clogFrac >= 0.06 || leakLpmNominal >= 2.0;

  // 1. Naive raw-flow threshold sensor (only looks at dQ_pct)
  let naiveVerdict: NaiveVerdict;
  if (sim.dQ_pct < -10.0) {
    const isActuallyHealthyEmitters = !hasRealEmitterFault;
    naiveVerdict = {
      label: 'CLOG ALARM',
      status: isActuallyHealthyEmitters ? 'false_alarm' : 'warn',
      detail: isActuallyHealthyEmitters
        ? `Flow fell ${sim.dQ_pct.toFixed(1)}% — screams clog despite intact emitters.`
        : `Triggered only because flow fell ${sim.dQ_pct.toFixed(1)}%.`,
    };
  } else if (sim.dQ_pct > 10.0) {
    const isActuallyHealthyEmitters = !hasRealEmitterFault;
    naiveVerdict = {
      label: 'LEAK ALARM',
      status: isActuallyHealthyEmitters ? 'false_alarm' : 'warn',
      detail: `Flow rose +${sim.dQ_pct.toFixed(1)}% above baseline threshold.`,
    };
  } else if (hasRealEmitterFault) {
    naiveVerdict = {
      label: 'Normal',
      status: 'missed',
      detail: `Blind to fault: dQ is ${sim.dQ_pct >= 0 ? '+' : ''}${sim.dQ_pct.toFixed(1)}% (inside ±10%).`,
    };
  } else {
    naiveVerdict = {
      label: 'Normal',
      status: 'ok',
      detail: `Flow ${sim.Q_lpm.toFixed(1)} LPM is within ±10% nominal band.`,
    };
  }

  // 2. Hydraulic Signature AI verdict (respects PC Gate + upstream bottleneck)
  let aiVerdict: AiVerdict;
  let marathiAlert: MarathiAlert;

  if (emitterType === 'PC' && pcGateEnabled && sim.P_bar < PC_GATE_BAR) {
    aiVerdict = {
      label: 'Low Supply Pressure / Gate Active',
      status: 'gate',
      detail: `P = ${sim.P_bar.toFixed(2)} bar < ${PC_GATE_BAR.toFixed(2)} bar PC knee margin. Diagnosis paused.`,
      overrideKind: 'pc_gate',
    };
    marathiAlert = {
      headline: 'दाब कमी आहे (< 0.60 bar). PC मूल्यांकन तात्पुरते थांबवले.',
      english: 'Low supply pressure. PC emitter clog check paused until pressure recovers.',
      tone: 'gate',
    };
  } else if (mlp.predictedIndex === 0 && sim.dP_pct < -15.0) {
    aiVerdict = {
      label: 'Upstream Bottleneck (Filter / Voltage / Well)',
      status: 'warn',
      detail: `Pressure fell ${sim.dP_pct.toFixed(1)}% while emitter K stayed near nominal (${sim.dK_pct >= 0 ? '+' : ''}${sim.dK_pct.toFixed(1)}%).`,
      overrideKind: 'upstream_bottleneck',
    };
    marathiAlert = {
      headline: 'मुख्य दाब कमी! फिल्टर, व्होल्टेज किंवा विहिरीची पातळी तपासा.',
      english: 'Upstream pressure drop. Inspect screen filter, grid voltage, or borewell level.',
      tone: 'warn',
    };
  } else {
    const pct = (mlp.confidence * 100).toFixed(1);
    switch (mlp.predictedIndex) {
      case 0:
        aiVerdict = {
          label: 'Healthy / Power Drift',
          status: 'ok',
          detail: `No emitter fault detected (${pct}% TinyML confidence).`,
          overrideKind: 'none',
        };
        marathiAlert = {
          headline: 'सिंचन प्रणाली सामान्य आहे. कोणताही दोष आढळला नाही.',
          english: 'Irrigation zone is healthy. No emitter clog or lateral leak detected.',
          tone: 'ok',
        };
        break;
      case 1:
        aiVerdict = {
          label: 'Early Clog (6-14%)',
          status: 'warn',
          detail: `dK = ${sim.dK_pct.toFixed(1)}% conductance loss (${pct}% confidence). Flush recommended.`,
          overrideKind: 'none',
        };
        marathiAlert = {
          headline: 'विभाग २ मध्ये सुरुवातीचा चॉक-अप. ५ मिनिटे फ्लश करा.',
          english: 'Early emitter clogging detected in Zone 2. Run a 5-minute flush cycle.',
          tone: 'warn',
        };
        break;
      case 2:
        aiVerdict = {
          label: 'Severe Clog (15-35%)',
          status: 'danger',
          detail: `dK = ${sim.dK_pct.toFixed(1)}% conductance loss (${pct}% confidence). Immediate flush needed.`,
          overrideKind: 'none',
        };
        marathiAlert = {
          headline: 'गंभीर चॉक-अप आढळला! तात्काळ लॅटरल फ्लश करा.',
          english: 'Severe emitter clogging detected. Flush laterals immediately.',
          tone: 'danger',
        };
        break;
      case 3:
        aiVerdict = {
          label: 'Lateral Leak',
          status: 'danger',
          detail: `Fast decay τ = ${sim.tau_decay_s.toFixed(1)} s & elevated ripple (${pct}% confidence).`,
          overrideKind: 'none',
        };
        marathiAlert = {
          headline: 'लॅटरल गळती आढळली! विभाग २ मधील पाईप तपासा.',
          english: 'Lateral leak detected. Inspect Zone 2 drip lines for puncture or blowout.',
          tone: 'danger',
        };
        break;
      case 4:
      default:
        aiVerdict = {
          label: 'Mixed Clog + Leak',
          status: 'danger',
          detail: `Steady Q/P masked by dual fault — ripple ${(sim.pressure_ripple_bar * 1000).toFixed(1)} mbar & τ = ${sim.tau_decay_s.toFixed(1)} s expose it (${pct}%).`,
          overrideKind: 'none',
        };
        marathiAlert = {
          headline: 'चॉक-अप व गळती एकत्र आढळली! विभाग २ तपासा.',
          english: 'Simultaneous clog and leak detected. Inspect Zone 2 emitters and laterals.',
          tone: 'danger',
        };
        break;
    }
  }

  return { naiveVerdict, aiVerdict, marathiAlert };
}
