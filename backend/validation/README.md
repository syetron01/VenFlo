# VenFlo Simulation Validation Suite

Empirical and guideline-based validation of the crowd-simulation engine,
producing defense-ready artifacts in `output/`.

Production integrity and walking-pace sensitivity can now be checked with
`python -m validation.verify_production`. This writes
`output/production_integrity.json`. See `../../SIMULATION-RELIABILITY.md` for
the distinction between verification, empirical validation and venue accuracy.

`run_rimea.py` and `run_wuppertal.py` drive jupedsim **directly** — they never
import `app/simulation/`, so they are unaffected by engine-layer changes.
`verify_determinism.py` and `verify_seating.py` exercise **both** engines through
the production `run_simulation` contract.

## Run

```bash
cd backend
.venv/Scripts/python -m validation.run_rimea       # RiMEA Test 6 + Test 12
.venv/Scripts/python -m validation.run_wuppertal   # Wuppertal 2018 flow comparison
.venv/Scripts/python -m validation.verify_determinism
.venv/Scripts/python -m validation.verify_seating  # seating model + slider semantics
```

`run_wuppertal.py` downloads the experiment data (~1 MB) into `validation/data/`
on first run; it skips gracefully when offline.

## What each artifact proves

| Script | Output | Proves |
|---|---|---|
| `run_rimea.py` | `output/rimea_corner.{json,md}`, `rimea_double_bottleneck.{json,md}` (+ trajectory SQLite files) | **RiMEA Test 6** (20 agents, 2 m corridor, 90° corner): all agents exit, funnel-shaped corner behavior, no wall penetration. **RiMEA Test 12** (150 agents, two rooms joined by a 1 m corridor): the jam forms at the FIRST bottleneck only — flow/density at the second bottleneck stays below the first (the test's qualitative acceptance criterion). Drives jupedsim directly. |
| `run_wuppertal.py` | `output/wuppertal_flow.{json,md}` | **Quantitative validity**: sim vs experiment (75 pedestrians) cumulative N-t flow curves through the bottleneck — total evacuation time, peak flow, and RMSE. Drives jupedsim directly. |
| `verify_determinism.py` | stdout + `output/determinism.json` | The v1 determinism claim: two identical runs produce byte-identical metrics, playback frames and heatmap (both the JuPedSim adapter and the builtin SFM engine), plus contract-shape assertions. Scenarios: `Arrival & Settling` (furnished desk + tables), `Circulation & Activity` (buffets + booths + stage), `Evacuation`, and a `legacy-alias` run where the pre-fix `Lunch Break` `{food, comfort, exit}` payload must reproduce `Circulation & Activity` fed the mapped keys. |
| `verify_seating.py` | stdout + `output/seating_model.json` | The occupant-state model, across the four canonical scenarios: all 12 distribution cases do what the UI promises (a destination/participation split, never an origin split; Arrival's is inert) in **both** engines; layout gating reports `asset` vs `fallback` zone sources for placed vs unplaced activities; a scenario with no walkers produces an empty heatmap; seated occupants still hold the occupant load; a pure-booth tour reaches only after `dwell_s` completes (62.06 s jupedsim / 63.64 s builtin against a 60 s dwell); and the seating plan is deterministic, non-overlapping and clear of the furniture. The Arrival reach on the furnished room is recorded (99.0% jupedsim / 98.0% builtin, 0 ejected), and a run that ejects more than 10% of its crowd is flagged as a run-integrity warning rather than passing quietly. |

## Citation chain

- **Helbing, D. & Molnár, P. (1995)** — "Social force model for pedestrian
  dynamics", *Physical Review E* 51, 4282. DOI [10.1038/35035023](https://doi.org/10.1038/35035023)
  — the SFM implemented by JuPedSim and used for VenFlo evacuations.
- **Tordeux, A., Chraibi, M. & Seyfried, A. (2016)** — "Collision-free speed
  model for pedestrian dynamics", arXiv:[1512.05597](https://arxiv.org/abs/1512.05597)
  — the model used for normal-density crowd phases.
- **JuPedSim** (Forschungszentrum Jülich) — DOI [10.5281/zenodo.1293771](https://doi.org/10.5281/zenodo.1293771),
  https://www.jupedsim.org — LGPLv3.
- **PedPy** — DOI [10.5281/zenodo.21476844](https://doi.org/10.5281/zenodo.21476844),
  https://pedpy.readthedocs.io — MIT.
- **RiMEA (2016)** — "Guideline for Microscopic Evacuation Analysis",
  https://rimea.de — Tests 6 and 12.
- **Wuppertal 2018 bottleneck experiment** — dataset DOI
  [10.34735/ped.2018.1](https://doi.org/10.34735/ped.2018.1); publication
  "Crowds in front of bottlenecks at entrances from the perspective of
  physics and social psychology", *J. R. Soc. Interface*,
  DOI [10.1098/rsif.2019.0871](https://doi.org/10.1098/rsif.2019.0871).
