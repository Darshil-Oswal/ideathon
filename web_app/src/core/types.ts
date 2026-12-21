export type EmitterType = 'NPC' | 'PC';

export type GateStatus = 'ACTIVE' | 'LOW_PRESSURE_GATE';

export type TabId = 'digital_twin' | 'signal_lab' | 'farmer_roi' | 'hardware_twin';

export type PresetKey =
  | 'NORMAL'
  | 'VOLTAGE_SAG_15'
  | 'BOREWELL_DRAW_6M'
  | 'EARLY_CLOG_10'
  | 'MIXED_CLOG_LEAK'
  | 'DIRTY_FILTER';

export type DemoPresetKey = Exclude<PresetKey, 'BOREWELL_DRAW_6M'>;

export interface SimulationInputs {
  clogFrac: number;
  voltageV: number;
  hStaticM: number;
  leakLpmNominal: number;
  filterFouling: number;
  emitterType: EmitterType;
}

export interface SimulationOutput {
  inputs: SimulationInputs;
  nSpeed: number;
  rFilter: number;
  // Noiseless physical state
  H_sub_m_true: number;
  P_bar_true: number;
  Q_emit_lpm_true: number;
  Q_leak_lpm_true: number;
  Q_lpm_true: number;
  K_norm_true: number;
  dK_pct_true: number;
  startup_surge_ratio_true: number;
  tau_decay_s_true: number;
  pressure_ripple_bar_true: number;
  // Measured (noisy when addNoise = true, identical to true otherwise)
  H_sub_m: number;
  P_bar: number;
  Q_lpm: number;
  K_norm: number;
  dQ_pct: number;
  dP_pct: number;
  dK_pct: number;
  startup_surge_ratio: number;
  tau_decay_s: number;
  pressure_ripple_bar: number;
  gate_status: GateStatus;
  feature_names: string[];
  features: [number, number, number, number, number, number];
}

export interface PipeWaveSpec {
  wave_speed_m_s: number;
  round_trip_ms_60m: number;
  E_gpa: number;
  d_inner_mm: number;
  wall_mm: number;
}

export type KortewegMoensResult = Record<'DN50_steel' | 'PVC_63mm' | 'LDPE_16mm', PipeWaveSpec>;

export interface ModelLayerWeights {
  W: number[][];
  b: number[];
}

export interface ParityVector {
  preset: string;
  inputs: {
    clog_frac: number;
    voltage_v: number;
    h_static_m: number;
    leak_lpm_nominal: number;
    filter_fouling: number;
    emitter_type: EmitterType;
  };
  Q_lpm: number;
  P_bar: number;
  dK_pct: number;
  dQ_pct: number;
  dP_pct: number;
  gate_status: GateStatus;
  features: number[];
  probabilities: number[];
  predicted_class: number;
  predicted_label: string;
}

export interface ModelWeightsFile {
  architecture: string;
  weight_layout: string;
  feature_names: string[];
  class_names: string[];
  scaler: {
    mean: number[];
    scale: number[];
  };
  layers: ModelLayerWeights[];
  param_count: number;
  float32_bytes: number;
  float32_kb: number;
  n_train_samples: number;
  mlp_n_iter: number;
  parity_vectors: Record<string, ParityVector>;
}

export interface MLPActivations {
  input: number[];
  hidden1: number[];
  hidden2: number[];
  output: number[];
}

export interface MLPInferenceResult {
  probabilities: number[];
  predictedIndex: number;
  predictedLabel: string;
  confidence: number;
  activations: MLPActivations;
}

export interface PresetDefinition {
  key: PresetKey;
  label: string;
  shortLabel: string;
  description: string;
  accent: 'cyan' | 'emerald' | 'amber' | 'red';
  inputs: SimulationInputs;
}

export type NaiveStatus = 'ok' | 'warn' | 'false_alarm' | 'missed';
export type AiStatus = 'ok' | 'warn' | 'danger' | 'gate';

export interface NaiveVerdict {
  label: string;
  status: NaiveStatus;
  detail: string;
}

export interface AiVerdict {
  label: string;
  status: AiStatus;
  detail: string;
  overrideKind: 'none' | 'pc_gate' | 'upstream_bottleneck';
}

export interface MarathiAlert {
  headline: string;
  english: string;
  tone: AiStatus;
}

export interface SystemDiagnosis {
  naiveVerdict: NaiveVerdict;
  aiVerdict: AiVerdict;
  marathiAlert: MarathiAlert;
}
