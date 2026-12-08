"""Zone cell map and crowd-time share tests.

The bars must use the same population and spatial basis as the heat map:
walking occupants, one zone per cell, and a circulation residual that makes
the shares sum to 100.
"""

from app.simulation.engine import (
    ACTIVITY_ZONES,
    _Agent,
    _zone_snapshot,
    build_zone_cell_map,
    run_simulation,
    zone_share_payload,
)


def base_anchors():
    return {
        "food": (2.0, 2.0),
        "comfort": (18.0, 13.0),
        "registration": (10.0, 15.0),
        "stage": (10.0, 3.0),
        "booth": (10.0, 7.5),
    }


def empty_assets():
    return {zone: [] for zone in base_anchors()}


def test_zone_map_uses_nearest_anchor_not_activity_order():
    anchors = base_anchors()
    assets = empty_assets()
    # Food is earlier in ACTIVITY_ZONES, but the booth anchor is closer to the
    # cell under test (10.5, 7.5). The old first-match loop credited Food.
    assets["food"] = [(9.5, 7.5)]
    assets["booth"] = [(10.5, 7.5)]
    sources = {zone: "asset" for zone in anchors}

    data = build_zone_cell_map(
        20.0, 15.0, 20, 15, anchors, assets, sources, [], "Arrival & Settling")

    cell = 7 * 20 + 10  # centre (10.5, 7.5)
    assert data["map"][cell] == "booth"


def test_zone_map_excludes_unused_activities_and_arrival_exits():
    anchors = base_anchors()
    assets = empty_assets()
    sources = {zone: "none" for zone in anchors}
    sources["registration"] = "fallback"

    arrival = build_zone_cell_map(
        20.0, 15.0, 20, 15, anchors, assets, sources, [(10.0, 15.0)],
        "Arrival & Settling")
    assert arrival["zones"] == ["registration"]
    assert arrival["default_position"]["registration"] is True

    evacuation = build_zone_cell_map(
        20.0, 15.0, 20, 15, anchors, assets,
        {zone: "none" for zone in anchors}, [(10.0, 15.0)],
        "Evacuation")
    assert evacuation["zones"] == ["exit"]
    assert evacuation["default_position"]["exit"] is False


def test_zone_share_payload_sums_to_100_with_circulation():
    zone_map = {
        "zones": ["food", "exit"],
        "default_position": {"food": False, "exit": False},
    }
    payload = zone_share_payload(
        zone_map,
        {"food": 300.0, "exit": 100.0},
        500.0,
        [{"t": 10.0, "active": 10, "zones": {"food": 6, "exit": 2}}],
        {"food": "asset"},
        "Evacuation",
        sampled_ticks=100,
    )

    zones = payload["zones"]
    assert zones["food"]["share_pct"] == 60.0
    assert zones["exit"]["share_pct"] == 20.0
    assert payload["circulation_share_pct"] == 20.0
    assert sum(item["share_pct"] for item in zones.values()) + payload["circulation_share_pct"] == 100.0
    assert zones["food"]["avg_count"] == 3.0
    assert zones["food"]["peak_count"] == 6
    assert zones["food"]["peak_t"] == 10.0
    assert zones["exit"]["source"] == "doors"


def test_zone_share_payload_rounds_with_largest_remainder():
    zone_map = {
        "zones": ["food", "booth"],
        "default_position": {"food": False, "booth": False},
    }
    payload = zone_share_payload(
        zone_map, {"food": 1.0, "booth": 1.0}, 3.0, [], {}, "Arrival & Settling", 0)
    shares = [item["share_pct"] for item in payload["zones"].values()]
    assert round(sum(shares) + payload["circulation_share_pct"], 1) == 100.0
    assert all(share in (33.3, 33.4) for share in shares)
    assert payload["circulation_share_pct"] in (33.3, 33.4)


def test_zone_share_payload_zero_mass_is_zero_not_nan():
    payload = zone_share_payload(
        {"zones": ["food"], "default_position": {}}, {}, 0.0, [], {},
        "Arrival & Settling", 0)
    assert payload["zones"]["food"]["share_pct"] == 0.0
    assert payload["zones"]["food"]["avg_count"] == 0.0
    assert payload["circulation_share_pct"] == 0.0


def test_zone_snapshot_counts_each_walker_once():
    anchors = base_anchors()
    assets = empty_assets()
    assets["food"] = [(2.0, 2.0)]
    assets["booth"] = [(10.0, 7.5)]
    sources = {zone: "asset" for zone in anchors}
    zone_map = build_zone_cell_map(
        20.0, 15.0, 20, 15, anchors, assets, sources, [], "Arrival & Settling")

    agents = [
        _Agent(2.5, 2.5, []),
        _Agent(10.5, 7.5, []),
    ]
    snap = _zone_snapshot(agents, zone_map["map"], 20, 15, 5.0)

    assert snap["active"] == 2
    assert snap["zones"]["food"] == 1
    assert snap["zones"]["booth"] == 1
    assert sum(snap["zones"].values()) == snap["active"]


def test_run_payload_has_time_weighted_zone_shares():
    inputs = {
        "width": 20.0, "height": 15.0, "occupancy": 12,
        "doors": [
            {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
        ],
        "placements": [
            {"id": 1, "x": 9.0, "y": 11.0, "w": 2.0, "h": 0.6, "rotation": 0,
             "label": "Registration Desk", "name": "Registration Desk", "seats": 0,
             "seat_radius": 0.55, "behavior": "queue", "role": "queue",
             "role_zone": "registration", "service_s": 10.0, "dwell_s": None},
        ],
    }
    config = {"phase": "Arrival & Settling", "zone_distribution": {},
              "speed_multiplier": 1.0, "spawn_points": [], "arrival_window_s": 60}
    result = run_simulation(inputs, config)

    shares = result["zone_shares"]
    total = sum(item["share_pct"] for item in shares.values()) + result["circulation_share_pct"]
    assert abs(total - 100.0) < 0.05
    assert result["share_basis"] == "walking-crowd-time"
    assert result["sampled_ticks"] > 0
    assert "exit" not in shares  # nobody evacuates during Arrival & Settling
    assert all(info["source"] != "none" for info in shares.values())
    assert set(shares) <= set(ACTIVITY_ZONES)

    # Recomputing from the stored heat grid reproduces the same shares: the
    # bars and the overlay are the same accumulation, not parallel estimates.
    from app.simulation.engine import _zone_payload, resolve_zone_anchors
    resolved = resolve_zone_anchors(20.0, 15.0, inputs["doors"], inputs["placements"], [])
    zone_sources, _ = _zone_payload("Arrival & Settling", resolved)
    zone_map = build_zone_cell_map(
        20.0, 15.0, 20, 15, resolved["zones"], resolved["assets"], zone_sources,
        resolved["exit_centers"], "Arrival & Settling")
    grid = result["heatmap"]["grid"]
    mass = {
        zone: sum(grid[index] for index, cell in enumerate(zone_map["map"]) if cell == zone)
        for zone in zone_map["zones"]
    }
    recomputed = zone_share_payload(
        zone_map, mass, sum(grid), [], zone_sources, "Arrival & Settling", 0)
    for zone, info in recomputed["zones"].items():
        assert abs(info["share_pct"] - shares[zone]["share_pct"]) <= 0.2


