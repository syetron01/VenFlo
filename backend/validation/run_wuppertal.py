"""Wuppertal 2018 bottleneck experiment — quantitative validation.

Seeds a JuPedSim simulation from the experiment's frame-0 positions and
compares the simulated vs experimental cumulative N-t flow curves through the
bottleneck using PedPy.

Data: 040_c_56_h-.txt (75 pedestrians, 25 fps)
Dataset DOI 10.34735/ped.2018.1; publication DOI 10.1098/rsif.2019.0871.

Run from the backend directory:  .venv/Scripts/python -m validation.run_wuppertal
"""

import json
import pathlib
import sys
import time
import urllib.request

import jupedsim as jps
import numpy as np
import pandas as pd
import pedpy
from shapely import Polygon

OUT_DIR = pathlib.Path(__file__).resolve().parent / "output"
DATA_DIR = pathlib.Path(__file__).resolve().parent / "data"
OUT_DIR.mkdir(exist_ok=True)

DATA_URL = ("https://www.jupedsim.org/stable/_downloads/"
            "46bd9974e8e21d7ef412fec395a358d3/040_c_56_h-.txt")
DATA_FILE = DATA_DIR / "040_c_56_h-.txt"

# Walkable area from the JuPedSim getting-started guide (room + two barriers
# forming the bottleneck)
GEOMETRY = Polygon(
    [(3.5, -2), (3.5, 8), (-3.5, 8), (-3.5, -2)],
    holes=[
        [(-0.7, -1.1), (-0.25, -1.1), (-0.25, -0.15), (-0.4, 0.0),
         (-2.8, 0.0), (-2.8, 6.7), (-3.05, 6.7), (-3.05, -0.3),
         (-0.7, -0.3), (-0.7, -1.0)],
        [(0.25, -1.1), (0.7, -1.1), (0.7, -0.3), (3.05, -0.3),
         (3.05, 6.7), (2.8, 6.7), (2.8, 0.0), (0.4, 0.0),
         (0.25, -0.15), (0.25, -1.1)],
    ],
)
EXIT_POLYGON = Polygon([(-0.2, -1.9), (0.2, -1.9), (0.2, -1.7), (-0.2, -1.7)])
MEASUREMENT_LINE = pedpy.MeasurementLine([(0.35, 0), (-0.35, 0)])


def fetch_data():
    """Download the experiment data once; skip gracefully when offline."""
    DATA_DIR.mkdir(exist_ok=True)
    if DATA_FILE.exists():
        return True
    try:
        print(f"Downloading {DATA_URL} ...")
        urllib.request.urlretrieve(DATA_URL, DATA_FILE)
        return True
    except Exception as exc:
        print(f"SKIPPED — could not download experiment data: {exc}")
        return False


def load_experiment():
    df = pd.read_csv(DATA_FILE, comment="#", sep="\t", header=None,
                     names=["id", "frame", "x", "y", "z"])
    start_positions = df[df.frame == 0][["x", "y"]].values
    traj = pedpy.TrajectoryData(
        data=df[["id", "frame", "x", "y"]].copy(), frame_rate=25.0)
    return df, start_positions, traj


def run_simulation(start_positions):
    traj_path = OUT_DIR / "wuppertal_sim.sqlite"
    if traj_path.exists():
        traj_path.unlink()
    sim = jps.Simulation(
        model=jps.CollisionFreeSpeedModel(),
        geometry=GEOMETRY,
        trajectory_writer=jps.SqliteTrajectoryWriter(output_file=traj_path),
        dt=0.01,
    )
    exit_id = sim.add_exit_stage(EXIT_POLYGON)
    journey_id = sim.add_journey(jps.JourneyDescription([exit_id]))
    for pos in start_positions:
        sim.add_agent(jps.CollisionFreeSpeedModelAgentParameters(
            journey_id=journey_id, stage_id=exit_id,
            position=(float(pos[0]), float(pos[1])), radius=0.12,
        ))
    t0 = time.perf_counter()
    while sim.agent_count() > 0 and sim.iteration_count() < 10000:
        sim.iterate()
    wall = time.perf_counter() - t0
    sim._writer.close()
    sim_traj = pedpy.load_trajectory_from_jupedsim_sqlite(trajectory_file=traj_path)
    return sim_traj, wall


def flow_curve(nt):
    """Cumulative pedestrian count vs time in seconds (interpolated)."""
    nt = nt.copy()
    if "time" not in nt.columns:
        nt["time"] = nt["frame"] / 25.0  # experiment fps; sim fps embedded
    return nt["time"].values, nt["cumulative_pedestrians"].values


def main():
    if not fetch_data():
        return
    _, start_positions, exp_traj = load_experiment()
    print(f"Experiment: {len(start_positions)} pedestrians at frame 0")

    print("Running simulation (CFSM, KB getting-started setup) ...")
    sim_traj, wall = run_simulation(start_positions)

    nt_exp, _ = pedpy.compute_n_t(traj_data=exp_traj, measurement_line=MEASUREMENT_LINE)
    nt_sim, _ = pedpy.compute_n_t(traj_data=sim_traj, measurement_line=MEASUREMENT_LINE)

    t_exp, n_exp = flow_curve(nt_exp)
    t_sim, n_sim = flow_curve(nt_sim)

    # compare on a common time grid
    common_t = np.linspace(0, max(t_exp.max(), t_sim.max()), 200)
    n_exp_i = np.interp(common_t, t_exp, n_exp)
    n_sim_i = np.interp(common_t, t_sim, n_sim)
    rmse = float(np.sqrt(np.mean((n_exp_i - n_sim_i) ** 2)))

    exp_evac = float(t_exp.max())
    sim_evac = float(t_sim.max())
    peak_exp = float(np.diff(n_exp).max())
    peak_sim = float(np.diff(n_sim).max())

    result = {
        "experiment": "Wuppertal 2018 bottleneck (040_c_56_h)",
        "dataset_doi": "10.34735/ped.2018.1",
        "pedestrians": len(start_positions),
        "evacuation_time_s": {"experiment": round(exp_evac, 2),
                              "simulation": round(sim_evac, 2)},
        "peak_flow_ped_per_frame": {"experiment": float(peak_exp),
                                    "simulation": float(peak_sim)},
        "nt_curve_rmse_pedestrians": round(rmse, 2),
        "simulation_wall_seconds": round(wall, 2),
    }
    print(json.dumps(result, indent=2))

    (OUT_DIR / "wuppertal_flow.json").write_text(json.dumps(result, indent=2))
    md = f"""# Wuppertal 2018 Bottleneck — Sim vs Experiment

- Pedestrians: {result['pedestrians']}
- Evacuation time: experiment {result['evacuation_time_s']['experiment']} s vs
  simulation {result['evacuation_time_s']['simulation']} s
- Peak flow: experiment {result['peak_flow_ped_per_frame']['experiment']} vs
  simulation {result['peak_flow_ped_per_frame']['simulation']} pedestrians/frame
- N-t curve RMSE: {result['nt_curve_rmse_pedestrians']} pedestrians

Dataset DOI 10.34735/ped.2018.1 · Publication DOI 10.1098/rsif.2019.0871
"""
    (OUT_DIR / "wuppertal_flow.md").write_text(md)
    print(f"\nArtifacts written to {OUT_DIR}")


if __name__ == "__main__":
    main()
