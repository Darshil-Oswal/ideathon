"""Dataset generator, cross-validation benchmark, PC gating Monte Carlo, and TinyML exporter.

Purely offline training script: zero external APIs, zero network calls, zero PII.
Outputs:
  - web_app/src/data/model_weights.json
  - web_app/src/data/benchmark_metrics.json
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from physics_engine import (
    CANONICAL_PRESETS,
    FEATURE_NAMES,
    korteweg_moens_speeds,
    simulate_cycle,
    simulate_preset,
)

SEED: int = 42
SAMPLES_PER_CLASS: int = 1000
NUM_CLASSES: int = 5

CLASS_NAMES: list[str] = [
    "Healthy / Power Drift",
    "Early Clog (6-14%)",
    "Severe Clog (15-35%)",
    "Lateral Leak",
    "Mixed Clog + Leak",
]

# Class parameter specifications: (clog_low, clog_high, leak_low, leak_high)
# Single-fault boundaries are contiguous; Class 4 samples around steady-state cancellation.
CLASS_SPECS: list[tuple[float, float, float, float] | None] = [
    (0.00, 0.03, 0.0, 2.0),    # Class 0: Healthy / Power Drift
    (0.04, 0.145, 0.0, 2.0),   # Class 1: Early Clog (6-14%)
    (0.15, 0.35, 0.0, 2.0),    # Class 2: Severe Clog (15-35%)
    (0.00, 0.03, 3.0, 25.0),   # Class 3: Lateral Leak
    None,                      # Class 4: Mixed Clog + Leak (clog 0.06-0.18, masked leak)
]

DATASET_NOTE: str = (
    "Single-fault class boundaries are contiguous to avoid artificial conductance dead zones, "
    "and Class 4 (Mixed Clog + Leak) models realistic partial-to-full steady-state masking "
    "(leak clipped to [4.0, 23.0] LPM within +/-4.5 LPM around clog_frac * 100.0 cancellation)."
)

PC_CLOG_LEVELS_PCT: list[int] = [0, 2, 4, 5, 6, 8, 10, 12]
PC_TRIALS_PER_LEVEL: int = 1000

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "web_app" / "src" / "data"


def _round_nested(obj: Any, decimals: int = 6) -> Any:
    """Recursively round floats inside nested lists/dicts for compact JSON export."""
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), decimals)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, np.ndarray):
        return _round_nested(obj.tolist(), decimals)
    if isinstance(obj, list):
        return [_round_nested(item, decimals) for item in obj]
    if isinstance(obj, dict):
        return {k: _round_nested(v, decimals) for k, v in obj.items()}
    return obj


def generate_dataset(seed: int = SEED) -> tuple[np.ndarray, np.ndarray]:
    """Generate a deterministic 5,000-cycle balanced NPC dataset (1,000 per class)."""
    rng = np.random.default_rng(seed)
    x_rows: list[list[float]] = []
    y_rows: list[int] = []

    for class_idx, spec in enumerate(CLASS_SPECS):
        count = 0
        while count < SAMPLES_PER_CLASS:
            if spec is None:
                # Class 4: realistic partial-to-full steady-state cancellation masking
                clog_frac = float(rng.uniform(0.06, 0.18))
                leak_lpm = float(np.clip(clog_frac * 100.0 + rng.uniform(-4.5, 4.5), 4.0, 23.0))
            else:
                c_lo, c_hi, l_lo, l_hi = spec
                clog_frac = float(rng.uniform(c_lo, c_hi))
                leak_lpm = float(rng.uniform(l_lo, l_hi))
            voltage_v = float(rng.uniform(350.0, 455.0))
            h_static_m = float(rng.uniform(15.0, 22.0))

            sim = simulate_cycle(
                clog_frac=clog_frac,
                voltage_v=voltage_v,
                h_static_m=h_static_m,
                leak_lpm_nominal=leak_lpm,
                filter_fouling=0.0,
                emitter_type="NPC",
                add_noise=True,
                rng=rng,
            )
            # Resample zero-flow edge cases if any occur
            if sim["Q_lpm_true"] <= 0.0:
                continue

            x_rows.append(sim["features"])
            y_rows.append(class_idx)
            count += 1

    x = np.asarray(x_rows, dtype=np.float64)
    y = np.asarray(y_rows, dtype=np.int64)

    # Deterministic shuffle for clean ordering
    perm = rng.permutation(len(y))
    return x[perm], y[perm]


def _run_cv_model(
    model: Any,
    x: np.ndarray,
    y: np.ndarray,
    skf: StratifiedKFold,
) -> dict[str, Any]:
    """Evaluate a classifier via 5-fold stratified CV and return accuracy + per-class F1."""
    oof_preds = np.zeros_like(y)
    fold_accuracies: list[float] = []
    feature_importances: list[np.ndarray] = []

    for train_idx, test_idx in skf.split(x, y):
        est = clone(model)
        est.fit(x[train_idx], y[train_idx])
        preds = est.predict(x[test_idx])
        oof_preds[test_idx] = preds
        fold_accuracies.append(float(accuracy_score(y[test_idx], preds)))
        if hasattr(est, "feature_importances_"):
            feature_importances.append(np.asarray(est.feature_importances_, dtype=np.float64))

    overall_acc = float(accuracy_score(y, oof_preds))
    per_class_f1_arr = f1_score(y, oof_preds, average=None, labels=list(range(NUM_CLASSES)))
    macro_f1 = float(f1_score(y, oof_preds, average="macro"))

    result: dict[str, Any] = {
        "cv_accuracy": round(overall_acc, 6),
        "cv_accuracy_std": round(float(np.std(fold_accuracies)), 6),
        "macro_f1": round(macro_f1, 6),
        "per_class_f1": {
            CLASS_NAMES[i]: round(float(per_class_f1_arr[i]), 6)
            for i in range(NUM_CLASSES)
        },
        "per_class_f1_by_index": [round(float(v), 6) for v in per_class_f1_arr],
    }

    if feature_importances:
        mean_imp = np.mean(feature_importances, axis=0)
        result["feature_importances_mean"] = mean_imp

    return result


def run_cv_benchmarks(x: np.ndarray, y: np.ndarray) -> tuple[dict[str, Any], dict[str, float]]:
    """Run 5-fold stratified CV comparing raw_rf, physics_rf, and tinyml_mlp."""
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)

    raw_indices = [FEATURE_NAMES.index("P_bar"), FEATURE_NAMES.index("Q_lpm")]
    x_raw = x[:, raw_indices]

    raw_rf = RandomForestClassifier(n_estimators=150, random_state=SEED)
    physics_rf = RandomForestClassifier(n_estimators=150, random_state=SEED)
    tinyml_mlp = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "mlp",
                MLPClassifier(
                    hidden_layer_sizes=(32, 16),
                    activation="relu",
                    max_iter=500,
                    random_state=SEED,
                ),
            ),
        ]
    )

    raw_rf_res = _run_cv_model(raw_rf, x_raw, y, skf)
    physics_rf_res = _run_cv_model(physics_rf, x, y, skf)
    mlp_res = _run_cv_model(tinyml_mlp, x, y, skf)

    raw_rf_res.pop("feature_importances_mean", None)
    mean_imp = physics_rf_res.pop("feature_importances_mean")
    feature_importances = {
        FEATURE_NAMES[i]: round(float(mean_imp[i]), 6)
        for i in range(len(FEATURE_NAMES))
    }

    models_summary = {
        "raw_rf": {
            "description": "RandomForestClassifier(n_estimators=150) on [P_bar, Q_lpm] only",
            "features": ["P_bar", "Q_lpm"],
            **raw_rf_res,
        },
        "physics_rf": {
            "description": "RandomForestClassifier(n_estimators=150) on all 6 hydraulic signature features",
            "features": list(FEATURE_NAMES),
            **physics_rf_res,
        },
        "tinyml_mlp": {
            "description": "StandardScaler + MLPClassifier(hidden_layer_sizes=(32, 16), relu)",
            "features": list(FEATURE_NAMES),
            **mlp_res,
        },
    }
    return models_summary, feature_importances


def run_pc_gating_benchmark(seed: int = SEED) -> dict[str, Any]:
    """Monte Carlo benchmark for NPC vs Gated PC (P >= 0.60 bar) vs Ungated PC.

    Tests n = 1,000 trials per clogging level across [0, 2, 4, 5, 6, 8, 10, 12] %
    with random V in [340, 455] V and borewell lift in [15, 22] m.
    Calibrates each method's 5% FPR threshold on clean 0% clogging cycles.
    """
    rng = np.random.default_rng(seed + 100)

    npc_dk_by_level: dict[int, np.ndarray] = {}
    pc_dk_by_level: dict[int, np.ndarray] = {}
    pc_active_by_level: dict[int, np.ndarray] = {}

    for clog_pct in PC_CLOG_LEVELS_PCT:
        clog_frac = clog_pct / 100.0
        npc_dk = np.empty(PC_TRIALS_PER_LEVEL, dtype=np.float64)
        pc_dk = np.empty(PC_TRIALS_PER_LEVEL, dtype=np.float64)
        pc_active = np.empty(PC_TRIALS_PER_LEVEL, dtype=bool)

        for i in range(PC_TRIALS_PER_LEVEL):
            voltage_v = float(rng.uniform(340.0, 455.0))
            h_static_m = float(rng.uniform(15.0, 22.0))

            sim_npc = simulate_cycle(
                clog_frac=clog_frac,
                voltage_v=voltage_v,
                h_static_m=h_static_m,
                leak_lpm_nominal=0.0,
                filter_fouling=0.0,
                emitter_type="NPC",
                add_noise=True,
                rng=rng,
            )
            sim_pc = simulate_cycle(
                clog_frac=clog_frac,
                voltage_v=voltage_v,
                h_static_m=h_static_m,
                leak_lpm_nominal=0.0,
                filter_fouling=0.0,
                emitter_type="PC",
                add_noise=True,
                rng=rng,
            )
            npc_dk[i] = sim_npc["dK_pct"]
            pc_dk[i] = sim_pc["dK_pct"]
            pc_active[i] = sim_pc["gate_status"] == "ACTIVE"

        npc_dk_by_level[clog_pct] = npc_dk
        pc_dk_by_level[clog_pct] = pc_dk
        pc_active_by_level[clog_pct] = pc_active

    # Calibrate 5% false-positive rate (lower-tail threshold on dK_pct) at 0% clog
    npc_thresh = float(np.percentile(npc_dk_by_level[0], 5.0))
    pc_ungated_thresh = float(np.percentile(pc_dk_by_level[0], 5.0))
    pc_gated_clean = pc_dk_by_level[0][pc_active_by_level[0]]
    pc_gated_thresh = float(np.percentile(pc_gated_clean, 5.0))

    npc_recall: list[float] = []
    pc_gated_recall: list[float] = []
    pc_ungated_recall: list[float] = []
    pc_active_fraction: list[float] = []

    for clog_pct in PC_CLOG_LEVELS_PCT:
        npc_r = float(np.mean(npc_dk_by_level[clog_pct] < npc_thresh))
        pc_ungated_r = float(np.mean(pc_dk_by_level[clog_pct] < pc_ungated_thresh))
        active_mask = pc_active_by_level[clog_pct]
        active_frac = float(np.mean(active_mask))
        pc_gated_r = (
            float(np.mean(pc_dk_by_level[clog_pct][active_mask] < pc_gated_thresh))
            if np.any(active_mask)
            else 0.0
        )

        npc_recall.append(round(npc_r, 4))
        pc_ungated_recall.append(round(pc_ungated_r, 4))
        pc_gated_recall.append(round(pc_gated_r, 4))
        pc_active_fraction.append(round(active_frac, 4))

    idx_6 = PC_CLOG_LEVELS_PCT.index(6)
    return {
        "trials_per_level": PC_TRIALS_PER_LEVEL,
        "voltage_range_v": [340.0, 455.0],
        "lift_range_m": [15.0, 22.0],
        "target_fpr": 0.05,
        "clog_levels_pct": list(PC_CLOG_LEVELS_PCT),
        "thresholds_dK_pct": {
            "npc": round(npc_thresh, 4),
            "gated_pc": round(pc_gated_thresh, 4),
            "ungated_pc": round(pc_ungated_thresh, 4),
        },
        "recall": {
            "npc": npc_recall,
            "gated_pc": pc_gated_recall,
            "ungated_pc": pc_ungated_recall,
        },
        "gated_pc_active_fraction": pc_active_fraction,
        "recall_at_6pct": {
            "npc": npc_recall[idx_6],
            "gated_pc": pc_gated_recall[idx_6],
            "ungated_pc": pc_ungated_recall[idx_6],
        },
    }


def train_and_export() -> tuple[dict[str, Any], dict[str, Any]]:
    """Train final TinyML MLP, run benchmarks, and export JSON artifacts."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    x, y = generate_dataset(seed=SEED)
    models_summary, feature_importances = run_cv_benchmarks(x, y)
    pc_gating = run_pc_gating_benchmark(seed=SEED)
    wave_speeds = korteweg_moens_speeds(length_m=60.0)

    # Fit final TinyML MLP on all 5,000 cycles
    final_pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "mlp",
                MLPClassifier(
                    hidden_layer_sizes=(32, 16),
                    activation="relu",
                    max_iter=500,
                    random_state=SEED,
                ),
            ),
        ]
    )
    final_pipeline.fit(x, y)

    scaler: StandardScaler = final_pipeline.named_steps["scaler"]
    mlp: MLPClassifier = final_pipeline.named_steps["mlp"]

    # Confirm exact parameter count: (6*32 + 32) + (32*16 + 16) + (16*5 + 5) = 837
    param_count = int(
        sum(w.size + b.size for w, b in zip(mlp.coefs_, mlp.intercepts_))
    )
    float32_bytes = param_count * 4
    expected_params = (6 * 32 + 32) + (32 * 16 + 16) + (16 * 5 + 5)
    if param_count != expected_params:
        raise RuntimeError(f"Expected {expected_params} MLP params, got {param_count}.")

    # Build parity vectors for all 6 canonical presets (noiseless)
    parity_vectors: dict[str, dict[str, Any]] = {}
    for preset_name in CANONICAL_PRESETS:
        sim = simulate_preset(preset_name, add_noise=False)
        feat_arr = np.asarray([sim["features"]], dtype=np.float64)
        probs = final_pipeline.predict_proba(feat_arr)[0]
        pred_idx = int(np.argmax(probs))
        parity_vectors[preset_name] = {
            "preset": preset_name,
            "inputs": sim["inputs"],
            "Q_lpm": round(float(sim["Q_lpm_true"]), 6),
            "P_bar": round(float(sim["P_bar_true"]), 6),
            "dK_pct": round(float(sim["dK_pct_true"]), 6),
            "dQ_pct": round(float(sim["dQ_pct"]), 6),
            "dP_pct": round(float(sim["dP_pct"]), 6),
            "gate_status": sim["gate_status"],
            "features": _round_nested(sim["features"], 6),
            "probabilities": _round_nested(probs, 6),
            "predicted_class": pred_idx,
            "predicted_label": CLASS_NAMES[pred_idx],
        }

    model_weights: dict[str, Any] = {
        "architecture": "StandardScaler + MLP(6 -> 32 -> 16 -> 5, ReLU, Softmax)",
        "weight_layout": "y = x @ W + b",
        "feature_names": list(FEATURE_NAMES),
        "class_names": list(CLASS_NAMES),
        "scaler": {
            "mean": _round_nested(scaler.mean_, 6),
            "scale": _round_nested(scaler.scale_, 6),
        },
        "layers": [
            {
                "W": _round_nested(w, 6),
                "b": _round_nested(b, 6),
            }
            for w, b in zip(mlp.coefs_, mlp.intercepts_)
        ],
        "param_count": param_count,
        "float32_bytes": float32_bytes,
        "float32_kb": round(float32_bytes / 1000.0, 2),
        "n_train_samples": int(len(y)),
        "mlp_n_iter": int(mlp.n_iter_),
        "parity_vectors": parity_vectors,
    }

    benchmark_metrics: dict[str, Any] = {
        "dataset_note": DATASET_NOTE,
        "dataset": {
            "seed": SEED,
            "total_samples": int(len(y)),
            "samples_per_class": SAMPLES_PER_CLASS,
            "voltage_range_v": [350.0, 455.0],
            "lift_range_m": [15.0, 22.0],
            "class_names": list(CLASS_NAMES),
            "feature_names": list(FEATURE_NAMES),
        },
        "cv_folds": 5,
        "models": models_summary,
        "physics_rf_feature_importances": feature_importances,
        "tinyml_footprint": {
            "param_count": param_count,
            "float32_bytes": float32_bytes,
            "float32_kb": round(float32_bytes / 1000.0, 2),
        },
        "korteweg_moens_speeds": wave_speeds,
        "pc_gating_benchmark": pc_gating,
    }

    weights_path = DATA_DIR / "model_weights.json"
    metrics_path = DATA_DIR / "benchmark_metrics.json"

    weights_path.write_text(json.dumps(model_weights, indent=2), encoding="utf-8")
    metrics_path.write_text(json.dumps(benchmark_metrics, indent=2), encoding="utf-8")

    return model_weights, benchmark_metrics


