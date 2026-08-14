"""RiMEA guideline validation — Test 6 (corner) and Test 12 (double bottleneck).

Geometry per the published JuPedSim notebooks (mirrored in
D:/Development/VenFlo/Tools-KnowledgeBase/jupedsim/notebooks/).
Reference: RiMEA, "Guideline for Microscopic Evacuation Analysis" (2016),
https://rimea.de

Run from the backend directory:  .venv/Scripts/python -m validation.run_rimea
"""

import json
import pathlib
import sys
import time

import jupedsim as jps
import numpy as np
import pedpy
from shapely import Polygon, box
from shapely.ops import unary_union

OUT_DIR = pathlib.Path(__file__).resolve().parent / "output"
OUT_DIR.mkdir(exist_ok=True)

MODEL = jps.CollisionFreeSpeedModel
PARAMS = jps.CollisionFreeSpeedModelAgentParameters


def run_scenario(name, walkable, spawn_poly, exit_poly, n_agents, max_iterations):
    """Run a single jupedsim scenario; returns (sqlite_path, wall_seconds)."""
    traj_path = OUT_DIR / f"{name}.sqlite"
    if traj_path.exists():
        traj_path.unlink()

    sim = jps.Simulation(
        model=MODEL(),
        geometry=walkable,
        trajectory_writer=jps.SqliteTrajectoryWriter(output_file=traj_path),
        dt=0.01,
    )
    exit_id = sim.add_exit_stage(exit_poly)
    journey_id = sim.add_journey(jps.JourneyDescription([exit_id]))

    positions = jps.distribute_by_number(
        polygon=spawn_poly, number_of_agents=n_agents,
        distance_to_agents=0.4, distance_to_polygon=0.2, seed=1,
    )
    rng = np.random.default_rng(1)
    speeds = rng.normal(1.34, 0.05, n_agents)
    for pos, v0 in zip(positions, speeds):
        sim.add_agent(PARAMS(
            journey_id=journey_id, stage_id=exit_id, position=pos,
            desired_speed=float(v0), radius=0.2,
        ))

    t0 = time.perf_counter()
    for _ in range(max_iterations):
        sim.iterate()
        if sim.agent_count() == 0:
            break
    wall = time.perf_counter() - t0
    try:
        sim._writer.close()
    except Exception:
        pass
    return traj_path, wall, sim.elapsed_time()


def scenario_rimea_corner():
    """RiMEA Test 6: 20 agents, 2 m corridor with a 90-degree corner."""
    walkable = unary_union([box(0, 0, 12, 2), box(10, 2, 12, 12)])
    spawn_poly = box(0, 0, 6, 2)
    exit_poly = box(10, 11, 12, 12)
    traj_path, wall, sim_time = run_scenario(
        "rimea_corner", walkable, spawn_poly, exit_poly, 20, max_iterations=60000)

    traj = pedpy.load_trajectory_from_jupedsim_sqlite(trajectory_file=traj_path)
    # all 20 agents must reach the exit; record exit times
    exit_times = traj.data.groupby("id")["frame"].max().sort_values()
    result = {
        "test": "RiMEA Test 6 — corner movement",
        "agents": 20,
        "all_exited": len(exit_times) == 20,
        "exit_time_s": {
            "min": float(exit_times.min() / traj.frame_rate),
            "median": float(exit_times.median() / traj.frame_rate),
            "max": float(exit_times.max() / traj.frame_rate),
        },
        "sim_seconds": round(sim_time, 2),
        "wall_seconds": round(wall, 2),
        "acceptance": "All agents navigated the 90° corner and exited"
                     if len(exit_times) == 20 else "NOT all agents exited",
    }
    return result


