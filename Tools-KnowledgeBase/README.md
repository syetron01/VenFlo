# Simulation Tools Knowledge Base

A curated, offline knowledge base of documentation for two open-source pedestrian dynamics tools
from the Forschungszentrum Jülich (IAS-7) ecosystem:

| Tool | Purpose | Source |
|------|---------|--------|
| [**JuPedSim**](jupedsim/index.md) | Microscopic pedestrian **simulation** (Python package with C++ core) | https://www.jupedsim.org/stable/ (v1.4.2) |
| [**PedPy**](pedpy/index.md) | Pedestrian trajectory **analysis** (velocity, flow, density, fundamental diagrams) | https://pedpy.readthedocs.io/stable/ (v1.5.1) |

JuPedSim **simulates** crowds; PedPy **analyzes** the resulting (or experimental) trajectory data.
They are designed to be used together: JuPedSim writes trajectory files (e.g. SQLite),
PedPy loads them and computes measurements.

---

## Contents

### JuPedSim — simulation

- [Home / Overview](jupedsim/index.md)
- [Getting Started](jupedsim/getting-started.md) — first bottleneck simulation, end-to-end
- **Concepts**
  - [Geometry (walkable areas, obstacles)](jupedsim/concepts/geometry.md)
  - [Routing (navigation meshes, journeys, stages)](jupedsim/concepts/routing.md)
  - [Custom Serialization](jupedsim/concepts/custom-serialization.md)
- **Pedestrian Models**
  - [Index & model comparison](jupedsim/pedestrian-models/index.md)
  - [CollisionFreeSpeedModelV3 (rotational steering)](jupedsim/pedestrian-models/collision-free-speed-model-v3.md)
  - [WarpDriver Model](jupedsim/pedestrian-models/warp-driver-model.md)
- **Notebooks / Examples**
  - [Notebook index](jupedsim/notebooks/index.md)
  - [Comparative Analysis of Pedestrian Dynamics Models](jupedsim/notebooks/model-comparison.md)
  - [Movement around Corners](jupedsim/notebooks/corner.md)
  - [Movement through Bottlenecks](jupedsim/notebooks/double-bottleneck.md)
  - [Working with Journeys](jupedsim/notebooks/journey.md)
  - [Lane Formation in Bi-directional Flow](jupedsim/notebooks/lane-formation.md)
  - [Modelling Motivation](jupedsim/notebooks/motivation.md)
  - [Waiting in Queues](jupedsim/notebooks/queues-waiting.md)
  - [Route Choice and Evacuation Times](jupedsim/notebooks/routing.md)
  - [Leader–Follower Dynamics with Direct Steering](jupedsim/notebooks/direct-steering.md)
  - [Simulating Single-File Movement](jupedsim/notebooks/single-file.md)
- [API Reference (`jupedsim` package)](jupedsim/api/jupedsim-api.md)
- [History](jupedsim/history.md) · [Disclaimer](jupedsim/disclaimer.md)

### PedPy — analysis

- [Home / Overview](pedpy/index.md)
- [Getting Started](pedpy/getting-started.md) — first trajectory analysis
- **User Guide**
  - [User Guide](pedpy/user-guide/user-guide.md)
  - [Preprocessing (outlier detection, trajectory correction)](pedpy/user-guide/preprocessing.md)
- **API Reference**
  - [API index](pedpy/api/index.md)
  - [Data Types](pedpy/api/data.md)
  - [Load Trajectories](pedpy/api/io.md)
  - [Preprocessing](pedpy/api/preprocessing.md)
  - [Analysis Methods (density, speed, flow, profiles)](pedpy/api/methods.md)
  - [Plotting](pedpy/api/plotting.md)
  - [Column Identifiers](pedpy/api/column-identifiers.md)
- **Methods**
  - [Fundamental Diagrams at Measurement Line](pedpy/methods/fundamental-diagram-at-measurement-line.md)
- [Developer Guide](pedpy/developer-guide.md) · [Cite PedPy](pedpy/citation.md)
- [Changelog](pedpy/changelog.md) · [Disclaimer](pedpy/disclaimer.md)

---

## Quick comparison

| Aspect | JuPedSim | PedPy |
|--------|----------|-------|
| Role | Simulation (forward) | Analysis (backward) |
| Core | Python API + C++ core | Pure Python |
| Install | `pip install jupedsim` | `pip install pedpy` |
| Key entities | `Simulation`, `Geometry`, `Agent`, stages/journeys, trajectory writers | `TrajectoryData`, `MeasurementLine`, `MeasurementArea`, results |
| Output | Trajectory files (SQLite, HDF5, custom) | DataFrames + plots |
| Typical metrics | Agent positions over time | Velocity, flow, density, fundamental diagrams, profiles |