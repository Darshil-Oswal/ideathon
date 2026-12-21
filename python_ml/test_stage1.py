"""Mandatory Stage 1 self-verification suite (10 assertions).

Run with: pytest -v python_ml/test_stage1.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pytest

from physics_engine import (
    CANONICAL_PRESETS,
    FEATURE_NAMES,
    korteweg_moens_speeds,
    simulate_cycle,
    simulate_preset,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "web_app" / "src" / "data"
WEIGHTS_PATH = DATA_DIR / "model_weights.json"
METRICS_PATH = DATA_DIR / "benchmark_metrics.json"


def _numpy_forward_pass(features: list[float], weights: dict) -> np.ndarray:
    """Independent pure-NumPy forward pass using ONLY model_weights.json."""
    x = np.asarray(features, dtype=np.float64)
    mean = np.asarray(weights["scaler"]["mean"], dtype=np.float64)
    scale = np.asarray(weights["scaler"]["scale"], dtype=np.float64)
    h = (x - mean) / scale

    layers = weights["layers"]
    for idx, layer in enumerate(layers):
        w = np.asarray(layer["W"], dtype=np.float64)
        b = np.asarray(layer["b"], dtype=np.float64)
        h = h @ w + b
        if idx < len(layers) - 1:
            h = np.maximum(0.0, h)  # ReLU

    # Numerically stable softmax
    shifted = h - np.max(h)
    exp_h = np.exp(shifted)
    return exp_h / np.sum(exp_h)


def test_01_no_nan_or_inf_extreme_sweeps() -> None:
    """1. No NaN or Infinity across extreme slider sweeps (NPC & PC)."""
    clog_vals = [0.0, 0.15, 0.45]
    volt_vals = [300.0, 352.75, 415.0, 480.0]
    lift_vals = [10.0, 15.0, 22.0, 35.0]
    leak_vals = [0.0, 10.0, 30.0]
    filter_vals = [0.0, 0.5, 1.0]

    for etype in ("NPC", "PC"):
        for clog in clog_vals:
            for volt in volt_vals:
                for lift in lift_vals:
                    for leak in leak_vals:
                        for filt in filter_vals:
                            res = simulate_cycle(
                                clog_frac=clog,
                                voltage_v=volt,
                                h_static_m=lift,
                                leak_lpm_nominal=leak,
                                filter_fouling=filt,
                                emitter_type=etype,
                                add_noise=False,
                            )
                            for key in (
                                "Q_lpm",
                                "P_bar",
                                "dQ_pct",
                                "dP_pct",
                                "dK_pct",
                                "startup_surge_ratio",
                                "tau_decay_s",
                                "pressure_ripple_bar",
                            ):
                                assert math.isfinite(res[key]), (
                                    f"Non-finite {key}={res[key]} for {etype}, "
                                    f"clog={clog}, V={volt}, lift={lift}, leak={leak}, filt={filt}"
                                )
                            assert all(math.isfinite(v) for v in res["features"])
                            assert res["Q_lpm"] >= 0.0
                            assert res["P_bar"] >= 0.0


def test_02_normal_preset() -> None:
    """2. NORMAL: Q_lpm within +/-0.2 of 100.0, abs(dK_pct) < 0.05."""
    res = simulate_preset("NORMAL", add_noise=False)
    assert abs(res["Q_lpm"] - 100.0) <= 0.2
    assert abs(res["dK_pct"]) < 0.05
    assert res["gate_status"] == "ACTIVE"

    # Sanity-check Korteweg-Moens helper returns realistic wave speeds
    km = korteweg_moens_speeds(60.0)
    assert abs(km["DN50_steel"]["wave_speed_m_s"] - 1359.8) < 5.0
    assert abs(km["PVC_63mm"]["wave_speed_m_s"] - 383.5) < 5.0
    assert abs(km["LDPE_16mm"]["wave_speed_m_s"] - 147.8) < 5.0


def test_03_voltage_sag_15_preset() -> None:
    """3. VOLTAGE_SAG_15 (352.75 V): dQ_pct ~ -19.85, dP_pct ~ -35.76, |dK_pct| < 0.05."""
    res = simulate_preset("VOLTAGE_SAG_15", add_noise=False)
    assert abs(res["dQ_pct"] - (-19.85)) <= 0.5
    assert abs(res["dP_pct"] - (-35.76)) <= 0.5
    assert abs(res["dK_pct"]) < 0.05


def test_04_borewell_draw_6m_preset() -> None:
    """4. BOREWELL_DRAW_6M (21.0 m): dQ_pct ~ -19.56, dP_pct ~ -35.29, |dK_pct| < 0.05."""
    res = simulate_preset("BOREWELL_DRAW_6M", add_noise=False)
    assert abs(res["dQ_pct"] - (-19.56)) <= 0.5
    assert abs(res["dP_pct"] - (-35.29)) <= 0.5
    assert abs(res["dK_pct"]) < 0.05


def test_05_early_clog_10_preset() -> None:
    """5. EARLY_CLOG_10 (10% clog @ 415 V): dK_pct ~ -10.00, dQ_pct ~ -6.84."""
    res = simulate_preset("EARLY_CLOG_10", add_noise=False)
    assert abs(res["dK_pct"] - (-10.00)) <= 0.1
    assert abs(res["dQ_pct"] - (-6.84)) <= 0.5


def test_06_mixed_clog_leak_preset() -> None:
    """6. MIXED_CLOG_LEAK: |dQ_pct| < 2.0 & |dP_pct| < 2.0, while tau and ripple shift noticeably."""
    normal = simulate_preset("NORMAL", add_noise=False)
    mixed = simulate_preset("MIXED_CLOG_LEAK", add_noise=False)

    assert abs(mixed["dQ_pct"]) < 2.0
    assert abs(mixed["dP_pct"]) < 2.0
    assert abs(mixed["tau_decay_s"] - normal["tau_decay_s"]) >= 5.0
    assert abs(mixed["pressure_ripple_bar"] - normal["pressure_ripple_bar"]) >= 0.015


def test_07_dirty_filter_preset() -> None:
    """7. DIRTY_FILTER: BOTH P_bar and Q_lpm drop below NORMAL, |dK_pct| < 0.1."""
    normal = simulate_preset("NORMAL", add_noise=False)
    dirty = simulate_preset("DIRTY_FILTER", add_noise=False)

    assert dirty["P_bar"] < normal["P_bar"] - 0.1
    assert dirty["Q_lpm"] < normal["Q_lpm"] - 5.0
    assert abs(dirty["dK_pct"]) < 0.1


def test_08_model_weights_json_integrity() -> None:
    """8. model_weights.json exists, 837 params, 3348 bytes, parity probabilities sum to 1."""
    assert WEIGHTS_PATH.exists(), f"Missing {WEIGHTS_PATH}"
    weights = json.loads(WEIGHTS_PATH.read_text(encoding="utf-8"))

    assert weights["feature_names"] == FEATURE_NAMES
    assert weights["param_count"] == 837
    assert weights["float32_bytes"] == 3348
    assert len(weights["layers"]) == 3
    assert set(weights["parity_vectors"].keys()) == set(CANONICAL_PRESETS.keys())

    # Verify parameter count matches exported layer shapes
    actual_params = sum(
        np.asarray(layer["W"]).size + np.asarray(layer["b"]).size
        for layer in weights["layers"]
    )
    assert actual_params == 837

    for name, pv in weights["parity_vectors"].items():
        probs = np.asarray(pv["probabilities"], dtype=np.float64)
        assert probs.shape == (5,), f"Unexpected probability shape for {name}"
        assert np.all(probs >= 0.0)
        assert abs(float(np.sum(probs)) - 1.0) <= 1e-5, f"Probs sum != 1 for {name}: {probs.sum()}"


def test_09_numpy_forward_pass_matches_sklearn() -> None:
    """9. Pure-NumPy forward pass using rounded JSON weights matches sklearn within 1e-3."""
    weights = json.loads(WEIGHTS_PATH.read_text(encoding="utf-8"))

    for name, pv in weights["parity_vectors"].items():
        sim = simulate_preset(name, add_noise=False)
        expected_probs = np.asarray(pv["probabilities"], dtype=np.float64)
        numpy_probs = _numpy_forward_pass(sim["features"], weights)
        max_err = float(np.max(np.abs(numpy_probs - expected_probs)))
        assert max_err <= 1e-3, (
            f"Parity mismatch for {name}: max_err={max_err:.6e}, "
            f"numpy={numpy_probs}, sklearn={expected_probs}"
        )


def test_10_benchmark_accuracy_f1_and_pc_gating() -> None:
    """10. MLP CV acc >= 0.96, Mixed F1 >= 0.94, beats raw_rf by >= +0.50 (and acc by >= +0.20); Gated PC recall >= 0.90 and beats Ungated by >= +0.50."""
    assert METRICS_PATH.exists(), f"Missing {METRICS_PATH}"
    metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))

    raw_rf = metrics["models"]["raw_rf"]
    mlp = metrics["models"]["tinyml_mlp"]

    mlp_acc = float(mlp["cv_accuracy"])
    mlp_mixed_f1 = float(mlp["per_class_f1"]["Mixed Clog + Leak"])
    raw_mixed_f1 = float(raw_rf["per_class_f1"]["Mixed Clog + Leak"])

    assert mlp_acc >= 0.96, f"TinyML MLP CV accuracy too low: {mlp_acc:.4f}"
    assert (mlp_acc - float(raw_rf["cv_accuracy"])) >= 0.20, (
        f"MLP CV accuracy ({mlp_acc:.4f}) did not beat raw_rf ({float(raw_rf['cv_accuracy']):.4f}) by >= 0.20"
    )
    assert mlp_mixed_f1 >= 0.94, f"TinyML MLP Mixed Clog+Leak F1 too low: {mlp_mixed_f1:.4f}"
    # Bayes limit under balanced 1:1 priors: raw_rf hits ~0.44 F1 on Mixed Clog + Leak
    # by misclassifying ~33% of Healthy cycles as Mixed (dropping Healthy F1 to ~0.59).
    assert (mlp_mixed_f1 - raw_mixed_f1) >= 0.50, (
        f"MLP Mixed F1 ({mlp_mixed_f1:.4f}) did not beat raw_rf ({raw_mixed_f1:.4f}) by >= 0.50"
    )

    recall_6 = metrics["pc_gating_benchmark"]["recall_at_6pct"]
    gated_6 = float(recall_6["gated_pc"])
    ungated_6 = float(recall_6["ungated_pc"])

    assert gated_6 >= 0.90, f"Gated PC recall at 6% clog too low: {gated_6:.4f}"
    assert (gated_6 - ungated_6) >= 0.50, (
        f"Gated PC recall ({gated_6:.4f}) did not beat Ungated PC ({ungated_6:.4f}) by >= 0.50"
    )