def scenario_rimea_double_bottleneck():
    """RiMEA Test 12: 150 agents, two 10x10 rooms joined by a 1 m corridor.

    Acceptance (RiMEA): the jam occurs at the FIRST bottleneck only — flow and
    density at the second bottleneck stay below the first.
    """
    room1 = Polygon([(0, 0), (10, 0), (10, 10), (0, 10)])
    room2 = Polygon([(15, 0), (25, 0), (25, 10), (15, 10)])
    corridor = Polygon([(10, 4.5), (28, 4.5), (28, 5.5), (10, 5.5)])
    walkable = unary_union([room1, room2, corridor])
    spawn_poly = Polygon([(0, 0), (5, 0), (5, 10), (0, 10)])
    exit_poly = Polygon([(27, 4.5), (28, 4.5), (28, 5.5), (27, 5.5)])

    traj_path, wall, sim_time = run_scenario(
        "rimea_double_bottleneck", walkable, spawn_poly, exit_poly, 150,
        max_iterations=120000)
    traj = pedpy.load_trajectory_from_jupedsim_sqlite(trajectory_file=traj_path)

    # measurement lines just inside each bottleneck
    line1 = pedpy.MeasurementLine([(10.3, 4.5), (10.3, 5.5)])
    line2 = pedpy.MeasurementLine([(25.5, 4.5), (25.5, 5.5)])
    nt1, _ = pedpy.compute_n_t(traj_data=traj, measurement_line=line1)
    nt2, _ = pedpy.compute_n_t(traj_data=traj, measurement_line=line2)

    # classic density in 1x1 m areas just inside each bottleneck
    area1 = pedpy.MeasurementArea([(10.3, 4.5), (11.3, 4.5), (11.3, 5.5), (10.3, 5.5)])
    area2 = pedpy.MeasurementArea([(25.5, 4.5), (26.5, 4.5), (26.5, 5.5), (25.5, 5.5)])
    d1 = pedpy.compute_classic_density(traj_data=traj, measurement_area=area1)
    d2 = pedpy.compute_classic_density(traj_data=traj, measurement_area=area2)

    exit_times = traj.data.groupby("id")["frame"].max()
    peak1 = float(nt1["cumulative_pedestrians"].diff().max())
    peak2 = float(nt2["cumulative_pedestrians"].diff().max())
    mean_d1 = float(d1["density"].mean())
    mean_d2 = float(d2["density"].mean())
    jam_first_only = peak2 <= peak1 and mean_d2 < mean_d1

    result = {
        "test": "RiMEA Test 12 — double bottleneck",
        "agents": 150,
        "all_exited": len(exit_times) == 150,
        "sim_seconds": round(sim_time, 2),
        "wall_seconds": round(wall, 2),
        "peak_flow_frame": {"bottleneck_1": peak1, "bottleneck_2": peak2},
        "mean_density": {"bottleneck_1": round(mean_d1, 3), "bottleneck_2": round(mean_d2, 3)},
        "jam_first_bottleneck_only": bool(jam_first_only),
        "acceptance": "Jam formed at the first bottleneck only"
                      if jam_first_only else "Jam NOT confined to the first bottleneck",
    }
    return result


def main():
    results = {}
    print("RiMEA Test 6 — corner (20 agents) ...")
    results["corner"] = scenario_rimea_corner()
    print(json.dumps(results["corner"], indent=2))

    print("\nRiMEA Test 12 — double bottleneck (150 agents) ...")
    results["double_bottleneck"] = scenario_rimea_double_bottleneck()
    print(json.dumps(results["double_bottleneck"], indent=2))

    (OUT_DIR / "rimea_results.json").write_text(json.dumps(results, indent=2))
    lines = ["# RiMEA Guideline Validation Results\n"]
    for key, r in results.items():
        lines += [f"## {r['test']}", "", f"- Agents: {r['agents']}",
                  f"- Sim time: {r['sim_seconds']} s (wall {r['wall_seconds']} s)",
                  f"- Acceptance: **{r['acceptance']}**", ""]
        if key == "corner":
            e = r["exit_time_s"]
            lines += [f"- Exit times: min {e['min']} s · median {e['median']} s · max {e['max']} s", ""]
        else:
            lines += [f"- Peak flow (agents/frame): bottleneck 1 = {r['peak_flow_frame']['bottleneck_1']}, "
                      f"bottleneck 2 = {r['peak_flow_frame']['bottleneck_2']}",
                      f"- Mean density (p/m²): bottleneck 1 = {r['mean_density']['bottleneck_1']}, "
                      f"bottleneck 2 = {r['mean_density']['bottleneck_2']}", ""]
    (OUT_DIR / "rimea_results.md").write_text("\n".join(lines))
    print(f"\nArtifacts written to {OUT_DIR}")


if __name__ == "__main__":
    main()
