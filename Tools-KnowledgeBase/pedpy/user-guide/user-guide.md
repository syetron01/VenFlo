# User Guide

This user guide will showcase the capabilities of PedPy. By following this guide you will learn how to set up your analysis and compute different metrics from the movement data. This guide is designed as a [Jupyter notebook](https://jupyter.org/) where the individual cells can be executed in the given order, for trying it yourself you can copy the individual cells in a Python script and run it, or download the notebook [`here`](_downloads/afffecab9712941ff44ce9997115f46f/user_guide.ipynb) it directly and run it locally. If you use PedPy in your work, please cite it using the following information from zenodo: [![](https://zenodo.org/badge/DOI/10.5281/zenodo.7386931.svg)](https://doi.org/10.5281/zenodo.7386931) This is a bottleneck experiment conducted at the University of Wuppertal in 2018. You can see the basic setup of the experiment in the picture below: [![](_images/040_c_56_h-.png)](_images/040_c_56_h-.png) The data for this experiment is available [`here`](_downloads/46bd9974e8e21d7ef412fec395a358d3/040_c_56_h-.txt), which belongs to this [experimental series](https://doi.org/10.34735/ped.2018.1) and is part of the publication [“Crowds in front of bottlenecks at entrances from the perspective of physics and social psychology”](https://doi.org/10.1098/rsif.2019.0871).

## Analysis set-up

The first step we will take, is to set up the analysis environment, this means define the areas where pedestrians can walk and put existing obstacles in it. Also, we will define which areas are of interest for the later analysis.

### Walkable area

In the beginning we will define the [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") in which the pedestrian can move. For the used bottleneck experiment was conducted in the following set up: [![](_images/experimental_setup.png)](_images/experimental_setup.png) The run handled in this user guide had a bottleneck width of 0.5m and w=5.6m. Below is the code for creating such a [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea"):

```text
from pedpy import WalkableArea
walkable_area = WalkableArea(
# complete area
[
(3.5, -2),
(3.5, 8),
(-3.5, 8),
(-3.5, -2),
],
obstacles=[
# left barrier
[
(-0.7, -1.1),
(-0.25, -1.1),
(-0.25, -0.15),
(-0.4, 0.0),
(-2.8, 0.0),
(-2.8, 6.7),
(-3.05, 6.7),
(-3.05, -0.3),
(-0.7, -0.3),
(-0.7, -1.0),
],
# right barrier
[
(0.25, -1.1),
(0.7, -1.1),
(0.7, -0.3),
(3.05, -0.3),
(3.05, 6.7),
(2.8, 6.7),
(2.8, 0.0),
(0.4, 0.0),
(0.25, -0.15),
(0.25, -1.1),
],
],
)
```

![](_images/2f9d589f1ad184466d1c7fb83b76a7dc62f31e28ab922658dd8f4015ce4fffa0.png)

### Prepare measurement details

After we defined where the pedestrians can move, we now need to define in which regions we want to analyze in more details. This regions can either be a specific line, an area, or the whole [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea"). In case of this bottleneck the most interesting area is a little bit in front of the bottleneck (here 0.5m) and the line at the beginning of the bottleneck. The area is slightly in front of the bottleneck as here the highest density occur. In PedPy such areas are called [`MeasurementArea`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") and the lines [`MeasurementLine`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine"). Below you can see how to define these:

```text
from pedpy import MeasurementArea, MeasurementLine
measurement_area = MeasurementArea([(-0.4, 0.5), (0.4, 0.5), (0.4, 1.3), (-0.4, 1.3)])
measurement_line = MeasurementLine([(0.4, 0), (-0.4, 0)])
```

The corresponding measurement setup looks like: ![](_images/2398bf2135e20793aee321226db8a5a151423a5c10fde0060dce5109e66c7110.png)

### Importing pedestrian movement data

The pedestrian movement data in PedPy is called [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData"). PedPy works with [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") which can be created from an import function for specific data files alternatively from a [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") with the following columns:

- “id”: unique numeric identifier for each person
- “frame”: index of video frame where the positions were extracted
- “x”, “y”: position of the person (in meter)

#### Loading from Pandas DataFrame

To construct the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") from a [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") you also need to provide the frame rate at which the data was recorded. If you have both the construction of the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") can be done with:

```text
from pedpy import TrajectoryData
data = pd.DataFrame(
[[0, 1, 0, 0]],
columns=["id", "frame", "x", "y"],
)
trajectory_data = TrajectoryData(data=data, frame_rate=25.0)
```

Alternatively, the data can be also loaded from any file format that is supported by Pandas, see the [documentation](https://pandas.pydata.org/pandas-docs/version/2.0/user_guide/io.html) for more details.

#### Loading from text trajectory files

Pedpy can load trajectories, if they are stored as the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") provided in the [Jülich Data Archive](https://ped.fz-juelich.de/da/doku.php) directly. If you have text files in same format, you can load them in the same way too:

- values are separated by any whitespace, e.g., space, tab
- file has at least 4 columns in the following order: “id”, “frame”, “x”, “y”
- file may contain comment lines with `#` at in the beginning

For meaningful analysis (and loading of the trajectory file) you also need

- unit of the trajectory (m or cm)
- frame rate

For recent trajectory they are encoded in the header of the file, for older you may need to lead the documentation and provide the information in the loading process. Examples: With frame rate, but no unit

```text
# description: UNI_CORR_500_01
# framerate: 25.00
#geometry: geometry.xml
# PersID	Frame	X	Y	Z
1	98	4.6012	1.8909	1.7600
1	99	4.5359	1.8976	1.7600
1	100	4.4470	1.9304	1.7600
...
```

No header at all:

```text
1 27 164.834 780.844 168.937
1 28 164.835 771.893 168.937
1 29 163.736 762.665 168.937
1 30 161.967 753.088 168.937
...
```

If your data is structured in a different way please take a look at the next section. Since the data we want to analyze is from the data archive, we can directly load the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") with PedPy:

```text
from pedpy import TrajectoryUnit, load_trajectory
traj = load_trajectory(
trajectory_file=pathlib.Path("demo-data/bottleneck/040_c_56_h-.txt"),
default_unit=TrajectoryUnit.METER,  # needs to be provided as it not defined in the file
# default_frame_rate=25., # can be ignored here as the frame rate is defined in the file
)
```

The loaded [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") look like: ![](_images/9688d81c165427ae0d553ec797b69b53eee579926bfb505c2a1c29df823c3634.png)

#### Loading from hdf5 trajectory files

For some experiments the [Jülich Data Archive](https://ped.fz-juelich.de/da/doku.php) also provides [HDF5](https://www.hdfgroup.org/HDF5) trajectory files, with a structure described [here](https://ped.fz-juelich.de/da/doku.php?id=info). These data are from a different experiment, and are only used to demonstrate how to load HDF5 files, it can be downloaded [`here`](_downloads/c3b606734db13a552601e3c1f4a05c04/00_01a.h5). To make the data usable for PedPy use:

```text
import pathlib
from pedpy import (
TrajectoryData,
load_trajectory_from_ped_data_archive_hdf5,
load_walkable_area_from_ped_data_archive_hdf5,
)
h5_file = pathlib.Path("demo-data/single_file/00_01a.h5")
traj_h5 = load_trajectory_from_ped_data_archive_hdf5(trajectory_file=h5_file)
walkable_area_h5 = load_walkable_area_from_ped_data_archive_hdf5(trajectory_file=h5_file)
```

![](_images/4f1f9904fa8addb057220c8e197aabf39884297ccf0ebbd83b6d94fba916a3d4.png)

#### Loading from Viswalk trajectory files

It is also possible to load trajectory files from [Viswalk](https://www.ptvgroup.com/en/products/pedestrian-simulation-software-ptv-viswalk) directly into PedPy. The expected format is a CSV file with `;` as delimiter, and it should contain at least the following columns: `NO`, `SIMSEC`, `COORDCENTX`, `COORDCENTY`. Comment lines may start with a `*` and will be ignored. Important Currently only Viswalk trajectory files, which use the simulation time (`SIMSEC`) are supported. To make the data usable for PedPy use:

```text
import pathlib
from pedpy import (
TrajectoryData,
load_trajectory_from_viswalk,
)
viswalk_file = pathlib.Path("demo-data/viswalk/example.pp")
traj_viswalk = load_trajectory_from_viswalk(trajectory_file=viswalk_file)
```

![](_images/d67bbd2bb411eefc3e230453b51160e49cd9b92b73872ca29b65f30576b882ca.png)

#### Loading from Vadere trajectory files

It is also possible to load trajectory files from [Vadere](https://www.vadere.org/) directly into PedPy. The expected format is a CSV file with space character as delimiter, and it should contain at least the following columns: `pedestrianId`, `simTime`, `startX`, `startY`. Comment lines may start with a `#` and will be ignored. To make the data usable for PedPy use:

```text
import pathlib
from pedpy import (
TrajectoryData,
load_trajectory_from_vadere,
load_walkable_area_from_vadere_scenario,
)
vadere_traj_file = pathlib.Path("demo-data/vadere/bottleneck/vadere_postvis.traj")
vadere_scenario_file = pathlib.Path("demo-data/vadere/bottleneck/vadere_bottleneck.scenario")
traj_vadere = load_trajectory_from_vadere(trajectory_file=vadere_traj_file, frame_rate=24.0)
vadere_walkable_area = load_walkable_area_from_vadere_scenario(vadere_scenario_file=vadere_scenario_file, margin=1e-3)
```

![](_images/efbe24e66efdb42791f329d5051a65ee339b6fad03f68d9fbe3b548f34140b31.png)

#### Loading from Pathfinder trajectory files

[Pathfinder](https://www.thunderheadeng.com/pathfinder/) produces trajectory data in two formats: csv and json. Both formats are supported by PedPy using the following calls:

```text
import pathlib
from pedpy import (
load_trajectory_from_pathfinder_csv,
load_trajectory_from_pathfinder_json,
)
traj_pathfinder_csv = load_trajectory_from_pathfinder_csv(
trajectory_file=pathlib.Path("demo-data/pathfinder/pathfinder.csv")
)
traj_pathfinder_json = load_trajectory_from_pathfinder_json(
trajectory_file=pathlib.Path("demo-data/pathfinder/pathfinder.json")
)
```

![](_images/1a7193f31a8b915d305c67a7a0c01b5ac83860013046c2bf0adb5f960065fe94.png)

#### Loading from Crowd:it trajectory files

[Crowd:it](https://www.accu-rate.de/en/software/crowdit/) generates a trajectory file and a geometry file. PedPy reads both out of the box as follows:

```text
import pathlib
from pedpy import load_trajectory_from_crowdit, load_walkable_area_from_crowdit
traj_crowdit = load_trajectory_from_crowdit(trajectory_file=pathlib.Path("demo-data/crowdit/crowdit.csv.gz"))
geometry_crowdit = load_walkable_area_from_crowdit(geometry_file=pathlib.Path("demo-data/crowdit/crowdit.floor"))
```

![](_images/5f0da7f4fa293e0a2a255212cf028df5086c283f8d82e53add7ef9efca076ccd.png)

#### Loading from JuPedSim trajectory files

[JuPedSim](https://jupedsim.org) produces trajectory data in SQLite format containing the trajectories as well as the geometry data in WKT format. PedPy supports both natively:

```text
from pedpy import (
load_trajectory_from_jupedsim_sqlite,
load_walkable_area_from_jupedsim_sqlite,
)
traj_jupedsim = load_trajectory_from_jupedsim_sqlite(
trajectory_file=pathlib.Path("demo-data/jupedsim/trajectories.sqlite")
)
geometry_jupedsim = load_walkable_area_from_jupedsim_sqlite(
trajectory_file=pathlib.Path("demo-data/jupedsim/trajectories.sqlite")
)
```

![](_images/e2269da402df6e5a15dd4e782d816770fbe564fbfd81151134f3b13f2ba9df1c.png)

### Plot setup

For a better overview of our created measurement setup, see the plot below: ![](_images/e8402490ee4ce8dcf7f951b65eed2b743b6ca129ddb45aa557b19c93d3765fab.png)

### Validate that trajectory is completely inside the walkable area.

An important step before starting the analysis is to verify that all trajectories lie within the constructed [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea"). Otherwise, you might get errors. PedPy provides a function to test your trajectories, and offers also a function to get all invalid trajectories:

```text
from pedpy import get_invalid_trajectory, is_trajectory_valid
print(f"Trajectory is valid: {is_trajectory_valid(traj_data=traj, walkable_area=walkable_area)}")
get_invalid_trajectory(traj_data=traj, walkable_area=walkable_area)
```

```text
Trajectory is valid: True
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|     | id  | frame | x   | y   | point |
|-----|-----|-------|-----|-----|-------|

For demonstration purposes, wrongly place the obstacle s.th. some pedestrian walk through it! We now create a faulty geometry, s.th. you can see how the result would like. Therefore, the right obstacle will be moved a bit towards the center of the bottlneck: ![](_images/c4d612ac00f080a9b0b6deeaaeb5c980d4113e525a6adf385f76ade5b5af2e84.png) If you get any invalid trajectories, you should check whether you constructed your [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") correctly. In some cases you will get such errors when you have head trajectories, and the pedestrian lean over the obstacles. Then you need to prepare your data before you can start your analysis.

```text
from pedpy import get_invalid_trajectory, is_trajectory_valid
print(f"Trajectory is valid: {is_trajectory_valid(traj_data=traj, walkable_area=walkable_area_faulty)}")
get_invalid_trajectory(traj_data=traj, walkable_area=walkable_area_faulty)
```

```text
Trajectory is valid: False
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|       | id  | frame | x      | y       | point                  |
|-------|-----|-------|--------|---------|------------------------|
| 2653  | 4   | 642   | 0.1683 | -0.1333 | POINT (0.1683 -0.1333) |
| 2654  | 4   | 643   | 0.1708 | -0.1462 | POINT (0.1708 -0.1462) |
| 2655  | 4   | 644   | 0.1727 | -0.1592 | POINT (0.1727 -0.1592) |
| 2656  | 4   | 645   | 0.1658 | -0.1622 | POINT (0.1658 -0.1622) |
| 2657  | 4   | 646   | 0.1586 | -0.1626 | POINT (0.1586 -0.1626) |
| ...   | ... | ...   | ...    | ...     | ...                    |
| 36685 | 49  | 1253  | 0.1545 | -0.9367 | POINT (0.1545 -0.9367) |
| 36686 | 49  | 1254  | 0.1554 | -0.9680 | POINT (0.1554 -0.968)  |
| 36687 | 49  | 1255  | 0.1581 | -1.0000 | POINT (0.1581 -1)      |
| 36688 | 49  | 1256  | 0.1622 | -1.0331 | POINT (0.1622 -1.0331) |
| 36689 | 49  | 1257  | 0.1693 | -1.0671 | POINT (0.1693 -1.0671) |

103 rows × 5 columns

## Preprocessing

### Trajectory Projector

When working with head trajectories, participants may occasionally lean over obstacles. As a result, their trajectories can leave the walkable area for some frames, and this data cannot be processed by PedPy. To address this, there is a function that moves trajectory points that lay inside a wall or too close to it. The distance that should remain between the point and the wall afterwards is calculated by linear interpolation. The new distance lies within the interval between min_distance and max_distance: \\ d' = (d-b)\*{(e-s) \over (e-b)}+s \\

- d’ is the new distance to the wall
- d is the original distance to the wall
- b corresponds to back_distance
- s corresponds to min_distance
- e corresponds to max_distance

[![](_images/parameters_preprocessing.png)](_images/parameters_preprocessing.png) If a point lies inside the geometry or too close to it, it will be pushed outward. The distance interval for these points starts at back_distance, which must be negative because it represents the maximum depth inside the wall, and ends at max_distance. Points located deeper inside an obstacle are assigned a smaller new distance than points located near the boundary of the interval. For example, a point, which lays deep inside an obstacle will receive a new distance close to min_distance, which represents the minimum possible value for new_distance. A point that is already outside the obstacle but needs to be adjusted for smoother results will also receive a new distance, but this value will be only slightly larger than its original distance. It is essential that max_distance is larger than min_distance, and that back_distance is negative. Depending on the geometry and the parameter values, it can also be beneficial to buffer the geometry beforehand to create thicker walls. If the walls are too thin, the function may accidentally move a point to the wrong side. The function returns a pedpy.TrajectoryData, either the corrected version of the trajectory or the original trajectory, if the original trajectory was valid.

```text
from pedpy import correct_invalid_trajectories
valid_trajectory = correct_invalid_trajectories(
trajectory_data=traj,
walkable_area=walkable_area,
min_distance_obst=0.01,
max_distance_obst=0.05,
back_distance_obst=-0.5,
)
```

## Analysis

Now that we set up the analysis environment, we can start with the real analysis. PedPy provides different methods to obtain multiple metric from the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData"):

- Density
- Speed
- Flow
- Neighborhood
- Distance/Time to entrance
- Profiles

### Density

Density is a fundamental metric in pedestrian dynamics. As it indicated how much space is accessible to each pedestrian within a specific area. High density can lead to reduced walking speeds, increased congestion, and even potential safety hazards.

#### Classic density

The classic approach to calculate the density \\\rho\_{classic}(t)\\ at a time \\t\\, is to count the number of pedestrians (\\N(t)\\) inside a specific space (\\M\\) and divide it by the area of that space (\\A(M)\\). \\ \rho\_{classic}(t) = {N(t) \over A(M)} \\ In PedPy this can be computed with:

```text
from pedpy import compute_classic_density
classic_density = compute_classic_density(traj_data=traj, measurement_area=measurement_area)
```

The resulting time-series can be seen below: ![](_images/4e0faac05ef822f7ca5f3ec4d21b2cd26d7adeaf1f49ca1373737c24ba9958de.png) Note For all functions that plot time series, it is also possible to plot the time in seconds on the x-axis instead of the frame. You can choose this option with the keyword argument x_axis. Then, a framerate needs to be defined as well like in the following example:

```text
import matplotlib.pyplot as plt
from pedpy import plot_density
plot_density(
density=classic_density,
title="Classic density",
x_axis="time",
framerate=traj.frame_rate,
)
plt.show()
```

![](_images/bdf951f5d5f7dc86fd91bafc251db7f4822d8dc40ab524475b6aac2849db100a.png)

#### Voronoi density

Another approach for calculating the density is to compute the [Voronoi tesselation](https://en.wikipedia.org/wiki/Voronoi_diagram) of the pedestrians positions at a given time \\t\\, the resulting Voronoi polygons (\\V\\) directly relate to the individual’s density. For a pedestrian \\i\\ the individual density is defined as: \\ \rho_i(t) = {1 \over A(V_i(t))} \\

##### Compute individual Voronoi Polygons

The first step for computing the Voronoi density, is to compute the individual’s Voronoi polygon. As these polygons may become infinite for pedestrians at the edge of the crowd, these polygons are restricted by the [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea"). This cutting at the boundaries can lead to split Voronoi polygons. For each of the split polygons it is checked, in which the pedestrian is located. This polygon then is assigned. Important As these Voronoi polygons work on the Euclidean distance, some unexpected artifacts may occur on non-convex [`walkable areas`](api/data.html#geometry.WalkableArea "geometry.WalkableArea"). Please keep that in mind! How that may look like, you can see in the plots later in this guide.

###### Without cut-off

The computation of the individual polygons can be done from the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") and [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") with:

```text
from pedpy import compute_individual_voronoi_polygons
individual = compute_individual_voronoi_polygons(traj_data=traj, walkable_area=walkable_area)
```

###### With cut-off

When having a large [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") or widely spread pedestrians the Voronoi polygons may become quite large. In PedPy it is possible to restrict the size of the computed Polygons. This can be done by defining a `cut off`, which is essentially an approximated circle which gives the maximum extension of a single Voronoi polygon. For the creation of the `cut off`, we need to define how accurate we want to approximate the circle, the differences can be seen below: ![](_images/voronoi_cutoff_differences.svg) Now, with that `cut off` the computation of the individual polygons becomes:

```text
from pedpy import Cutoff, compute_individual_voronoi_polygons
individual_cutoff = compute_individual_voronoi_polygons(
traj_data=traj,
walkable_area=walkable_area,
cut_off=Cutoff(radius=1.0, quad_segments=3),
)
```

###### Comparison

To get a better impression what the differences between the Voronoi polygons with and without the `cut off` are, take a look at the plot below: ![](_images/af02b1c257b4faf2f8b84598286f3534cde959e6e1af8e6ff8f1a671a085e797.png)

##### Compute actual Voronoi density

From these individual data we can now compute the Voronoi density \\\rho\_{voronoi}(t)\\ in the known [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") (\\M\\): \\ \rho\_{voronoi}(t) = { \int\int \rho\_{xy}(t) dxdy \over A(M)}, \\ where \\\rho\_{xy}(t) = 1 / A(V_i(t))\\ is the individual density of each pedestrian, whose \\V_i(t) \cap M\\ and \\A(M)\\ the area of the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea").

###### Without cut-off

First, we compute the Voronoi density in the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") without a `cut off`:

```text
from pedpy import compute_voronoi_density
density_voronoi, intersecting = compute_voronoi_density(
individual_voronoi_data=individual, measurement_area=measurement_area
)
```

![](_images/8d3d61aa9aad3de71b4ffec4904e39e55b9bc2c0f78e20c9659669d12bf3a77d.png)

###### With cut-off

Second, we compute it now from the individual `cut off` Voronoi polygons:

```text
from pedpy import compute_voronoi_density
density_voronoi_cutoff, intersecting_cutoff = compute_voronoi_density(
individual_voronoi_data=individual_cutoff, measurement_area=measurement_area
)
```

![](_images/de585c73dd051b8e627f382e8f43dd477de1ba4aadd2c1a3cc3ad9ae2f00ba18.png)

#### Comparison

Now we have obtained the mean density inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") with different methods. To compare the results take a look at the following plot:

```text
import matplotlib.pyplot as plt
from pedpy import PEDPY_BLUE, PEDPY_GREY, PEDPY_ORANGE, plot_density
fig = plt.figure()
plot_density(
density=classic_density,
label="classic",
color=PEDPY_BLUE,
)
plot_density(
density=density_voronoi,
label="voronoi",
color=PEDPY_ORANGE,
)
plot_density(
density=density_voronoi_cutoff,
label="voronoi with cutoff",
color=PEDPY_GREY,
)
plt.grid()
plt.legend()
plt.show()
```

![](_images/a8e64a084d530b9e132fb0e3038c3454f0e2b759da7c44161dced706e20a0239.png)

#### Passing density (individual)

Another option to compute the individual density, is the passing density. For the computation it needs a [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine") and the distance to a second “virtual” [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine") which form a “virtual” [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") (\\M\\). [![](_images/passing_area_from_lines.svg)](_images/passing_area_from_lines.svg) For each pedestrians now the frames when they enter and leave the virtual [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") is computed. In this frame interval they have to be inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") continuously. They also need to enter and leave the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") via different [`measurement lines`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine"). If leaving the area between the two lines, crossing the same line twice they will be ignored. For a better understanding, see the image below, where red parts of the trajectories are the detected ones inside the area. These frame intervals will be returned. [![](_images/frames_in_area.svg)](_images/frames_in_area.svg) In this our example, we want to measure from the entrance of the bottleneck (top line) 1m towards the exit of the bottleneck (bottom line). The set-up is shown below: ![](_images/0468e5df0eaebaacf8974cda02eec1a77c8040bab21915ff30cb8ac5145b52f3.png) The passing density for each pedestrian, \\\rho\_{passing}(i)\\, represents the average number of pedestrians present in the same [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") \\M\\ during the same time interval (\\\[t\_{in}(i), t\_{out}(i)\]\\) as pedestrian \\i\\, divided by the area of that [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") \\A(M)\\. The computation is expressed as: \\ \rho\_{passing}(i) = {1 \over {t\_{out}(i) - t\_{in}(i)}} \int\_{t\_{in}(i)}^{t\_{out}(i)} \frac{N(t)}{A(M)} \\ dt \\ where:

- \\t\_{in}(i) = f\_{in}(i) / fps\\ is the time when pedestrian \\i\\ crosses the first line,
- \\t\_{out}(i) = f\_{out}(i) / fps\\ is the time when they cross the second line,
- \\f\_{in}(i)\\ and \\f\_{out}(i)\\ are the respective frame indices for crossing the first and second lines, and
- \\fps\\ is the frame rate of the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData").

To compute the passing density inside the bottleneck, the formula can be applied with the appropriate measurement area and time intervals:

```text
from pedpy import compute_frame_range_in_area, compute_passing_density
frames_in_area, used_area = compute_frame_range_in_area(traj_data=traj, measurement_line=measurement_line, width=1.0)
passing_density = compute_passing_density(density_per_frame=classic_density, frames=frames_in_area)
```

This provides a single density value for each pedestrian. The following plot illustrates how individual densities are distributed within the bottleneck: ![](_images/8ae1fd53794281b845b2defff94ed4e61d2acdc43fb96059b5cdac762886278f.png)

#### Line Density

Similar to the Voronoi density within a measurement area, the line density \\\rho\_{line}\\ can be employed to determine the density at a measurement line \\l\\. In this approach, pedestrian densities are weighted based on the proportion of the total length of the line \\w\\ relative to the length of the intersection between the line and the Voronoi cell \\w_i(t)\\. The line density is mathematically defined as: \\ \rho\_\text{line}(t) = \sum\_{{i \\\|\\ V_i(t) \cap l \neq \emptyset}} \frac{1}{A_i(t)} \cdot \frac{w_i(t)}{w}, \\ where:

- \\A_i(t)\\ is the area of the Voronoi cell \\V_i(t)\\ for pedestrian \\i\\ at time \\t\\,
- \\w_i(t)\\ is the length of the intersection between the Voronoi cell \\V_i(t)\\ and the measurement line \\l\\, and
- \\w\\ is the total length of the measurement line \\l\\.

The line density can also be applied in scenarios where pedestrians approach the line from both sides. This allows for the analysis of data corresponding to different “species” of pedestrians (e.g., different directional flows or groups). However, in this example, only one species is considered, as the line is approached from a single side. For further details, refer to [this](fundamental_diagram_at_measurement_line.html) Notebook.

```text
from pedpy import compute_line_density, compute_species
species = compute_species(
trajectory_data=traj,
individual_voronoi_polygons=individual_cutoff,
frame_step=int(traj.frame_rate),
measurement_line=measurement_line,
)
line_density = compute_line_density(
individual_voronoi_polygons=individual_cutoff,
measurement_line=measurement_line,
species=species,
)
```

```text
line_density
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|      | frame | p_sp+1 | p_sp-1   | density  |
|------|-------|--------|----------|----------|
| 1650 | 1650  | NaN    | 0.147670 | 0.147670 |
| 1649 | 1649  | NaN    | 0.339463 | 0.339463 |
| 1648 | 1648  | NaN    | 0.475609 | 0.475609 |
| 1647 | 1647  | NaN    | 0.489379 | 0.489379 |
| 1646 | 1646  | NaN    | 0.496169 | 0.496169 |
| ...  | ...   | ...    | ...      | ...      |
| 4    | 4     | NaN    | 2.156044 | 2.156044 |
| 3    | 3     | NaN    | 2.133895 | 2.133895 |
| 2    | 2     | NaN    | 2.113097 | 2.113097 |
| 1    | 1     | NaN    | 2.107298 | 2.107298 |
| 0    | 0     | NaN    | 2.085977 | 2.085977 |

1651 rows × 4 columns

```text
from pedpy import plot_density_at_line
plot_density_at_line(density_at_line=line_density, title="Density at measurement line")
plt.show()
```

![](_images/8af528e739b2684336267c4e202432aa81f2217e546666c870e8caadd0550b3e.png)

### Speed

A further important measure in pedestrian dynamics is the speed of the pedestrians. Low speeds can indicate congestions or other obstructions in the flow of the crowd.

#### Individual speed

For computing the individuals speed at a specific frame \\v_i(t)\\, a specific frame step (\\n\\) is needed. Together with the frame rate of the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") \\fps\\ the time frame \\\Delta t\\ for computing the speed becomes: \\ \Delta t = 2 n / fps \\ This time step describes how many frames before and after the current position \\X\_{current}\\ are used to compute the movement. These positions are called \\X\_{future}\\, \\X\_{past}\\, respectively. [![](_images/speed_both.svg)](_images/speed_both.svg) First computing the displacement between these positions \\\bar{X}\\. This then can be used to compute the speed with: \\\begin{split} \begin{aligned} \bar{X} &= X\_{future} - X\_{past} \\ v_i(t) &= \frac{\bar{X}}{\Delta t} \end{aligned} \end{split}\\ When getting closer to the start, or end of the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData"), it is not possible to use the full range of the frame interval for computing the speed. For these cases PedPy offers three different methods to compute the speed:

1.  exclude these parts
2.  adaptively shrink the window in which the speed is computed
3.  switch to one-sided window

##### Exclude border

When not enough frames available to compute the speed at the borders, for these parts no speed can be computed and they are ignored.

```text
from pedpy import SpeedCalculation, compute_individual_speed
frame_step = 25
individual_speed_exclude = compute_individual_speed(
traj_data=traj,
frame_step=frame_step,
compute_velocity=True,
speed_calculation=SpeedCalculation.BORDER_EXCLUDE,
)
```

![](_images/afb260cf6aa85d0cfa263d3bac49d5fa8a7b71d6d6f60b45884c2ef0955e90c9.png)

##### Adaptive border window

In the adaptive approach, it is checked how many frames \\n\\ are available to from \\X\_{current}\\ to the end of the trajectory. This number is then used on both sides to create a smaller symmetric window, which yields \\X\_{past}\\ and \\X\_{future}\\. Now with the same principles as before the individual speed \\v_i(t)\\ can be computed. [![](_images/speed_border_adaptive_future.svg)](_images/speed_border_adaptive_future.svg) [![](_images/speed_border_adaptive_past.svg)](_images/speed_border_adaptive_past.svg) Important As the time interval gets smaller to the ends of the individual trajectories, the oscillations in the speed increase here.

```text
from pedpy import SpeedCalculation, compute_individual_speed
individual_speed_adaptive = compute_individual_speed(
traj_data=traj,
frame_step=frame_step,
compute_velocity=True,
speed_calculation=SpeedCalculation.BORDER_ADAPTIVE,
)
```

![](_images/94c694b9811ece728465e27a8be56d56f5bd1f112e502ffdef8f226103f17062.png)

##### Single sided border window

In these cases, one of the end points to compute the movement becomes the current position \\X\_{current}\\. When getting too close to the start of the trajectory, the movement is computed from \\X\_{current}\\ to \\X\_{future}\\. In the other case the movement is from \\X\_{past}\\ to \\X\_{current}\\. \\ v_i(t) = {\|{X\_{future} - X\_{current}\|}\over{ \frac{1}{2} \Delta t}} \text{, or } v_i(t) = {\|{X\_{current} - X\_{past}\|}\over{ \frac{1}{2} \Delta t}} \\ [![](_images/speed_border_single_sided_future.svg)](_images/speed_border_single_sided_future.svg) [![](_images/speed_border_single_sided_past.svg)](_images/speed_border_single_sided_past.svg) Important As at the edges of the trajectories the time interval gets halved, there may occur some jumps computed speeds at this point.

```text
from pedpy import SpeedCalculation, compute_individual_speed
individual_speed_single_sided = compute_individual_speed(
traj_data=traj,
frame_step=frame_step,
compute_velocity=True,
speed_calculation=SpeedCalculation.BORDER_SINGLE_SIDED,
)
```

![](_images/084cb9bf77bb7bb202efafd4fcff6b317a17933433b3ba84273354c636e5785a.png)

##### Comparison

To demonstrate the differences in the computed speeds, take a look at the following plot:

```text
import matplotlib.pyplot as plt
from pedpy import PEDPY_GREEN, PEDPY_GREY, PEDPY_RED
fig, ax = plt.subplots(1, 3, gridspec_kw={"width_ratios": [2, 1, 1]}, sharey=True, figsize=(12, 5))
fig.suptitle("Comparison of the different speed calculations at the borders")
speed_exclude = individual_speed_exclude[individual_speed_exclude.id == ped_id]
speed_adaptive = individual_speed_adaptive[individual_speed_adaptive.id == ped_id]
speed_single_sided = individual_speed_single_sided[individual_speed_single_sided.id == ped_id]
plot_speed(
axes=ax[0],
speed=speed_single_sided,
color=PEDPY_GREY,
line_width=3,
label="single sided",
)
plot_speed(
axes=ax[0],
speed=speed_adaptive,
color=PEDPY_RED,
line_width=3,
label="adaptive",
)
plot_speed(
axes=ax[0],
speed=speed_exclude,
color=PEDPY_GREEN,
line_width=3,
label="excluded",
)
ax[0].legend()
plot_speed(
axes=ax[1],
speed=speed_single_sided[speed_single_sided.frame < speed_single_sided.frame.min() + 3 * frame_step],
color=PEDPY_GREY,
line_width=3,
)
plot_speed(
axes=ax[1],
speed=speed_adaptive[speed_adaptive.frame < speed_single_sided.frame.min() + 3 * frame_step],
color=PEDPY_RED,
line_width=3,
)
plot_speed(
axes=ax[1],
speed=speed_exclude[speed_exclude.frame < speed_single_sided.frame.min() + 3 * frame_step],
color=PEDPY_GREEN,
line_width=3,
)
plot_speed(
axes=ax[2],
speed=speed_single_sided[speed_single_sided.frame > speed_single_sided.frame.max() - 3 * frame_step],
color=PEDPY_GREY,
line_width=3,
)
plot_speed(
axes=ax[2],
speed=speed_adaptive[speed_adaptive.frame > speed_single_sided.frame.max() - 3 * frame_step],
color=PEDPY_RED,
line_width=3,
)
plot_speed(
axes=ax[2],
speed=speed_exclude[speed_exclude.frame > speed_single_sided.frame.max() - 3 * frame_step],
color=PEDPY_GREEN,
line_width=3,
)
plt.show()
```

![](_images/fa1e13c328be23269e2275b200f55b55097a6d5d2e8c7c6bea1c9ae2b280dcf2.png)

##### Individual speed in specific movement direction

It is also possible to compute the individual speed in a specific direction \\d\\, for this the movement \\\bar{X}\\ is projected onto the desired movement direction. \\\bar{X}\\ and \\\Delta t\\ are computed as described above. Hence, the speed then becomes: \\ v_i(t) = {{\|\boldsymbol{proj}\_d\\ \bar{X}\|} \over {\Delta t}} \\ [![](_images/speed_movement_direction.svg)](_images/speed_movement_direction.svg) Important When using a specific direction, the computed speed may become negative.

```text
individual_speed_direction = compute_individual_speed(
traj_data=traj,
frame_step=5,
movement_direction=np.array([0, -1]),
compute_velocity=True,
speed_calculation=SpeedCalculation.BORDER_SINGLE_SIDED,
)
```

![](_images/a275fe2f79ae02928165403b2a262b59685a9f2b8982051e179c146ae715659e.png)

#### Mean speed

Now, that we have computed the individual’s speed, we want to compute the mean speed in the already used [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") \\M\\ closely in front of the bottleneck. The mean speed is defined as \\ v\_{mean}(t) = {{1} \over {N}} \sum\_{i \in P_M} v_i(t), \\ where \\P_M\\ are all pedestrians inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea"), and \\N\\ the number of pedestrians inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") (\\\|P_M\|\\). Important The mean speed can only be computed when for each pedestrian inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") also a speed \\v_i(t)\\ is computed, when using the exclude or adaptive approach this might not be the case. Then some extra processing steps are needed, to avoid this use the single sided approach. This can be as follows with PedPy:

```text
from pedpy import compute_mean_speed_per_frame
mean_speed = compute_mean_speed_per_frame(
traj_data=traj,
measurement_area=measurement_area,
individual_speed=individual_speed_single_sided,
)
```

![](_images/cd49302632d10d892408350e4fbeb5a23675fca233103b58d79b4e1d3a3dc355.png) The same can be now computed, using the speed in a movement direction as basis:

```text
mean_speed_direction = compute_mean_speed_per_frame(
traj_data=traj,
measurement_area=measurement_area,
individual_speed=individual_speed_direction,
)
```

![](_images/8833ad34bb9af015b4bb45dfc761deedc71b747eeaf173cc7137899f8151e2d6.png)

#### Voronoi speed

A further approach to compute average speed \\v\_{voronoi}(t)\\ in an area by weighting the individuals speed by the size of their corresponding Voronoi polygon \\V_i\\ inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") \\M\\. The individuals speed are weighted by the proportion of their Voronoi cell \\V_i\\ and the intersection with the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") \\V_i \cap M\\. The Voronoi speed \\v\_{voronoi}(t)\\ is defined as \\ v\_{voronoi}(t) = { \int\int v\_{xy}(t) dxdy \over A(M)}, \\ where \\v\_{xy}(t) = v_i(t)\\ is the individual speed of each pedestrian, whose \\V_i(t) \cap M\\ and \\A(M)\\ the area of the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea"). [![](_images/voronoi_density.svg)](_images/voronoi_density.svg) Important The Voronoi speed can only be computed when for each pedestrian inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") also a speed \\v_i(t)\\ is computed, when using the exclude or adaptive approach this might not be the case. Then some extra processing steps are needed, to avoid this use the single sided approach. This can be done in PedPy with:

```text
from pedpy import compute_voronoi_speed
voronoi_speed = compute_voronoi_speed(
traj_data=traj,
individual_voronoi_intersection=intersecting,
individual_speed=individual_speed_single_sided,
measurement_area=measurement_area,
)
```

![](_images/5b542b071266364e4e143df7888e05409091d933e2e1fd92dd9663dd69157bb1.png) Analogously, this can be done with the speed in a specific direction with:

```text
voronoi_speed_direction = compute_voronoi_speed(
traj_data=traj,
individual_voronoi_intersection=intersecting,
individual_speed=individual_speed_direction,
measurement_area=measurement_area,
)
```

![](_images/2007653fb444ff8f97c148163c6222dae357fcc343d92651299aaed3ab3e5991.png)

#### Comparison mean speed vs Voronoi speed

We now computed the speed with different methods, this plot shows what the different results look like compared to each other: ![](_images/6d3625cf6d279b7deb17004d53d4f911b17f9a9ddea71d5efa339ff17c83c118.png)

#### Line speed

Similar to the Voronoi speed in a measuring area, the line speed can be used to determine the speed \\v\_{line}\\ at a measurement line \\l\\. The speeds of individuals are weighted based on the proportion of the total length of the line \\w\\ to the length of the intersection between the line and the Voronoi cell \\w_i(t)\\. The speed at the line is defined as: \$\\ v\_\text{line}(t) = \sum\_{i \| A_i(t) \cap l \neq \emptyset} v_i(t) \cdot n_l \cdot \frac{w_i(t)}{w} \\\$ The line speed only includes the speed orthogonal to the line. Therefore, the speed of the pedestrians is multiplied by the normal vector of the measuring line \\n_l\\. The line speed can also be used when pedestrians are approaching the line from both sides. In this case it is possible to analyze the data of both “species”. In this example, there will be only one species as the line is only approached from one side. For further details check out [this](fundamental_diagram_at_measurement_line.html) Notebook.

```text
from pedpy import compute_line_speed
line_speed = compute_line_speed(
individual_speed=individual_speed_single_sided,
species=species,
measurement_line=measurement_line,
individual_voronoi_polygons=individual_cutoff,
)
```

![](_images/a6251ba13ee286e1506ee3cfd21969fa564cbd822e6d432e7821cfdf879b79e7.png)

#### Passing speed (individual)

With the same principles as described in [passing density](#passing-density), the individual speeds \\v^i\_{passing}\\ is defined as \\ v^i\_{passing} = \frac{d}{t\_{out}-t\_{in}}, \\ where \\d\\ is the distance between the two [`measurement lines`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine"). In PedPy this can be done with:

```text
from pedpy import compute_frame_range_in_area, compute_passing_speed
passing_offset = 1.0
frames_in_area, _ = compute_frame_range_in_area(traj_data=traj, measurement_line=measurement_line, width=passing_offset)
passing_speed = compute_passing_speed(
frames_in_area=frames_in_area,
frame_rate=traj.frame_rate,
distance=passing_offset,
)
```

![](_images/7e15a1585b29887610f9494f2a928db03ba9440119e07a0c691beffca6dddad9.png)

### Flow

Another important metric, when analyzing pedestrian flows is the flow itself. It describes how many persons cross a line in a given time. From this potential bottlenecks or congestion can be derived.

#### N-t diagram at bottleneck

To get a first impression of the flow at the bottleneck we look at the N-t diagram, which shows how many pedestrian have crossed the [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine") at a specific time.

```text
from pedpy import compute_n_t
nt, crossing = compute_n_t(
traj_data=traj,
measurement_line=measurement_line,
)
```

![](_images/771d87ca15b04751af8c9113a5a3e0c7105f5ffe5a1e612a1402dd19ef593c9e.png)

#### Flow at measurement line

From the N-t data we then can compute the flow measured at a measurement line (inside the bottleneck). For the computation of the flow we look at frame intervals \\\Delta frame\\ in which the flow is computed. The first intervals starts, when the first person crossed the [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine"). The next interval always starts at the time when the last person in the previous frame interval crossed the line. [![](_images/flow.svg)](_images/flow.svg) In each of the time interval it is checked, if any person has crossed the line, if yes, a flow \\J\\ can be computed. From the first frame the line was crossed \\f^{\Delta frame}\_1\\, the last frame someone crossed the line \\f^{\Delta frame}\_N\\ the length of the frame interval \\\Delta f\\ can be computed: \\ \Delta f = f^{\Delta frame}\_N - f^{\Delta frame}\_1 \\ This directly together with the frame rate of the trajectory \\fps\\ gives the time interval \\\Delta t\\: \\ \Delta t = \Delta f / fps \\ Given the number of pedestrian crossing the line is given by \\N^{\Delta frame}\\, the flow \\J\\ becomes: \\ J = \frac{N^{\Delta frame}}{\Delta t} \\ [![](_images/flow_zoom.svg)](_images/flow_zoom.svg) At the same time also the mean speed of the pedestrian when crossing the line is given by: \\ v\_{crossing} = {1 \over N^{\Delta t} } \sum^{N^{\Delta t}}\_{i=1} v_i(t) \\ To compute the flow and mean speed when passing the line with PedPy use:

```text
from pedpy import compute_flow
delta_frame = 100
flow = compute_flow(
nt=nt,
crossing_frames=crossing,
individual_speed=individual_speed_single_sided,
delta_frame=delta_frame,
frame_rate=traj.frame_rate,
)
```

![](_images/f97667f160cd514a890c684ce3336084e208a8ee34fafbf722a302af47f83c4b.png)

### Acceleration

#### Individual acceleration

Compute the individual acceleration for each pedestrian. For computing the individuals’ acceleration at a specific frame \\a_i(t_k)\\, a specific frame step (\\n\\) is needed. Together with the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") \\fps\\ of the trajectory data \\fps\\ the time frame \\\Delta t\\ for computing the speed becomes: \\ \Delta t = 2 n / fps \\ This time step describes how many frames before and after the current position \\X(t_k)\\ are used to compute the movement. These positions are called \\X(t\_{k+n})\\, \\X(t\_{k-n})\\ respectively. In order to compute the acceleration at time \\t_k\\, we first calculate the displacements \\\bar{X}\\ around \\t\_{k+n}\\ and \\t\_{k-n}\\: \\ \bar{X}(t\_{k+n}) = X(t\_{k+2n}) - X(t\_{k}) \\ \\ \bar{X}(t\_{k-n}) = X(t\_{k}) - X(t\_{k-2n}) \\ The acceleration is then calculated from the difference of the displacements \\ \Delta\bar{X}(t_k) = \bar{X}(t\_{k+n}) - \bar{X}(t\_{k-n}) \\ divided by the square of the time interval \\\Delta t\\: \\ a_i(t_k) = \Delta\bar{X}(t_k) / \Delta t^{2} \\ When getting closer to the start, or end of the trajectory data, it is not possible to use the full range of the frame interval for computing the acceleration. For these cases PedPy offers a method to compute the acceleration: Exclude border: When not enough frames available to compute the speed at the borders, for these parts no acceleration can be computed and they are ignored. Use :code:`acceleration_calculation=AccelerationCalculation.BORDER_EXCLUDE`.

```text
from pedpy import AccelerationCalculation, compute_individual_acceleration
frame_step = 25
individual_acceleration_exclude = compute_individual_acceleration(
traj_data=traj,
frame_step=frame_step,
compute_acceleration_components=True,
acceleration_calculation=AccelerationCalculation.BORDER_EXCLUDE,
)
```

![](_images/c3aa619e3f239acf809a32e37f33684ab0fe6b4ba12f357db6aea02fa6623c71.png)

#### Individual acceleration in specific movement direction:

It is also possible to compute the individual acceleration in a specific direction \\d\\, for this the movement \\\Delta\bar{X}\\ is projected onto the desired movement direction. \\\Delta\bar{X}\\ and \\\Delta t\\ are computed as described above. Hence, the acceleration then becomes: \\ a_i(t) = {{\|\boldsymbol{proj}\_d\\ \Delta\bar{X}\|} \over {\Delta t^{2}}} \\ If :code:`compute_acceleration_components` is `True` also \\\Delta\bar{X}\\ is returned.

```text
individual_acceleration_direction = compute_individual_acceleration(
traj_data=traj,
frame_step=5,
movement_direction=np.array([0, -1]),
compute_acceleration_components=True,
acceleration_calculation=AccelerationCalculation.BORDER_EXCLUDE,
)
```

![](_images/e2b90ea76ded71938c35b8166a506584847ae615c0fd9431f5f6db3998bda6b7.png)

#### Mean acceleration

Compute mean acceleration per frame inside a given measurement area. Computes the mean acceleration \\a\_{mean}(t)\\ inside the measurement area from the given individual acceleration data \\a_i(t)\\ (see :func:`~acceleration_calculator.compute_individual_acceleration` for details of the computation). The mean acceleration \\a\_{mean}\\ is defined as \\ a\_{mean}(t) = {{1} \over {N}} \sum\_{i \in P_M} a_i(t), \\ where \\P_M\\ are all pedestrians inside the measurement area, and \\N\\ the number of pedestrians inside the measurement area ( \\\|P_M\|\\). Important The mean acceleration can only be computed when for each pedestrian inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") also an acceleration \\a_i(t)\\ is computed, when using the exclude or adaptive approach this might not be the case. Therefore, further processing steps are needed to ensure that the trajectory data and the individual acceleration data overlap, e.g. as in the example below:

```text
from pedpy import TrajectoryData
traj_idx = pd.MultiIndex.from_frame(traj.data[["id", "frame"]])
acc_idx = pd.MultiIndex.from_frame(individual_acceleration_exclude[["id", "frame"]])
# get intersecting rows in id and frame
common_idx = traj_idx.intersection(acc_idx)
traj_common = traj.data.set_index(["id", "frame"]).reindex(common_idx).reset_index()
fr = traj.frame_rate
traj_exclude = TrajectoryData(data=traj_common, frame_rate=fr)
```

Now the mean acceleration can be computed using PedPy with:

```text
from pedpy import compute_mean_acceleration_per_frame
mean_acceleration = compute_mean_acceleration_per_frame(
traj_data=traj_exclude,
measurement_area=measurement_area,
individual_acceleration=individual_acceleration_exclude,
)
```

![](_images/c737f03e39d808be1961aa6f0ef1066434b7098e22a4a27d4320f71f1436330b.png) The same can be now computed, using the speed in a movement direction as basis:

```text
mean_acceleration_direction = compute_mean_acceleration_per_frame(
traj_data=traj_exclude,
measurement_area=measurement_area,
individual_acceleration=individual_acceleration_direction,
)
```

![](_images/e3d230b242d0d0947b6142c9b7a59e1ad9882c658b76d74d66c60be804d6bb8b.png)

#### Voronoi acceleration

Compute the Voronoi acceleration per frame inside the measurement area. Computes the Voronoi acceleration \\a\_{voronoi}(t)\\ inside the measurement area \\M\\ from the given individual acceleration data \\a_i(t)\\ (see :func:`~acceleration_calculator.compute_individual_acceleration` for details of the computation) and their individual Voronoi intersection data (from :func:`~density_calculator.compute_voronoi_density`). The individuals’ accelerations are weighted by the proportion of their Voronoi cell \\V_i\\ and the intersection with the measurement area \\V_i \cap M\\. The Voronoi acceleration \\a\_{voronoi}(t)\\ is defined as \\ a\_{voronoi}(t) = { \int\int a\_{xy}(t) dxdy \over A(M)}, \\ where \\a\_{xy}(t) = a_i(t)\\ is the individual acceleration of each pedestrian, whose \\V_i(t) \cap M\\ and \\A(M)\\ the area of the measurement area. This can be as follows with PedPy: Important The Voronoi acceleration can only be computed when for each pedestrian inside the [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") also an acceleration \\a_i(t)\\ is computed, when using the exclude or adaptive approach this might not be the case. Therefore, further processing steps are needed to ensure that the trajectory data, the individual acceleration dara as well as the intersecting Voronoi cell data overlap. We assume that the trajectory data is already overlapping (see example above). The intersecting voronoi cells can be filtered, e.g., as in the example below:

```text
intersecting_idx = pd.MultiIndex.from_frame(intersecting[["id", "frame"]])
acc_idx = pd.MultiIndex.from_frame(individual_acceleration_exclude[["id", "frame"]])
# get intersecting rows in id and frame
common_idx = intersecting_idx.intersection(acc_idx)
intersecting_exclude = intersecting.set_index(["id", "frame"]).reindex(common_idx).reset_index()
```

Now the Voronoi acceleration can be computed using PedPy with:

```text
from pedpy import compute_voronoi_acceleration
voronoi_acceleration = compute_voronoi_acceleration(
traj_data=traj_exclude,
individual_voronoi_intersection=intersecting_exclude,
individual_acceleration=individual_acceleration_exclude,
measurement_area=measurement_area,
)
```

![](_images/ca98d2ef84896f1b75c4a3d396743323265a6fead68b7f9db7aa8672b120cffb.png) Analogously, this can be done with the acceleration in a specific direction with:

```text
voronoi_acceleration_direction = compute_voronoi_acceleration(
traj_data=traj_exclude,
individual_voronoi_intersection=intersecting_exclude,
individual_acceleration=individual_acceleration_direction,
measurement_area=measurement_area,
)
```

![](_images/e8d6d015ef5ec693c7fa1d3e04efe7944c7481bbfce6a030d3720bb0a05501aa.png)

#### Comparison mean acceleration vs Voronoi acceleration

We now computed the acceleration with different methods, this plot shows what the different results look like compared to each other: ![](_images/b7923f1245950db37b487db83238052c4c862f979cc392b68086f4ef28b9735a.png)

#### Line flow

The line flow is derived from the line speed and line density. It can is used to determine the flow at a measurement line \\l\\. The values of individuals are weighted based on the proportion of the total length of the line \\w\\ to the length of the intersection between the line and the Voronoi cell \\w_i(t)\\. The flow at the line is defined as: \\ j\_\text{line}(t) = \sum\_{{i \| A_i(t) \cap l \neq \emptyset}} v_i(t) \cdot n_l \cdot \frac{1}{A_i(t)} \cdot \frac{w_i(t)}{w} \\ The line flow only includes the speed orthogonal to the line. Therefore, the speed of the pedestrians \\v_i(t)\\ is multiplied by the normal vector of the measuring line \\n_l\\. The line flow can also be used when pedestrians are approaching the line from both sides.In this case it is possible to analyze the data of both “species”. In this example there will be only one species as the line is only approached from one side. For further details check out [this](fundamental_diagram_at_measurement_line.html) Notebook.

```text
from pedpy import compute_line_flow
line_flow = compute_line_flow(
individual_voronoi_polygons=individual_cutoff,
species=species,
measurement_line=measurement_line,
individual_speed=individual_speed_single_sided,
)
```

![](_images/2b1c2e18ab5fc89d684a335d70c882f841527dc16708ebe2d615409243e9ca98.png)

### Neighborhood

To analyze which pedestrians are close to each other, it is possible to compute the neighbors of each pedestrian. We define two pedestrians as neighbors if their Voronoi polygons (\\V_i\\, \\V_j\\) touch at some point, in case of PedPy they are touching if their distance is below 1mm. As basis for the computation one can either use the uncut or cut Voronoi polygons. When using the uncut Voronoi polygons, pedestrian may be detected as neighbors even when their distance is quite large in low density situation. Therefore, it is recommended to use the cut Voronoi polygons, where the cut-off radius can be used to define a maximal distance between neighboring pedestrians.

#### Neighborhood computation

To compute the neighbors in PedPy use:

```text
from pedpy import compute_neighbors
neighbors = compute_neighbors(individual_cutoff, as_list=False)
neighbors[0:5]
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|     | id  | frame | neighbor_id |
|-----|-----|-------|-------------|
| 0   | 1   | 0     | 4           |
| 1   | 1   | 0     | 6           |
| 2   | 1   | 0     | 8           |
| 3   | 1   | 0     | 11          |
| 4   | 1   | 0     | 15          |

![](_images/7c11adc2dff1e07ce1084a6556ac641cbebdc6dc86a04c094aeac4eb9cf4de00.png) Important For legacy reasons the function [`compute_neighbors`](api/methods.html#method_utils.compute_neighbors "method_utils.compute_neighbors") works also without specifing `as_list` (defaults to `True`). We highly discourage using this, as its result is harder to be used in further computations. Use ‘as_list=False’ instead. The default value may change in future versions of PedPy.

#### Distance to neighbors

For computing the distance between neighbors, PedPy offers a dedicated function:

```text
from pedpy import compute_neighbor_distance
neighbor_distance = compute_neighbor_distance(traj_data=traj, neighborhood=neighbors)
neighbor_distance[0:5]
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|     | id  | frame | neighbor_id | distance |
|-----|-----|-------|-------------|----------|
| 0   | 1   | 0     | 4           | 0.586353 |
| 1   | 1   | 0     | 6           | 0.625202 |
| 2   | 1   | 0     | 8           | 0.709361 |
| 3   | 1   | 0     | 11          | 0.851159 |
| 4   | 1   | 0     | 15          | 0.913792 |

Note The resulting [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") is symmetric. If pedestrian A is a neighbor of pedestrian B, then pedestrian B is also a neighbor of pedestrian A. Consequently, the distance between both appears twice in the DataFrame.

### Distance to entrance/Time to entrance

An indicator to detect congestions or jams in [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") are distance/time to crossing. It shows how much time until the crossing of the [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine") is left and how big the distance to that line is. In PedPy this can be done with:

```text
from pedpy import compute_time_distance_line
df_time_distance = compute_time_distance_line(traj_data=traj, measurement_line=measurement_line)
```

![](_images/8e2cd9466ffa44ac38e082270a1205afd8040e85a1cd2c43d74dffb1a4caf85d.png) You can also color the lines based on speed values. To achieve this, simply provide a speed DataFrame as an argument to the function:

```text
speed = compute_individual_speed(traj_data=traj, frame_step=5)
plot_time_distance(
time_distance=df_time_distance,
title="Distance to entrance/Time to entrance - colored",
frame_rate=traj.frame_rate,
speed=speed,
)
plt.show()
```

![](_images/a03495ce5d37269b5174ed29caca0f6a119bbd19792102019dc2a27b91c6c583.png)

### Profiles

For the computation of the profiles the given [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") or [`axis-aligned measurement area`](api/data.html#geometry.AxisAlignedMeasurementArea "geometry.AxisAlignedMeasurementArea") is divided into square grid cells. Each of these grid cells is then used as a [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea") to compute the density and speed. When using the whole walkable area for the computing the profiles, the used grid will look like this: [![](_images/profile_grid.svg)](_images/profile_grid.svg) Note As this is a quite compute heavy operation, it is suggested to reduce the trajectories to the important areas and limit the input data to the most relevant frame interval. In PedPy it’s possible to pass an axis-aligned measurement area as option to the profile computation, this will retrict the computation to this area. As the profiles are computed on a square axis-aligned grid, the computation can only be restriced to axis-aligned measurement areas! For an arbritraty shaped measurement area, internally the grid would be created for the bounding box of that measurement area. We decided to make this step explicit and visible to the users. The resulting grid of such an axis-aligned measurement area, could look like this: [![](_images/profile_axis_aligned_measurement_area_with_grid.svg)](_images/profile_axis_aligned_measurement_area_with_grid.svg)

```text
from pedpy import (
Cutoff,
SpeedCalculation,
compute_individual_speed,
compute_individual_voronoi_polygons,
)
individual_cutoff = compute_individual_voronoi_polygons(
traj_data=traj,
walkable_area=walkable_area,
cut_off=Cutoff(radius=0.8, quad_segments=3),
)
individual_speed = compute_individual_speed(
traj_data=traj,
frame_step=5,
speed_calculation=SpeedCalculation.BORDER_SINGLE_SIDED,
)
profile_data = individual_speed.merge(individual_cutoff, on=[ID_COL, FRAME_COL])
profile_data = profile_data.merge(traj.data, on=[ID_COL, FRAME_COL])
```

```text
grid_size = 0.4
min_frame_profiles = 500  # We use here just an excerpt of the
max_frame_profiles = 1000  # trajectory data to reduce compute time
profile_data = profile_data[profile_data.frame.between(min_frame_profiles, max_frame_profiles)]
```

Create an axis-aligned measurement area to speed-up the profile computation. This can either be done directly from the bounding box of the desired measurement area:

```text
from pedpy import AxisAlignedMeasurementArea
profile_measurement_area = AxisAlignedMeasurementArea(-1.5, 0.5, 1.5, 2.8)
```

Alternatively, an axis-aligned measurement can be created from a given measurement area:

```text
from pedpy import AxisAlignedMeasurementArea, MeasurementArea
measurement_area = MeasurementArea([(-1.5, 0.5), (1.5, 0.5), (1.5, 2.8), (-1.5, 2.8)])
profile_measurement_area = AxisAlignedMeasurementArea.from_measurement_area(measurement_area=measurement_area)
```

![](_images/0add2d2414bd210430ffbde321f5835dba3b0cf529e530833781000f298024c9.png)

#### Speed Profiles

This documentation describes the methods available for computing speed profiles within a specified area, focusing on pedestrian movements. Four distinct methods are detailed: Voronoi, Arithmetic, Mean, and Gauss speed profiles. Voronoi speed profile The Voronoi speed profile \\v\_{\text{voronoi}}\\ is computed from a weighted mean of pedestrian speeds. It utilizes the area overlap between a pedestrian’s Voronoi cell (\\V_i\\) and the grid cell (\\c\\). The weight corresponds to the fraction of the Voronoi cell residing within the grid cell, thereby integrating speed across this intersection: \\ v\_{\text{voronoi}} = { \int\int v\_{xy} dxdy \over A(c)}, \\ where \\A(c)\\ represents the area of the grid cell \\c\\. Arithmetic Voronoi speed profile The arithmetic Voronoi speed \\v\_{\text{arithmetic}}\\ is computed as the mean of each pedestrian’s speed (\\v_i\\), whose Voronoi cell \\V_i\\ intersects with grid cell \\c\\: \\ v\_{\text{arithmetic}} = \frac{1}{N} \sum\_{i \in V_i \cap P_c} v_i, \\ with \\N\\ being the total number of pedestrians whose Voronoi cells overlap with grid cell \\c\\. Mean speed profile The mean speed profile is computed by the average speed of all pedestrians \\P_c\\ present within a grid cell \\c\\: \\ v\_{\text{mean}} = \frac{1}{N} \sum\_{i \in P_c} v_i \\ where \\N\\ denotes the number of pedestrians in grid cell \\c\\. Gauss speed profiles Calculates a speed profile based on Gaussian weights for an array of pedestrian locations and velocities. The speed, weighted at a grid cell \\c\\ considering its distance \\\delta = \boldsymbol{r}\_i - \boldsymbol{c}\\ from an agent, is determined as follows: \\ v\_{\text{gauss}} = \frac{\sum\_{i=1}^{N}{\big(w_i\cdot v_i\big)}}{\sum\_{i=1}^{N} w_i}, \\ with \\w_i = \frac{1} {\sigma \cdot \sqrt{2\pi}} \exp\big(-\frac{\delta^2}{2\sigma^2}\big)\\ \text{and}\\ \sigma = \frac{FWHM}{2\sqrt{2\ln(2)}}. \\

```text
from pedpy import SpeedMethod, compute_speed_profile
voronoi_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
speed_method=SpeedMethod.VORONOI,
)
arithmetic_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
speed_method=SpeedMethod.ARITHMETIC,
)
mean_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
speed_method=SpeedMethod.MEAN,
)
gauss_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
gaussian_width=0.5,
speed_method=SpeedMethod.GAUSSIAN,
)
```

![](_images/4916d997f301f86038a655c25e945664279464afe24e1be1540b77ccaf19c212.png) Now the same for a specific measurement area:

```text
from pedpy import AxisAlignedMeasurementArea, SpeedMethod, compute_speed_profile
voronoi_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
speed_method=SpeedMethod.VORONOI,
)
arithmetic_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
speed_method=SpeedMethod.ARITHMETIC,
)
mean_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
speed_method=SpeedMethod.MEAN,
)
gauss_speed_profile = compute_speed_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
gaussian_width=0.5,
speed_method=SpeedMethod.GAUSSIAN,
)
```

![](_images/9f66316faa70f288be3b30652ab1134e85c7180e4b8c5707ca46855109df7d8e.png)

#### Density Profiles

Currently, it is possible to compute either the Voronoi, classic or Gaussian density profiles. Voronoi density profile In each cell the Voronoi speed \\v\_{voronoi}\\ is defined as \\ v\_{voronoi}(t) = { \int\int v\_{xy} dxdy \over A(M)}, \\ where \\v\_{xy} = v_i\\ is the individual speed of each pedestrian, whose \\V_i \cap M\\ and \\A(M)\\ the area the grid cell. Classic density profile In each cell the density \\\rho\_{classic}\\ is defined by \\ \rho\_{classic} = {N \over A(M)}, \\ where \\N\\ is the number of pedestrians inside the grid cell \\M\\ and the area of that grid cell (\\A(M)\\). Gaussian density profile In each cell the density \\\rho\_{gaussian}\\ is defined by \\ \rho\_{gaussian} = \sum\_{i=1}^{N}{\delta (\boldsymbol{r}\_i - \boldsymbol{c})}, \\ where \\\boldsymbol{r}\_i\\ is the position of a pedestrian and \\\boldsymbol{c}\\ is the center of the grid cell. Finally \\\delta(x)\\ is approximated by a Gaussian \\ \delta(x) = \frac{1}{\sqrt{\pi}a}\exp\[-x^2/a^2\] \\

```text
from pedpy import DensityMethod, compute_density_profile
voronoi_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
density_method=DensityMethod.VORONOI,
)
classic_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
density_method=DensityMethod.CLASSIC,
)
gaussian_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
grid_size=grid_size,
density_method=DensityMethod.GAUSSIAN,
gaussian_width=0.5,
)
```

![](_images/34866019203fda1d7c6ed417811acdbaa8038927c7af28dccea1b70e2eb830fe.png) Now the same for a specific measurement area:

```text
from pedpy import DensityMethod, compute_density_profile
voronoi_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
density_method=DensityMethod.VORONOI,
)
classic_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
density_method=DensityMethod.CLASSIC,
)
gaussian_density_profile = compute_density_profile(
data=profile_data,
walkable_area=walkable_area,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
density_method=DensityMethod.GAUSSIAN,
gaussian_width=0.5,
)
```

![](_images/b26170380d63e8df9b0e479795249fb3c39eaedb380a11ea858c3b9e4f24ba4a.png)

#### Density and Speed Profiles

An other option is to compute both kinds of profile at the same time:

```text
from pedpy import compute_profiles
min_frame_profiles = 250  # We use here just an excerpt of the
max_frame_profiles = 400  # trajectory data to reduce compute time
grid_size = 0.4
density_profiles, speed_profiles = compute_profiles(
data=pd.merge(
individual_cutoff[individual_cutoff.frame.between(min_frame_profiles, max_frame_profiles)],
individual_speed[individual_speed.frame.between(min_frame_profiles, max_frame_profiles)],
on=[ID_COL, FRAME_COL],
),
walkable_area=walkable_area.polygon,
grid_size=grid_size,
speed_method=SpeedMethod.ARITHMETIC,
density_method=DensityMethod.VORONOI,
)
```

![](_images/a89cb75936ff80e14369e6b9e610576329cba54b98f7bfd127e5d6b045121388.png) Now the same for a specific measurement area:

```text
from pedpy import compute_profiles
min_frame_profiles = 250  # We use here just an excerpt of the
max_frame_profiles = 400  # trajectory data to reduce compute time
grid_size = 0.4
density_profiles, speed_profiles = compute_profiles(
data=pd.merge(
individual_cutoff[individual_cutoff.frame.between(min_frame_profiles, max_frame_profiles)],
individual_speed[individual_speed.frame.between(min_frame_profiles, max_frame_profiles)],
on=[ID_COL, FRAME_COL],
),
walkable_area=walkable_area.polygon,
axis_aligned_measurement_area=profile_measurement_area,
grid_size=grid_size,
speed_method=SpeedMethod.ARITHMETIC,
density_method=DensityMethod.VORONOI,
)
```

![](_images/992e791a267fb0a68efe12364359b1876d25520d5f1c848288f9310147772227.png)

### RSET Maps

RSET (Required Safe Egress Time) maps show the time at which pedestrians occupy each spatial cell. The walkable area is divided into a grid and for each cell an aggregation function (e.g. maximum) is applied to the time values of all trajectory points inside that cell. The method follows Schröder et al., A Map Representation of the ASET-RSET Concept (Fire Safety Journal, 2020). Three aggregation methods are available:

- MAX: last time any pedestrian was observed in each cell (the actual RSET)
- MIN: earliest time any pedestrian was observed in each cell
- MEAN: average time pedestrians were observed in each cell

Note Cells with no trajectory data contain NaN. Use `np.nanmax`, `np.nanmin`, etc. instead of `np.max`/`np.min` when computing summary statistics from the returned array

```text
from pedpy import RsetMethod, compute_rset_map
grid_size_rset = 0.25
rset_max = compute_rset_map(
traj_data=traj,
walkable_area=walkable_area,
grid_size=grid_size_rset,
method=RsetMethod.MAX,
)
rset_min = compute_rset_map(
traj_data=traj,
walkable_area=walkable_area,
grid_size=grid_size_rset,
method=RsetMethod.MIN,
)
rset_mean = compute_rset_map(
traj_data=traj,
walkable_area=walkable_area,
grid_size=grid_size_rset,
method=RsetMethod.MEAN,
)
```

![](_images/1c7fab44c2148392f434f3052ad77ee27398f482cebe48b3a1df4cbd2f8cdd3f.png)

### Spatial Analysis

This section corresponds to analysis method which can be used to characterise different crowds or group formations. These methods may include measurement of the time-to-collision, pair-distribution function and measurement of crowd polarization.

#### Pair-distribution function (PDF)

This method is inspired from condensed matter description and used in the work of [Cordes et al. (2023)](https://doi.org/10.1093/pnasnexus/pgae120) following [Karamousas et al. (2014)](https://doi.org/10.1103/PhysRevLett.113.238701). The pair-distribution function (PDF): \$\\g(r)=P(r)/P\_{Ni}(r)\\\$. “Quantifies the probability that two interacting pedestrians are found a given distance r apart, renormalized by the probability \\P\_{Ni}\\ of measuring this distance for pedestrians that do not interact.” In this method, “interacting pedestrians” are defined as pedestrians that are present in the same spatial domain at the same time. One should also keep in mind that in its current implementation, the method does not take into account walls and corners, which should in theory block any “interaction” between pedestrians on opposite sides of the obstacles. The probability \\P\_{Ni}\\ is approximated here by time randomising the original trajectory file. For this randomisation process, only the frame numbers of the trajectory file are shuffled. The created “randomised trajectories” contain random pedestrian positions, composed only of positions present in the original trajectory file. This method helps account for pedestrians’ preferred space utilisation, which can be due to terrain features or social behaviours. One should note that the number of positions selected for each frame is also random during the creation of the randomised trajectory file. The random process should ensure a uniform distribution of positions for each frame. However, to smooth any noise that this method may induce, we recommend using a higher `randomisation_stacking` number (see details in the next section). The pair-distribution function of a given crowd recording can be computed using the following instructions:

```text
from pedpy import compute_pair_distribution_function
# Compute pair distribution function
radius_bins, pair_distribution = compute_pair_distribution_function(
traj_data=traj, radius_bin_size=0.1, randomisation_stacking=1
)
```

![](_images/349ac613ed4dbc9c19c66c2a27d707e902ed8d8367f7a020358cb3ca3321b153.png)

##### Parameters of the PDF

The function `compute_pair_distribution_function` has two main parameters:

- `radius_bin_size` is the size of the radius bins for which probability will be computed. On one hand a larger bin size results in smoother pdf but decreases the accuracy of the description, as more individuals can be detected in each bin. On the other hand, a smaller bin will increase the accuracy of the description but may lead to noisy or `Nan` values as each bin may not be populated (leading to invalid divisions). We suggest using a bin size value between 0.1 and 0.3 m as these values are close to order of magniture of a chest depth.
- `randomisation_stacking` is the number of time the data stacked before being shuffled in order to compute the probability \\P\_{Ni}\\ of measuring given pair-wise distances for pedestrians that do not interact. Stacking the data multiple times helps harmonize the random positions more effectively, ensuring that the PDF converges to results that are independent of the randomization method.

First we show the influence of varying `radius_bin_size` on the result:

```text
from pedpy import compute_pair_distribution_function
radius_bin_sizes = [0.05, 0.1, 0.25, 0.5]
varying_radius_bin_sizes = [
(
i,
compute_pair_distribution_function(
traj_data=traj,
radius_bin_size=radius_bin_size,
randomisation_stacking=1,
),
)
for i, radius_bin_size in enumerate(radius_bin_sizes)
]
```

And now how `randomisation_stacking` influences the result:

```text
from time import time
from pedpy import (
compute_pair_distribution_function,
)
randomisation_stackings = [1, 3, 5]
varying_randomisation_stacking = []
for i, randomisation_stacking in enumerate(randomisation_stackings):
begin_time = time()
pdf = compute_pair_distribution_function(
traj_data=traj,
radius_bin_size=0.15,
randomisation_stacking=randomisation_stacking,
)
end_time = time()
varying_randomisation_stacking.append((i, pdf, end_time - begin_time))
```

These variations generate the following result: ![](_images/9769d7c1318b75f9fa6997337fb0266d46dfcecc5676cd4af0e3bea6112043e6.png)

## Preprocess the data

Until now, we used complete trajectories, but sometimes not all the data is relevant for the analysis. If the data comes from larger simulation or experiments you may be only interested in data close to your region of interest or data in a specific time range. As PedPy builds up on Pandas as data container, the filtering methods from Pandas can also be used here. More information on filtering and merging with Pandas can be found here: [filtering](https://pandas.pydata.org/pandas-docs/version/2.0/user_guide/indexing.html) & [merging](https://pandas.pydata.org/pandas-docs/version/2.0/user_guide/merging.html).

### Geometric filtering

First, we want to filter the data by geometrical principles, therefor we combine the capabilities of Pandas and Shapely.

#### Data inside Polygon

In the first case, we are only interested in [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") inside the known [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea").

```text
import shapely
bottleneck = shapely.Polygon([(0.25, 0), (0.25, -1), (-0.25, -1), (-0.25, 0)])
leaving_area = shapely.Polygon([(-3, -1), (-3, -2), (3, -2), (3, -1)])
```

```text
data_inside_ma = traj.data[shapely.within(traj.data.point, bottleneck)]
```

![](_images/9a703824b1ff7686d414fb8e038e1487cd165360a9cc405928b0ca40428fc531.png)

#### Data outside Polygon

Secondly, we want to filter the data, such that the result contains only data which is outside a given area. In our case we want to remove all data behind the bottleneck, here called leaving area:

```text
data_outside_leaving_area = traj.data[~shapely.within(traj.data.point, leaving_area)]
```

![](_images/c180b52396e00bd16e55e790e118221db792d8c843025c0524ebba8a808d55e9.png)

#### Data close to line

It is not only possible to check whether a point is within a given polygon, it is also possible to check if the distance to a given geometrical object is below a given threshold. Here we want all the data that is within 1m of the [`measurement line`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine") at the entrance of the bottleneck:

```text
data_close_ma = traj.data[shapely.dwithin(traj.data.point, measurement_line.line, 1)]
```

![](_images/960f4366709022e4ed751ba67ab52e36cfa933385d71e4ebcdbee21890eb7c9a.png)

### Time based filtering

It is not only possible to filter the data by geometrical means, but also depending on time information. In experiments, you might only be interested in steady state data, this can be also be achieved by slicing the data:

```text
traj_data_frame_range = traj[300:600]
```

![](_images/6a69efde4fe48880d933d96caf93edc787ba3e7ed046bff16e5c7504a48da03e.png) Alternatively, you could also utilise the Pandas filtering methods:

```text
data_frame_range = traj.data[traj.data.frame.between(300, 600, inclusive="both")]
```

![](_images/9089999b710639d4fc8110c9c414d05be7cb43e55552415b59e04ad94cd383e9.png)

### ID based filtering

It is also possible to filter the data in a way that only specific pedestrians are contained:

```text
data_id = traj.data[traj.data.id == 20]
```

![](_images/b7074ec109b3d526e39465e09617be6a9a3a18f947a825da7e9bd853b73b68a3.png) It is also possible to filter for multiple ids:

```text
ids = [10, 20, 30, 40]
data_id = traj.data[traj.data.id.isin(ids)]
```

![](_images/389b7293e589be110dbb832145f1bb78072260ac156d6d139c03a8d0bd0eff22.png)

## What to do with the results?

Now we have completed our analysis, what can be done to

- access specific columns
- combine for further analysis
- save results

### Access specific columns

In order to access a specific column of the computed results or the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") PedPy provides all the column names for access. It is highly encouraged to use these identifiers instead of using the column names directly, as the identifier would be updated, if they change. A list of all identifiers can be found in the [API reference](api/column_identifiers.html#api-column-identifier).

```text
from pedpy import FRAME_COL, ID_COL, POINT_COL
# Access with column identifier
traj.data[[ID_COL, FRAME_COL, POINT_COL]]
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|       | id  | frame | point                  |
|-------|-----|-------|------------------------|
| 0     | 1   | 0     | POINT (2.1569 2.659)   |
| 1     | 1   | 1     | POINT (2.1498 2.6653)  |
| 2     | 1   | 2     | POINT (2.1532 2.6705)  |
| 3     | 1   | 3     | POINT (2.1557 2.6496)  |
| 4     | 1   | 4     | POINT (2.1583 2.6551)  |
| ...   | ... | ...   | ...                    |
| 63105 | 75  | 492   | POINT (0.1539 -1.5997) |
| 63106 | 75  | 493   | POINT (0.1792 -1.6365) |
| 63107 | 75  | 494   | POINT (0.2262 -1.704)  |
| 63108 | 75  | 495   | POINT (0.2575 -1.7516) |
| 63109 | 75  | 496   | POINT (0.2885 -1.8041) |

63110 rows × 3 columns

```text
# Access with column names
traj.data[["id", "frame", "point"]]
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|       | id  | frame | point                  |
|-------|-----|-------|------------------------|
| 0     | 1   | 0     | POINT (2.1569 2.659)   |
| 1     | 1   | 1     | POINT (2.1498 2.6653)  |
| 2     | 1   | 2     | POINT (2.1532 2.6705)  |
| 3     | 1   | 3     | POINT (2.1557 2.6496)  |
| 4     | 1   | 4     | POINT (2.1583 2.6551)  |
| ...   | ... | ...   | ...                    |
| 63105 | 75  | 492   | POINT (0.1539 -1.5997) |
| 63106 | 75  | 493   | POINT (0.1792 -1.6365) |
| 63107 | 75  | 494   | POINT (0.2262 -1.704)  |
| 63108 | 75  | 495   | POINT (0.2575 -1.7516) |
| 63109 | 75  | 496   | POINT (0.2885 -1.8041) |

63110 rows × 3 columns

### Combine multiple DataFrames

From the analysis we have one [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") containing the [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData"):

```text
traj.data
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|       | id  | frame | x      | y       | point                  |
|-------|-----|-------|--------|---------|------------------------|
| 0     | 1   | 0     | 2.1569 | 2.6590  | POINT (2.1569 2.659)   |
| 1     | 1   | 1     | 2.1498 | 2.6653  | POINT (2.1498 2.6653)  |
| 2     | 1   | 2     | 2.1532 | 2.6705  | POINT (2.1532 2.6705)  |
| 3     | 1   | 3     | 2.1557 | 2.6496  | POINT (2.1557 2.6496)  |
| 4     | 1   | 4     | 2.1583 | 2.6551  | POINT (2.1583 2.6551)  |
| ...   | ... | ...   | ...    | ...     | ...                    |
| 63105 | 75  | 492   | 0.1539 | -1.5997 | POINT (0.1539 -1.5997) |
| 63106 | 75  | 493   | 0.1792 | -1.6365 | POINT (0.1792 -1.6365) |
| 63107 | 75  | 494   | 0.2262 | -1.7040 | POINT (0.2262 -1.704)  |
| 63108 | 75  | 495   | 0.2575 | -1.7516 | POINT (0.2575 -1.7516) |
| 63109 | 75  | 496   | 0.2885 | -1.8041 | POINT (0.2885 -1.8041) |

63110 rows × 5 columns and one containing the individual Voronoi data:

```text
individual
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|       | id  | frame | polygon                                           | density  |
|-------|-----|-------|---------------------------------------------------|----------|
| 0     | 1   | 0     | POLYGON ((1.8712665867279978 2.448394209418348... | 1.323393 |
| 1     | 2   | 0     | POLYGON ((1.5217781622975501 1.153757147573505... | 1.212123 |
| 2     | 3   | 0     | POLYGON ((1.5874424893879995 1.655475684796616... | 2.046083 |
| 3     | 4   | 0     | POLYGON ((1.7009803023591636 2.010066775657886... | 1.969356 |
| 4     | 5   | 0     | POLYGON ((1.2090226182277726 1.025737783544312... | 1.094197 |
| ...   | ... | ...   | ...                                               | ...      |
| 63105 | 69  | 1652  | POLYGON ((3.5 8, 3.5 -2, -3.5 -2, -3.5 8, 3.5 ... | 0.015559 |
| 63106 | 69  | 1653  | POLYGON ((3.5 8, 3.5 -2, -3.5 -2, -3.5 8, 3.5 ... | 0.015559 |
| 63107 | 69  | 1654  | POLYGON ((3.5 8, 3.5 -2, -3.5 -2, -3.5 8, 3.5 ... | 0.015559 |
| 63108 | 69  | 1655  | POLYGON ((3.5 8, 3.5 -2, -3.5 -2, -3.5 8, 3.5 ... | 0.015559 |
| 63109 | 69  | 1656  | POLYGON ((3.5 8, 3.5 -2, -3.5 -2, -3.5 8, 3.5 ... | 0.015559 |

63110 rows × 4 columns As both have the columns ‘id’ and ‘frame’ in common, these can be used to merge the dataframes. See [`pandas.merge()`](https://pandas.pydata.org/docs/reference/api/pandas.merge.html#pandas.merge "(in pandas v3.0.4)") and [`pandas.DataFrame.merge()`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.merge.html#pandas.DataFrame.merge "(in pandas v3.0.4)") for more information on how [`DataFrames`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") can be merged.

```text
data_with_voronoi_cells = traj.data.merge(intersecting, on=[ID_COL, FRAME_COL])
data_with_voronoi_cells
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|  | id | frame | x | y | point | polygon | density | intersection |
|----|----|----|----|----|----|----|----|----|
| 0 | 1 | 0 | 2.1569 | 2.6590 | POINT (2.1569 2.659) | POLYGON ((1.8712665867279978 2.448394209418348... | 1.323393 | POLYGON EMPTY |
| 1 | 1 | 1 | 2.1498 | 2.6653 | POINT (2.1498 2.6653) | POLYGON ((1.8673421271024169 2.447641679059317... | 1.334515 | POLYGON EMPTY |
| 2 | 1 | 2 | 2.1532 | 2.6705 | POINT (2.1532 2.6705) | POLYGON ((1.8536919501780398 2.459236372880033... | 1.328666 | POLYGON EMPTY |
| 3 | 1 | 3 | 2.1557 | 2.6496 | POINT (2.1557 2.6496) | POLYGON ((1.8580504270342173 2.449136116172914... | 1.344024 | POLYGON EMPTY |
| 4 | 1 | 4 | 2.1583 | 2.6551 | POINT (2.1583 2.6551) | POLYGON ((1.857798796470857 2.4517462872894504... | 1.349853 | POLYGON EMPTY |
| ... | ... | ... | ... | ... | ... | ... | ... | ... |
| 63105 | 75 | 492 | 0.1539 | -1.5997 | POINT (0.1539 -1.5997) | POLYGON ((-2.605618630871316 -1.58959771368443... | 0.198106 | POLYGON EMPTY |
| 63106 | 75 | 493 | 0.1792 | -1.6365 | POINT (0.1792 -1.6365) | POLYGON ((-2.6359213968059363 -1.6410649298355... | 0.204326 | POLYGON EMPTY |
| 63107 | 75 | 494 | 0.2262 | -1.7040 | POINT (0.2262 -1.704) | POLYGON ((-2.71103885683325 -1.748810140781931... | 0.216082 | POLYGON EMPTY |
| 63108 | 75 | 495 | 0.2575 | -1.7516 | POINT (0.2575 -1.7516) | POLYGON ((-2.8505249817576166 -1.8856582880244... | 0.227548 | POLYGON EMPTY |
| 63109 | 75 | 496 | 0.2885 | -1.8041 | POINT (0.2885 -1.8041) | POLYGON ((1.5948468195234426 -0.90689232729486... | 0.241937 | POLYGON EMPTY |

63110 rows × 8 columns

```text
from pedpy import SPEED_COL
data_with_voronoi_cells_speed = data_with_voronoi_cells.merge(
individual_speed[[ID_COL, FRAME_COL, SPEED_COL]], on=[ID_COL, FRAME_COL]
)
data_with_voronoi_cells_speed
```

<style scoped>
.dataframe tbody tr th:only-of-type {
vertical-align: middle;
}
.dataframe tbody tr th {
vertical-align: top;
}
.dataframe thead th {
text-align: right;
}
</style>

|  | id | frame | x | y | point | polygon | density | intersection | speed |
|----|----|----|----|----|----|----|----|----|----|
| 0 | 1 | 0 | 2.1569 | 2.6590 | POINT (2.1569 2.659) | POLYGON ((1.8712665867279978 2.448394209418348... | 1.323393 | POLYGON EMPTY | 0.055227 |
| 1 | 1 | 1 | 2.1498 | 2.6653 | POINT (2.1498 2.6653) | POLYGON ((1.8673421271024169 2.447641679059317... | 1.334515 | POLYGON EMPTY | 0.142829 |
| 2 | 1 | 2 | 2.1532 | 2.6705 | POINT (2.1532 2.6705) | POLYGON ((1.8536919501780398 2.459236372880033... | 1.328666 | POLYGON EMPTY | 0.191291 |
| 3 | 1 | 3 | 2.1557 | 2.6496 | POINT (2.1557 2.6496) | POLYGON ((1.8580504270342173 2.449136116172914... | 1.344024 | POLYGON EMPTY | 0.215515 |
| 4 | 1 | 4 | 2.1583 | 2.6551 | POINT (2.1583 2.6551) | POLYGON ((1.857798796470857 2.4517462872894504... | 1.349853 | POLYGON EMPTY | 0.277554 |
| ... | ... | ... | ... | ... | ... | ... | ... | ... | ... |
| 63105 | 75 | 492 | 0.1539 | -1.5997 | POINT (0.1539 -1.5997) | POLYGON ((-2.605618630871316 -1.58959771368443... | 0.198106 | POLYGON EMPTY | 0.895094 |
| 63106 | 75 | 493 | 0.1792 | -1.6365 | POINT (0.1792 -1.6365) | POLYGON ((-2.6359213968059363 -1.6410649298355... | 0.204326 | POLYGON EMPTY | 0.947931 |
| 63107 | 75 | 494 | 0.2262 | -1.7040 | POINT (0.2262 -1.704) | POLYGON ((-2.71103885683325 -1.748810140781931... | 0.216082 | POLYGON EMPTY | 1.192062 |
| 63108 | 75 | 495 | 0.2575 | -1.7516 | POINT (0.2575 -1.7516) | POLYGON ((-2.8505249817576166 -1.8856582880244... | 0.227548 | POLYGON EMPTY | 1.306230 |
| 63109 | 75 | 496 | 0.2885 | -1.8041 | POINT (0.2885 -1.8041) | POLYGON ((1.5948468195234426 -0.90689232729486... | 0.241937 | POLYGON EMPTY | 1.426141 |

63110 rows × 9 columns

### Save in files

For preserving the results on the disk, the results need to be saved on the disk. This can be done with the build-in functions from Pandas.

#### Create directories to store the results

First we create a directory, where we want to save the results. This step is optional!

```text
pathlib.Path("results_introduction/profiles/speed").mkdir(parents=True, exist_ok=True)
pathlib.Path("results_introduction/profiles/density").mkdir(parents=True, exist_ok=True)
results_directory = pathlib.Path("results_introduction")
```

#### Save Pandas DataFrame (result from everything but profiles) as csv

Now, a [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") can be saved as `csv` with:

```text
import csv
from pedpy import (
DENSITY_COL,
INTERSECTION_COL,
POLYGON_COL,
X_COL,
Y_COL,
)
with open(results_directory / "individual_result.csv", "w") as individual_output_file:
individual_output_file.write(f"#framerate:	{traj.frame_rate}\n\n")
data_with_voronoi_cells_speed[
[
ID_COL,
FRAME_COL,
X_COL,
Y_COL,
DENSITY_COL,
SPEED_COL,
POLYGON_COL,
INTERSECTION_COL,
]
].to_csv(
individual_output_file,
mode="a",
header=True,
sep="\t",
index_label=False,
index=False,
quoting=csv.QUOTE_NONNUMERIC,
)
```

#### Save numpy arrays (result from profiles) as txt

The profiles are returned as Numpy arrays, which also provide a build-in save function, which allows to save the arrays as txt format:

```text
results_directory_density = results_directory / "profiles/density"
results_directory_speed = results_directory / "profiles/speed"
for i in range(len(range(min_frame_profiles, min_frame_profiles + 10))):
frame = min_frame_profiles + i
np.savetxt(
results_directory_density / f"density_frame_{frame:05d}.txt",
density_profiles[i],
)
np.savetxt(
results_directory_speed / f"speed_frame_{frame:05d}.txt",
speed_profiles[i],
)
```