def main() -> None:
    model_weights, benchmark_metrics = train_and_export()

    print(
        f"Exported TinyML MLP: {model_weights['param_count']} params "
        f"({model_weights['float32_bytes']} bytes = {model_weights['float32_kb']:.2f} KB), "
        f"converged in {model_weights['mlp_n_iter']} epochs."
    )
    print("\n5-Fold Stratified CV Results:")
    print(f"{'Model':<14} {'Accuracy':>10} {'Macro F1':>10} {'Mixed F1':>10}")
    for key, m in benchmark_metrics["models"].items():
        mixed_f1 = m["per_class_f1"]["Mixed Clog + Leak"]
        print(f"{key:<14} {m['cv_accuracy']:>10.4f} {m['macro_f1']:>10.4f} {mixed_f1:>10.4f}")

    print("\nPhysics RF Feature Importances:")
    for feat, imp in sorted(
        benchmark_metrics["physics_rf_feature_importances"].items(),
        key=lambda kv: kv[1],
        reverse=True,
    ):
        print(f"  {feat:<22}: {imp:.4f}")

    pc6 = benchmark_metrics["pc_gating_benchmark"]["recall_at_6pct"]
    thr = benchmark_metrics["pc_gating_benchmark"]["thresholds_dK_pct"]
    print("\nPC Gating Recall at 6% Clog (5% FPR calibrated at 0% clog):")
    print(f"  NPC        : recall={pc6['npc']:.4f} (threshold dK={thr['npc']:.2f}%)")
    print(f"  Gated PC   : recall={pc6['gated_pc']:.4f} (threshold dK={thr['gated_pc']:.2f}%)")
    print(f"  Ungated PC : recall={pc6['ungated_pc']:.4f} (threshold dK={thr['ungated_pc']:.2f}%)")


if __name__ == "__main__":
    main()
