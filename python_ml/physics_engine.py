"""First-principles coupled hydraulic physics engine for a 1-acre drip-irrigation zone.

Models a 5 HP 3-phase centrifugal pump, 63 mm PVC sub-mainline, and 25 LDPE laterals
x 60 emitters @ 4 LPH (1,500 emitters, nominal Q0 = 100.0 LPM, nominal V0 = 415.0 V,
baseline static borewell lift H_static0 = 15.0 m, 1 bar = 10.0 m head).

Purely offline, deterministic physics with zero external API calls.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from scipy.optimize import brentq

# ---------------------------------------------------------------------------
# Calibrated coupled-network constants
# ---------------------------------------------------------------------------
Q0_LPM: float = 100.0
V0_VOLTS: float = 415.0
H_STATIC0_M: float = 15.0
M_PER_BAR: float = 10.0

H_SHUT0_M: float = 32.0
R_SYS_M_PER_LPM2: float = 0.000597
R_FILTER_MAX_M_PER_LPM2: float = 0.0012
H0_M: float = 11.03  # 32.0 - 15.0 - 0.000597 * 100.0**2
P0_BAR: float = H0_M / M_PER_BAR  # 1.103 bar

X_NPC: float = 0.50
X_PC: float = 0.04
X_LEAK: float = 0.50
PC_KNEE_BAR: float = 0.55
PC_KNEE_M: float = PC_KNEE_BAR * M_PER_BAR  # 5.5 m
PC_GATE_BAR: float = 0.60

K0_NPC: float = Q0_LPM / (H0_M ** X_NPC)
K0_PC: float = Q0_LPM / (H0_M ** X_PC)

# Input clamping bounds (physical safe ranges)
CLOG_RANGE: tuple[float, float] = (0.0, 0.45)
VOLTAGE_RANGE: tuple[float, float] = (300.0, 480.0)
LIFT_RANGE: tuple[float, float] = (10.0, 35.0)
LEAK_RANGE: tuple[float, float] = (0.0, 30.0)
FILTER_RANGE: tuple[float, float] = (0.0, 1.0)

# Realistic low-cost sensor noise standard deviations
SIGMA_P_BAR: float = 0.008
SIGMA_Q_REL: float = 0.012  # 1.2% relative flow noise
SIGMA_SURGE: float = 0.04
SIGMA_TAU_S: float = 0.8
SIGMA_RIPPLE_BAR: float = 0.0018

# Transient signature baselines
SURGE_BASELINE: float = 1.60
TAU_BASELINE_S: float = 18.0
RIPPLE_BASELINE_BAR: float = 0.012

# Fixed MLP feature order
FEATURE_NAMES: list[str] = [
    "dK_pct",
    "pressure_ripple_bar",
    "tau_decay_s",
    "startup_surge_ratio",
    "P_bar",
    "Q_lpm",
]

# 6 deterministic canonical presets (all NPC; DIRTY_FILTER sets filter_fouling=0.65)
CANONICAL_PRESETS: dict[str, dict[str, Any]] = {
    "NORMAL": {
        "clog_frac": 0.0,
        "voltage_v": 415.0,
        "h_static_m": 15.0,
        "leak_lpm_nominal": 0.0,
        "filter_fouling": 0.0,
        "emitter_type": "NPC",
    },
    "VOLTAGE_SAG_15": {
        "clog_frac": 0.0,
        "voltage_v": 352.75,
        "h_static_m": 15.0,
        "leak_lpm_nominal": 0.0,
        "filter_fouling": 0.0,
        "emitter_type": "NPC",
    },
    "BOREWELL_DRAW_6M": {
        "clog_frac": 0.0,
        "voltage_v": 415.0,
        "h_static_m": 21.0,
        "leak_lpm_nominal": 0.0,
        "filter_fouling": 0.0,
        "emitter_type": "NPC",
    },
    "EARLY_CLOG_10": {
        "clog_frac": 0.10,
        "voltage_v": 415.0,
        "h_static_m": 15.0,
        "leak_lpm_nominal": 0.0,
        "filter_fouling": 0.0,
        "emitter_type": "NPC",
    },
    "MIXED_CLOG_LEAK": {
        "clog_frac": 0.10,
        "voltage_v": 415.0,
        "h_static_m": 15.0,
        "leak_lpm_nominal": 10.0,
        "filter_fouling": 0.0,
        "emitter_type": "NPC",
    },
    "DIRTY_FILTER": {
        "clog_frac": 0.0,
        "voltage_v": 415.0,
        "h_static_m": 15.0,
        "leak_lpm_nominal": 0.0,
        "filter_fouling": 0.65,
        "emitter_type": "NPC",
    },
}


def _clamp(value: float, lo: float, hi: float) -> float:
    """Clamp value to [lo, hi], replacing NaN/Inf safely."""
    v = float(value)
    if not math.isfinite(v):
        return lo
    return max(lo, min(hi, v))


def pump_speed_ratio(voltage_v: float) -> float:
    """Return pump speed ratio n from MSEDCL 3-phase line voltage V.

    V = 352.75 V (-15% sag) gives n = 0.90 (-10% RPM).
    """
    v_clamped = _clamp(voltage_v, VOLTAGE_RANGE[0], VOLTAGE_RANGE[1])
    return 1.0 + (2.0 / 3.0) * ((v_clamped - V0_VOLTS) / V0_VOLTS)


def emitter_flow_lpm(
    h_m: float,
    clog_frac: float,
    emitter_type: str = "NPC",
) -> float:
    """Compute aggregate emitter discharge Q_emit(H) in LPM."""
    h = max(0.0, float(h_m))
    if h == 0.0:
        return 0.0
    health = 1.0 - _clamp(clog_frac, CLOG_RANGE[0], CLOG_RANGE[1])
    etype = emitter_type.upper()
    if etype == "PC":
        q_knee = health * K0_PC * (PC_KNEE_M ** X_PC)
        if h >= PC_KNEE_M:
            return health * K0_PC * (h ** X_PC)
        return q_knee * ((h / PC_KNEE_M) ** X_NPC)
    if etype == "NPC":
        return health * K0_NPC * (h ** X_NPC)
    raise ValueError(f"Unsupported emitter_type: {emitter_type!r}. Expected 'NPC' or 'PC'.")


def leak_flow_lpm(h_m: float, leak_lpm_nominal: float) -> float:
    """Compute parallel orifice leak discharge Q_leak(H) in LPM."""
    h = max(0.0, float(h_m))
    if h == 0.0:
        return 0.0
    leak_nom = _clamp(leak_lpm_nominal, LEAK_RANGE[0], LEAK_RANGE[1])
    if leak_nom <= 0.0:
        return 0.0
    k_leak = leak_nom / (H0_M ** X_LEAK)
    return k_leak * (h ** X_LEAK)


def korteweg_moens_speeds(length_m: float = 60.0) -> dict[str, dict[str, float]]:
    """Compute Korteweg-Moens pressure wave speed and round-trip time for typical pipes.

    Uses water bulk modulus K = 2.15 GPa, density rho = 1000 kg/m^3, thin-wall factor c1 = 1.0.
    Default length_m = 60.0 m gives round-trip time t_rt = 2 * L / a * 1000 (ms).
    """
    k_water_pa = 2.15e9
    rho_kg_m3 = 1000.0
    c0_m_s = math.sqrt(k_water_pa / rho_kg_m3)

    pipes = {
        "DN50_steel": {"E_pa": 200.0e9, "d_inner_mm": 53.0, "wall_mm": 3.5},
        "PVC_63mm": {"E_pa": 3.0e9, "d_inner_mm": 57.0, "wall_mm": 3.0},
        "LDPE_16mm": {"E_pa": 0.25e9, "d_inner_mm": 13.6, "wall_mm": 1.2},
    }

    results: dict[str, dict[str, float]] = {}
    for name, spec in pipes.items():
        compliance_ratio = (k_water_pa / spec["E_pa"]) * (spec["d_inner_mm"] / spec["wall_mm"])
        wave_speed_m_s = c0_m_s / math.sqrt(1.0 + compliance_ratio)
        round_trip_ms = (2.0 * float(length_m) / wave_speed_m_s) * 1000.0
        results[name] = {
            "wave_speed_m_s": round(wave_speed_m_s, 2),
            "round_trip_ms_60m": round(round_trip_ms, 2),
            "E_gpa": spec["E_pa"] / 1.0e9,
            "d_inner_mm": spec["d_inner_mm"],
            "wall_mm": spec["wall_mm"],
        }
    return results


def _compute_transients(
    clog_frac: float,
    leak_lpm_nominal: float,
    filter_fouling: float,
    h_sub_m: float,
    q_total_lpm: float,
) -> tuple[float, float, float]:
    """Compute noiseless cycle-level transient hydraulic signatures.

    Returns (startup_surge_ratio, tau_decay_s, pressure_ripple_bar).
    """
    if q_total_lpm <= 0.0 or h_sub_m <= 0.0:
        return 0.0, 0.0, 0.0

    leak_frac = leak_lpm_nominal / Q0_LPM

    # 1. Startup fill surge ratio (Q_peak_30s / Q_steady):
    #    Rises as clogging depresses steady flow relative to empty-pipe fill surge,
    #    decreases on large lateral leaks.
    surge_denom = max(1.0 - clog_frac + 0.80 * leak_frac, 0.35)
    startup_surge_ratio = SURGE_BASELINE * (1.0 - 0.15 * clog_frac) / surge_denom

    # 2. Post-shutoff viscoelastic pressure decay time constant (s):
    #    Lengthens sharply with clogging (~24-42 s for 15-35% clog) as residual pressure
    #    is trapped in restricted micro-labyrinths; drops sharply with leaks (~4-11 s).
    drainage_factor = ((1.0 - clog_frac) ** 2.0) + 12.0 * leak_frac
    tau_decay_s = TAU_BASELINE_S / max(drainage_factor, 0.10)

    # 3. Steady-state RMS pressure ripple (bar):
    #    Combines baseline pump ripple, partial-blockage vortex turbulence, jetting leak
    #    fluctuations, and standing-wave interaction when clog + leak coexist.
    head_mod = 0.60 + 0.40 * math.sqrt(max(h_sub_m, 0.0) / H0_M)
    ripple_base = (
        RIPPLE_BASELINE_BAR
        + 0.045 * clog_frac
        + 0.055 * leak_frac
        + 1.80 * clog_frac * leak_frac
        + 0.006 * filter_fouling
    )
    pressure_ripple_bar = ripple_base * head_mod

    return startup_surge_ratio, tau_decay_s, pressure_ripple_bar


def simulate_cycle(
    clog_frac: float = 0.0,
    voltage_v: float = V0_VOLTS,
    h_static_m: float = H_STATIC0_M,
    leak_lpm_nominal: float = 0.0,
    filter_fouling: float = 0.0,
    emitter_type: str = "NPC",
    add_noise: bool = False,
    rng: np.random.Generator | None = None,
) -> dict[str, Any]:
    """Simulate one irrigation cycle by solving the coupled pump-filter-zone network.

    Solves: n^2 * H_shut0 - H_static - (R_sys + R_filter) * Q(H)^2 - H = 0
    using scipy.optimize.brentq.
    """
    etype = emitter_type.upper()
    if etype not in ("NPC", "PC"):
        raise ValueError(f"Unsupported emitter_type: {emitter_type!r}. Expected 'NPC' or 'PC'.")

    clog = _clamp(clog_frac, CLOG_RANGE[0], CLOG_RANGE[1])
    voltage = _clamp(voltage_v, VOLTAGE_RANGE[0], VOLTAGE_RANGE[1])
    h_static = _clamp(h_static_m, LIFT_RANGE[0], LIFT_RANGE[1])
    leak_nom = _clamp(leak_lpm_nominal, LEAK_RANGE[0], LEAK_RANGE[1])
    fouling = _clamp(filter_fouling, FILTER_RANGE[0], FILTER_RANGE[1])

    n_speed = pump_speed_ratio(voltage)
    r_filter = fouling * R_FILTER_MAX_M_PER_LPM2
    r_total = R_SYS_M_PER_LPM2 + r_filter
    h_net_shut = (n_speed ** 2) * H_SHUT0_M - h_static

    if h_net_shut <= 0.0:
        h_true = 0.0
        q_emit_true = 0.0
        q_leak_true = 0.0
        q_true = 0.0
    else:
        def residual(h_m: float) -> float:
            q_m = emitter_flow_lpm(h_m, clog, etype) + leak_flow_lpm(h_m, leak_nom)
            return h_net_shut - r_total * (q_m ** 2) - h_m

        f_lo = residual(0.0)
        f_hi = residual(h_net_shut)
        if f_lo <= 0.0:
            h_true = 0.0
        elif f_hi >= 0.0:
            h_true = h_net_shut
        else:
            h_true = float(brentq(residual, 0.0, h_net_shut, xtol=1e-12, rtol=1e-12))

        q_emit_true = emitter_flow_lpm(h_true, clog, etype)
        q_leak_true = leak_flow_lpm(h_true, leak_nom)
        q_true = q_emit_true + q_leak_true

    p_true = h_true / M_PER_BAR
    surge_true, tau_true, ripple_true = _compute_transients(
        clog_frac=clog,
        leak_lpm_nominal=leak_nom,
        filter_fouling=fouling,
        h_sub_m=h_true,
        q_total_lpm=q_true,
    )

    if add_noise:
        gen = rng if rng is not None else np.random.default_rng()
        if q_true > 0.0:
            p_meas = float(max(0.0, p_true + gen.normal(0.0, SIGMA_P_BAR)))
            q_meas = float(max(0.0, q_true + gen.normal(0.0, SIGMA_Q_REL * q_true)))
            surge_meas = float(max(0.0, surge_true + gen.normal(0.0, SIGMA_SURGE)))
            tau_meas = float(max(0.5, tau_true + gen.normal(0.0, SIGMA_TAU_S)))
            ripple_meas = float(max(0.0, ripple_true + gen.normal(0.0, SIGMA_RIPPLE_BAR)))
        else:
            p_meas = 0.0
            q_meas = 0.0
            surge_meas = 0.0
            tau_meas = 0.0
            ripple_meas = 0.0
    else:
        p_meas = p_true
        q_meas = q_true
        surge_meas = surge_true
        tau_meas = tau_true
        ripple_meas = ripple_true

    h_meas = p_meas * M_PER_BAR
    x_assumed = X_PC if etype == "PC" else X_NPC
    k0_assumed = K0_PC if etype == "PC" else K0_NPC

    k_norm_true = q_true / (max(h_true, 1e-4) ** x_assumed) if q_true > 0.0 else 0.0
    dk_pct_true = 100.0 * (k_norm_true - k0_assumed) / k0_assumed

    k_norm = q_meas / (max(h_meas, 1e-4) ** x_assumed) if q_meas > 0.0 else 0.0
    dk_pct = 100.0 * (k_norm - k0_assumed) / k0_assumed
    dq_pct = 100.0 * (q_meas - Q0_LPM) / Q0_LPM
    dp_pct = 100.0 * (p_meas - P0_BAR) / P0_BAR

    if etype == "PC" and p_meas < PC_GATE_BAR:
        gate_status = "LOW_PRESSURE_GATE"
    else:
        gate_status = "ACTIVE"

    features = [
        float(dk_pct),
        float(ripple_meas),
        float(tau_meas),
        float(surge_meas),
        float(p_meas),
        float(q_meas),
    ]

    return {
        "inputs": {
            "clog_frac": clog,
            "voltage_v": voltage,
            "h_static_m": h_static,
            "leak_lpm_nominal": leak_nom,
            "filter_fouling": fouling,
            "emitter_type": etype,
        },
        "n_speed": float(n_speed),
        "r_filter": float(r_filter),
        # Noiseless physical state
        "H_sub_m_true": float(h_true),
        "P_bar_true": float(p_true),
        "Q_emit_lpm_true": float(q_emit_true),
        "Q_leak_lpm_true": float(q_leak_true),
        "Q_lpm_true": float(q_true),
        "K_norm_true": float(k_norm_true),
        "dK_pct_true": float(dk_pct_true),
        "startup_surge_ratio_true": float(surge_true),
        "tau_decay_s_true": float(tau_true),
        "pressure_ripple_bar_true": float(ripple_true),
        # Measured (noisy when add_noise=True, equal to true otherwise)
        "H_sub_m": float(h_meas),
        "P_bar": float(p_meas),
        "Q_lpm": float(q_meas),
        "K_norm": float(k_norm),
        "dQ_pct": float(dq_pct),
        "dP_pct": float(dp_pct),
        "dK_pct": float(dk_pct),
        "startup_surge_ratio": float(surge_meas),
        "tau_decay_s": float(tau_meas),
        "pressure_ripple_bar": float(ripple_meas),
        "gate_status": gate_status,
        "feature_names": list(FEATURE_NAMES),
        "features": features,
    }


def simulate_preset(name: str, add_noise: bool = False, rng: np.random.Generator | None = None) -> dict[str, Any]:
    """Run one of the 6 deterministic canonical presets."""
    if name not in CANONICAL_PRESETS:
        raise KeyError(f"Unknown preset {name!r}. Valid presets: {list(CANONICAL_PRESETS)}")
    return simulate_cycle(**CANONICAL_PRESETS[name], add_noise=add_noise, rng=rng)
