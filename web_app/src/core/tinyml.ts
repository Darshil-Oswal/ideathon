/**
 * Pure TypeScript TinyML MLP forward-pass inference engine.
 *
 * Architecture: StandardScaler -> Dense(6->32) + ReLU -> Dense(32->16) + ReLU
 *               -> Dense(16->5) + numerically stable Softmax.
 * Footprint: 837 float32 parameters (3,348 bytes / 3.35 KB).
 * Loads weights locally from `src/data/model_weights.json` (zero network calls).
 */

import rawModelWeights from '../data/model_weights.json';
import type { MLPInferenceResult, ModelWeightsFile } from './types';

export const MODEL_WEIGHTS: ModelWeightsFile = rawModelWeights as ModelWeightsFile;
export const CLASS_NAMES: readonly string[] = MODEL_WEIGHTS.class_names;

function denseLayer(input: number[], W: number[][], b: number[], applyRelu: boolean): number[] {
  const outSize = b.length;
  const inSize = input.length;
  const out = new Array<number>(outSize);

  for (let j = 0; j < outSize; j += 1) {
    let sum = b[j] ?? 0.0;
    for (let i = 0; i < inSize; i += 1) {
      sum += (input[i] ?? 0.0) * (W[i]?.[j] ?? 0.0);
    }
    if (!Number.isFinite(sum)) {
      sum = 0.0;
    }
    out[j] = applyRelu ? (sum > 0.0 ? sum : 0.0) : sum;
  }

  return out;
}

function stableSoftmax(logits: number[]): number[] {
  if (logits.length === 0) {
    return [];
  }
  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i += 1) {
    const val = Number.isFinite(logits[i]) ? logits[i] : 0.0;
    if (val > maxLogit) {
      maxLogit = val;
    }
  }

  const exps = new Array<number>(logits.length);
  let sumExp = 0.0;
  for (let i = 0; i < logits.length; i += 1) {
    const val = Number.isFinite(logits[i]) ? logits[i] : 0.0;
    const e = Math.exp(val - maxLogit);
    exps[i] = e;
    sumExp += e;
  }

  if (sumExp <= 0.0 || !Number.isFinite(sumExp)) {
    const uniform = 1.0 / logits.length;
    return logits.map(() => uniform);
  }

  return exps.map((e) => e / sumExp);
}

export function runTinyML(
  features: readonly number[],
  weights: ModelWeightsFile = MODEL_WEIGHTS,
): MLPInferenceResult {
  const { mean, scale } = weights.scaler;
  const scaledInput = new Array<number>(mean.length);

  for (let i = 0; i < mean.length; i += 1) {
    const raw = features[i] ?? 0.0;
    const denom = scale[i] && Math.abs(scale[i]) > 1e-12 ? scale[i] : 1.0;
    const val = (raw - mean[i]) / denom;
    scaledInput[i] = Number.isFinite(val) ? val : 0.0;
  }

  const layer0 = weights.layers[0];
  const layer1 = weights.layers[1];
  const layer2 = weights.layers[2];

  const hidden1 = denseLayer(scaledInput, layer0.W, layer0.b, true);
  const hidden2 = denseLayer(hidden1, layer1.W, layer1.b, true);
  const logits = denseLayer(hidden2, layer2.W, layer2.b, false);
  const probabilities = stableSoftmax(logits);

  let predictedIndex = 0;
  let maxProb = -1.0;
  for (let i = 0; i < probabilities.length; i += 1) {
    if (probabilities[i] > maxProb) {
      maxProb = probabilities[i];
      predictedIndex = i;
    }
  }

  return {
    probabilities,
    predictedIndex,
    predictedLabel: weights.class_names[predictedIndex] ?? 'Unknown',
    confidence: Math.max(0.0, maxProb),
    activations: {
      input: scaledInput,
      hidden1,
      hidden2,
      output: probabilities,
    },
  };
}
