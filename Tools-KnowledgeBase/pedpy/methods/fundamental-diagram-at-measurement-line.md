# Fundamental Diagrams at Measurement Lines

This notebook demonstrates the calculation of density, speed, and flow for pedestrian trajectories at a measurement line, based on the method described in Adrian et al., 2024: [Continuity Equation and Fundamental Diagram of Pedestrians](https://arxiv.org/abs/2409.11857). The calculations rely on a Voronoi decomposition of the available space, adapted to determine each pedestrian’s contribution to the measurement line. Specifically, the proportion of the line intersected by a pedestrian’s Voronoi cell defines their contribution. The speed at the measurement line (\\v_l\\) is calculated as: \\v\_{l} = \sum_i v\_{i,n\_{l}} \cdot w\_{i,l},\\ where \\v\_{i,n\_{l}}\\ is the speed of pedestrian \\i\\ orthogonal to the measurement line, and \\w\_{i,l}\\ is their proportional contribution to the line. Density and flow are computed using similar principles. This method measures flow perpendicular to a line, aligning with the classical physical definition. It is particularly effective for analyzing directional flows (e.g., uni- or bidirectional). However, for non-directional flows over wide areas, alternative measurement methods may be more appropriate.

## Analysis Set-up

The first step is to load the trajectory data. This guide analyzes data from four corridor experiments: two with unidirectional flows and two with bidirectional flows. The measurement line is aligned orthogonally to the main movement direction in all experiments.

```text
from pedpy import TrajectoryUnit
files = {
"unidirectional 1": (
"demo-data/uni-directional/traj_UNI_CORR_500_08.txt",
TrajectoryUnit.METER,
),
"unidirectional 2": (
"demo-data/uni-directional/traj_UNI_CORR_500_03.txt",
TrajectoryUnit.METER,
),
"bidirectional 1": (
"demo-data/bi-directional/bi_corr_400_b_08.txt",
TrajectoryUnit.CENTIMETER,
),
"bidirectional 2": (
"demo-data/bi-directional/bi_corr_400_b_03.txt",
TrajectoryUnit.CENTIMETER,
),
}
```

```text
import pathlib
from pedpy import load_trajectory
trajectories = {}
for name, (path, unit) in files.items():
trajectories[name] = load_trajectory(trajectory_file=pathlib.Path(path), default_unit=unit)
```

![](_images/81f2b2afb3e28f91a34ed1617bade7c59d6a3e2164b6a2b570f33e6415bf4523.png) The plot above shows the trajectories of the experimental data analyzed in this Notebook, including both unidirectional and bidirectional experiments. Each red line represents a pedestrian’s trajectory, with their ending positions marked by an “x.” Next the [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") of the experiment is defined. To obtain correct results, it is important that the measurement line is orthogonal to the main direction of movement.

```text
from pedpy import MeasurementLine
measurement_lines = {
"unidirectional 1": MeasurementLine([(0.0, 0.0), (0.0, 5.0)]),
"unidirectional 2": MeasurementLine([(0.0, 0.0), (0.0, 5.0)]),
"bidirectional 1": MeasurementLine([(0.0, 0.0), (0.0, 4.0)]),
"bidirectional 2": MeasurementLine([(0.0, 0.0), (0.0, 4.0)]),
}
```

The entire setup, including trajectories, geometry, and measurement lines looks like this: ![](_images/f71d51ab6fcd371211f61a54fff0c8feb62436d23ec5ec8ecb27418f918fb6c0.png)

## Calculate Voronoi Polygons

The Voronoi decomposition is used to assign cells to each pedestrian and to calculate density, speed, and flow at a measurement line. To ensure accuracy, it is highly recommended to apply a cutoff when calculating Voronoi polygons. Without a cutoff, pedestrians at the edges of a group may influence disproportionately large areas, leading to inaccuracies. Please note that computing Voronoi polygons may take some time.

```text
from pedpy.methods.method_utils import (
Cutoff,
compute_individual_voronoi_polygons,
)
individual_cutoffs = {}
```

```text
individual_cutoffs["unidirectional 1"] = compute_individual_voronoi_polygons(
traj_data=trajectories["unidirectional 1"],
walkable_area=walkable_areas["unidirectional 1"],
cut_off=Cutoff(radius=0.8, quad_segments=3),
)
```

```text
individual_cutoffs["unidirectional 2"] = compute_individual_voronoi_polygons(
traj_data=trajectories["unidirectional 2"],
walkable_area=walkable_areas["unidirectional 2"],
cut_off=Cutoff(radius=0.8, quad_segments=3),
)
```

```text
individual_cutoffs["bidirectional 1"] = compute_individual_voronoi_polygons(
traj_data=trajectories["bidirectional 1"],
walkable_area=walkable_areas["bidirectional 1"],
cut_off=Cutoff(radius=0.8, quad_segments=3),
)
```

```text
individual_cutoffs["bidirectional 2"] = compute_individual_voronoi_polygons(
traj_data=trajectories["bidirectional 2"],
walkable_area=walkable_areas["bidirectional 2"],
cut_off=Cutoff(radius=0.8, quad_segments=3),
)
```

## Determine the Species

A species represents a set of pedestrians that encouters the measurement line frome the same side. Since there are two possible main directions of movement in which the line can be approached orthogonally, pedestrians are divided into two species, referred to as Species 1 and Species 2. To determine which species a pedestrian belongs to, the direction of their velocity at the first frame \\t\_{i,l}\\​, where their Voronoi cell intersects the line, is analyzed. A movement factor \\m_i\\​ is defined for each pedestrian \\i\\ as the sign of the orthogonal velocity component \\n \cdot v(t\_{i,l})\\: \\m_i = sign \Big( n \cdot v(t\_{i,l}) \Big).\\ Here:

- \\n\\ is the normal vector of the measurement line
- \\v(t\_{i,l})\\ is the velocity of pedestrian \\i\\ when their Voronoi cell intersects with line \\l\\.

Pedestrians with \\m_i=1\\ have the same main movement direction and belong to Species 1. Pedestrian with \\m_i=-1\\ move in the opposite direction and belong to Species 2. ![](_images/species_determination.svg) This figure shows the frame where the species determination is made. This decision is based on the first frame where a pedestrian’s Voronoi cell intersects the measurement line. The direction of the current velocity at that moment determines the species assignment. It is important to note that the decision is independent of whether the pedestrian crosses the line afterward.

```text
from pedpy.methods.speed_calculator import compute_species
species = {}
for name in trajectories:
species[name] = compute_species(
individual_voronoi_polygons=individual_cutoffs[name],
measurement_line=measurement_lines[name],
trajectory_data=trajectories[name],
frame_step=25,
)
```

## Calculating Individual Velocity

We will calculate the individual velocity using the `compute_individual_speed` function. Keep the following considerations in mind:

1.  Enable Velocity Calculation: Ensure that the `compute_velocity` option is enabled to calculate the individual velocity.
2.  Frame Step Selection:
- The frame step determines how many frames before and after the current position are used to calculate movement.
- Choosing the frame step:
- A small frame step may result in noisy calculations.
- A large frame step might overlook smaller movements, reducing accuracy.
3.  Handling Border Cases:
- The default speed calculation method is `BORDER_EXCLUDE`, which excludes trajectory values at the edges.
- If these excluded values are required for subsequent calculations, this may lead to errors. Possible solutions include:
- Cutting a few frames from the trajectory data used for Voronoi polygon calculations to ensure alignment.
- Switching to a different speed calculation method.
4.  Alternative Speed Calculation Methods:
- Consider other speed calculation options if `BORDER_EXCLUDE` is unsuitable.
- Refer to the [User Guide](user_guide.html) for details on available methods and their implications.

```text
from pedpy.methods.speed_calculator import (
SpeedCalculation,
compute_individual_speed,
)
calculation_methods = {
"unidirectional 1": SpeedCalculation.BORDER_SINGLE_SIDED,
"unidirectional 2": SpeedCalculation.BORDER_EXCLUDE,
"bidirectional 1": SpeedCalculation.BORDER_EXCLUDE,
"bidirectional 2": SpeedCalculation.BORDER_EXCLUDE,
}
individual_speeds = {}
for name in trajectories:
individual_speeds[name] = compute_individual_speed(
traj_data=trajectories[name],
frame_step=1,
compute_velocity=True,
speed_calculation=calculation_methods[name],
)
```

## Calculating Speed Perpendicular to the Measurement Line

To calculate the total speed perpendicular to the measurement line in a specific frame, all pedestrians whose Voronoi polygons intersect with the measurement line are considered. ![](_images/voronoi_at_line.svg) The speed of an individual pedestrian is determined by multiplying their orthogonal speed with their proportion of the measurement line: \\ v^\text{line}\_i(t) = v\_{i}(t) \cdot n_l \cdot \frac{w_i(t)}{w}.\\ Here:

- \\w_i(t)\\ is the length of the measurement line segment intersected by the pedestrian’s Voronoi cell.
- \\w\\ is the total length of the measurement line.
- \\n_l\\ is the unit normal vector to the measurement line.

![](_images/line_intersection_voronoi.svg)

## Handling Opposite Movement Directions

Pedestrians in Species 2 move in the opposite main direction, which causes their velocities to have opposite signs. Adding these directly would result in the contributions of the two species canceling each other out. To address this, the velocity of each pedestrian is adjusted by multiplying it with the movement factor \\m\\, which ensures consistent directionality in the calculations. \\ v^S(t) = \sum\_{i \in S} m \cdot v^\text{line}\_i(t).\\ The total speed across the measurement line combines the contributions from both species: \\ v^\text{line}(t) = v^{\mathrm{I}}(t) + v^{\mathrm{II}}(t).\\

## Allowing for Negative Velocities

This approach accommodates negative velocities within each species. Negative velocities may occur when a pedestrian:

- Stands still but wobbles their head, resulting in small velocity fluctuations.
- Crosses the measurement line multiple times, moving in both directions.

By accounting for such cases, this method ensures comprehensive and robust measurements of pedestrian movement.

```text
from pedpy.methods.speed_calculator import compute_line_speed
speeds = {}
for name in trajectories:
speeds[name] = compute_line_speed(
individual_voronoi_polygons=individual_cutoffs[name],
measurement_line=measurement_lines[name],
individual_speed=individual_speeds[name],
species=species[name],
)
```

![](_images/c1a71e50ce3b68714e91e3d61ab9246b27ed56bce5dd598df24308f96da1addb.png)

## Compute Line Density

The density along the measurement line is calculated based on the densities of the Voronoi cells of pedestrians, weighted by their proportional contribution to the line. The density for each species considers only the pedestrians belonging to that species. \\ \rho^S(t) = \sum\_{i \in S} \frac{1}{A_i(t)} \cdot \frac{w_i(t)}{w}.\\ Here:

- \\A_i(t)\\: The area of pedestrian \\i\\’s Voronoi cell.
- \\\frac{w_i(t)}{w}\\​: The fraction of the measurement line intersected by the Voronoi cell of pedestrian \\i\\.

The total density is obtained by combining the contributions from both Species 1 and 2: \\ \rho^\text{line}(t) = \rho^{\mathrm{I}}(t) + \rho^{\mathrm{II}}(t)\\

```text
from pedpy.methods.density_calculator import compute_line_density
densities = {}
for name in trajectories:
densities[name] = compute_line_density(
individual_voronoi_polygons=individual_cutoffs[name],
measurement_line=measurement_lines[name],
species=species[name],
)
```

![](_images/2119c875bf5b09facf858c1fc98ce39dbc1415a2efc706ec0bfaa492d86e222c.png)

## Compute Line Flow

The calculation of flow is based on the flow equation: \\ J = \rho \cdot v \cdot w \\ To compute the flow, both the velocity orthogonal to the measurement line and the density are considered. Each species only accounts for the pedestrians representing that species. To handle the negative velocities of Species 2, the movement factor \\m\\ is applied. The flow for a species \\S\\ is calculated as: \\ j^S(t) = \sum\_{i \in S} m_i \cdot v_i(t) \cdot n\_{l} \cdot \frac{1}{A_i(t)} \cdot \frac{w_i(t)}{w} \\

### Explanation of Symbols

- \\j\\: The flow
- \\S\\: The species for which the flow is calculated
- \\i\\: A pedestrian belonging to species \\S\\
- \\m_i\\: The movement factor for pedestrian \\i\\, determined during species assignment
- \\v_i(t)\\: The velocity of pedestrian \\i\\ at time \\t\\
- \\n\_{l}\\: The orthogonal vector of the measurement line \\l\\
- \\A_i(t)\\: The area of the Voronoi cell for pedestrian \\i\\
- \\w_i(t)\\: The length of the measurement line intersected by the Voronoi cell of pedestrian \\i\\
- \\w\\: The total length of the measurement line

The total flow across the measurement line is obtained by combining the contributions from both species: \\ j^\text{line}(t) = j^{\mathrm{I}}(t) + j^{\mathrm{II}}(t) \\

```text
from pedpy.methods.flow_calculator import compute_line_flow
flows = {}
for name in trajectories:
flows[name] = compute_line_flow(
individual_voronoi_polygons=individual_cutoffs[name],
measurement_line=measurement_lines[name],
species=species[name],
individual_speed=individual_speeds[name],
)
```

![](_images/52c5781eac4472911baca482b0bdc467008dca8de35486f478726e16fc6c91bc.png)

## Excluding Data from the Start and End Phases

Upon closer examination of the trajectory data from the first unidirectional experiment, it becomes evident that not all the data collected are meaningful for analysis. This is due to the way the experiment was conducted. Toward the end of the experiment, participants were instructed to remain stationary. Consequently, although the data are technically usable, it may not contribute meaningfully to further analysis. When analyzing on your own it is recommended to exclude data that lack substantive relevance. ![](_images/b242eaa2d276ab46770357bb115d93cac7bd995d9c3fa01bf13256d2dde7e95f.png) In the plots above you can see the trajectories of the first unidirectional experiment as well as the line speed, line density and line flow for said experiment. In between the red lines the measured values will be used for analysis. The additional data outside the red lines is removed for further analysis.

## Creating a Fundamental Diagram

With the calculations complete, we can now generate a fundamental diagram. For this, we will use precomputed data from 10 unidirectional and 10 bidirectional experiments, all conducted under the same experimental setup as described earlier.

```text
import pickle
with open("demo-data/uni-directional/unidirectional_data.pkl", "rb") as file:
loaded_dictionaries = pickle.load(file)
line_densities_uni = loaded_dictionaries["line_densities_uni"]
line_speeds_uni = loaded_dictionaries["line_speeds_uni"]
with open("demo-data/bi-directional/bidirectional_data.pkl", "rb") as file:
loaded_dictionaries = pickle.load(file)
line_densities_bi = loaded_dictionaries["line_densities_bi"]
line_speeds_bi = loaded_dictionaries["line_speeds_bi"]
```

The fundamental diagram can now be created using the line speed and line density. ![](_images/6815e0dae84d58e025cde94d5f405c46de83a9d879b64f3eb472b493dce839df.png)
