"""JuPedSim adapter smoke test: contract parity, honest ejection, determinism.

Wheel-gated — environments without the jupedsim wheel skip cleanly.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_adapter_smoke.py -v
"""

import sys
from pathlib import Path

import pytest

pytest.importorskip("jupedsim")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation import engine, engine_jupedsim  # noqa: E402
from test_simulation_queue import CONFIG, INPUTS  # noqa: E402

CONTRACT_KEYS = ("heatmap", "timesteps", "per_minute", "zone_anchors",
                 "bottleneck", "metrics", "phase", "zone_sources", "zone_assets",
                 "zone_shares", "circulation_share_pct", "share_basis", "sampled_ticks")

# A non-saturated layout so the SFM builtin and the CFM adapter can both admit
# the whole population. Their physical spacing models diverge under a saturated
# one-desk queue; this smoke test checks the shared payload contract, not
# identical model outcomes.
SMOKE_INPUTS = {**INPUTS, "occupancy": 20}
SMOKE_CONFIG = {**CONFIG, "arrival_window_s": 120}


@pytest.fixture(scope="module")
def builtin_result():
    return engine.run_simulation(SMOKE_INPUTS, SMOKE_CONFIG)


@pytest.fixture(scope="module")
def adapter_result():
    return engine_jupedsim.run_simulation(SMOKE_INPUTS, SMOKE_CONFIG)


@pytest.fixture(scope="module")
def adapter_rerun():
    return engine_jupedsim.run_simulation(SMOKE_INPUTS, SMOKE_CONFIG)


def test_both_engines_expose_the_shared_contract(builtin_result, adapter_result):
    for result in (builtin_result, adapter_result):
        for key in CONTRACT_KEYS:
            assert key in result, f"missing contract key: {key}"
    assert builtin_result["phase"] == "Arrival & Settling"
    assert adapter_result["phase"] == "Arrival & Settling"
    assert (builtin_result["metrics"]["participant_count"]
            == adapter_result["metrics"]["participant_count"])


def test_both_engines_emit_zone_shares_summing_to_100(builtin_result, adapter_result):
    for result in (builtin_result, adapter_result):
        shares = result["zone_shares"]
        total = sum(item["share_pct"] for item in shares.values()) + result["circulation_share_pct"]
        assert abs(total - 100.0) < 0.05
        assert result["share_basis"] == "walking-crowd-time"
        # Arrival has no egress crowd, and unused activities are excluded.
        assert "exit" not in shares
        assert all(info["source"] != "none" for info in shares.values())



def test_adapter_keeps_almost_everyone_in_the_geometry(adapter_result):
    # Regression guard: the pre-seating-parity adapter ejected ~90% of the
    # arrivals through the soft walls. Ejection is a failed run, not a result.
    m = adapter_result["metrics"]
    assert m["ejected_count"] <= 0.10 * m["participant_count"]


def test_adapter_is_deterministic(adapter_result, adapter_rerun):
    assert adapter_result["metrics"] == adapter_rerun["metrics"]
    assert adapter_result["timesteps"]["frames"] == adapter_rerun["timesteps"]["frames"]
