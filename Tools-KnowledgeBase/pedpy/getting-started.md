# Getting started

Welcome to the getting started guide of PedPy, we want to guide you through the first steps to set up an analysis of a pedestrian experiment. In this guide, you will learn how to load the movement data, set up measurement areas, and finally compute the flow and the densities. First things first, to use PedPy install it via:

```text
pip install pedpy
```

Now, you are ready to set up your first analysis with PedPy. If you want to follow this Jupyter Notebook on your own machine, you can download it [`here`](_downloads/efda07670258b4331c6c853db51b3cfb/getting_started.ipynb). If you use PedPy in your work, please cite it using the following information from zenodo: [![](https://zenodo.org/badge/DOI/10.5281/zenodo.7386931.svg)](https://doi.org/10.5281/zenodo.7386931)

## Let’s analyze an experiment

This is a bottleneck experiment conducted at the University of Wuppertal in 2018. You can see the basic setup of the experiment in the picture below: [![](_images/040_c_56_h-.png)](_images/040_c_56_h-.png) The data for this experiment is available [`here`](_downloads/46bd9974e8e21d7ef412fec395a358d3/040_c_56_h-.txt), which belongs to this [experimental series](https://doi.org/10.34735/ped.2018.1) and is part of the publication [“Crowds in front of bottlenecks at entrances from the perspective of physics and social psychology”](https://doi.org/10.1098/rsif.2019.0871). For our analysis, we are interested in the flow at the bottleneck and density a short distance in front of the bottleneck.

## Importing pedestrian movement data

The pedestrian movement data in PedPy is called trajectory data. PedPy works with [`trajectory data`](api/data.html#trajectory_data.TrajectoryData "trajectory_data.TrajectoryData") which can be created from an import function for specific data files alternatively from a [`DataFrame`](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.html#pandas.DataFrame "(in pandas v3.0.4)") with the following columns:

- “id”: a unique numeric identifier for each person
- “frame”: index of video frame where the positions were extracted
- “x”, “y”: position of the person (in m)

PedPy provides an import function to load trajectory data provided [here](https://ped.fz-juelich.de/da/doku.php). Since the data we want to analyze is from there, we can directly load the trajectory data with PedPy:

```text
import pathlib
from pedpy import load_trajectory
traj = load_trajectory(trajectory_file=pathlib.Path("demo-data/bottleneck/040_c_56_h-.txt"))
traj
```

```text
TrajectoryData:
frame rate: 25.0
frames: [(np.int64(0), np.int64(1656))]
number pedestrians: 75
bounding box: (-2.6042, -1.8723, 2.2641, 5.98)
data:
id  frame       x       y                  point
0   1      0  2.1569  2.6590   POINT (2.1569 2.659)
1   1      1  2.1498  2.6653  POINT (2.1498 2.6653)
2   1      2  2.1532  2.6705  POINT (2.1532 2.6705)
3   1      3  2.1557  2.6496  POINT (2.1557 2.6496)
4   1      4  2.1583  2.6551  POINT (2.1583 2.6551)
5   1      5  2.1643  2.6508  POINT (2.1643 2.6508)
6   1      6  2.1723  2.6477  POINT (2.1723 2.6477)
7   1      7  2.1845  2.6485  POINT (2.1845 2.6485)
8   1      8  2.1988  2.6491  POINT (2.1988 2.6491)
9   1      9  2.2138  2.6540   POINT (2.2138 2.654)
```

The loaded trajectories look like: ![](_images/062334a3424a81f04a7f9d985bf99eed699e6c12aa52a5431b6dea3a1a251e42.png)

## Let’s analyze the flow at the bottleneck

For this analysis, we need to define a line where we want to measure the flow (see [`MeasurementLine`](api/data.html#geometry.MeasurementLine "geometry.MeasurementLine")). We place the line at the bottleneck as below:

```text
from pedpy import MeasurementLine
measurement_line = MeasurementLine([(0.25, 0), (-0.25, 0)])
```

![](_images/fe1c1acb108bc5e319bbf324f5b8216f00941245c362577f93c38ed8e485bd8e.png) The flow calculation is done with [`compute_n_t()`](api/methods.html#flow_calculator.compute_n_t "flow_calculator.compute_n_t"), with our trajectory data, the measurement line ,and the frame rate the data was recorded.

```text
from pedpy import compute_n_t
nt, _ = compute_n_t(
traj_data=traj,
measurement_line=measurement_line,
)
```

![](_images/da38a82bd95e4ade20c2b73c76b44689f8f995bf5e7e31a0635b60c2193bd721.png)

## Let’s compute the density in front of the bottleneck

Now we are computing the density in an area in front of the bottleneck. The density is usually not measured directly at the bottleneck, but a short distance in front as here the highest densities occur. For this we need to define a [`measurement area`](api/data.html#geometry.MeasurementArea "geometry.MeasurementArea"), which has to be a convex polygon. Such a measurement area can be created with:

```text
from pedpy import MeasurementArea
measurement_area = MeasurementArea([(-0.4, 0.5), (0.4, 0.5), (0.4, 1.3), (-0.4, 1.3)])
```

![](_images/a884865dbb18018e6799511b838286599cacfbcfbf328f9f57fa8f82c86e0565.png) The density over time is now computed by [`compute_classic_density()`](api/methods.html#density_calculator.compute_classic_density "density_calculator.compute_classic_density"), which takes the trajectory data and measurement area as inputs:

```text
from pedpy import compute_classic_density
classic_density = compute_classic_density(traj_data=traj, measurement_area=measurement_area)
```

![](_images/db6d06e2938e442d470b6dfd4a74b7081fa0c86c8787cbe2172674271b5fb533.png)

## Now use the Voronoi method for computing the density

For this we now need information about the area where pedestrians can move, this is called a [`walkable area`](api/data.html#geometry.WalkableArea "geometry.WalkableArea") in PedPy and is essentially a 2D polygon. We extract the walkable area from this diagram: [![](_images/experimental_setup.png)](_images/experimental_setup.png) The resulting polygon is described in the code below:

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

The resulting walkable area will look like this, together with the trajectories and the measurement area: ![](_images/674af2b51a82316a6b7e06afd2a93653b41fddf38c714982bade84afdf7e13b9.png) This time we compute the individual density with [`compute_individual_voronoi_polygons()`](api/methods.html#method_utils.compute_individual_voronoi_polygons "method_utils.compute_individual_voronoi_polygons") using the trajectory data and walkable area as inputs.

```text
from pedpy import compute_individual_voronoi_polygons
individual = compute_individual_voronoi_polygons(traj_data=traj, walkable_area=walkable_area)
```

The computed Voronoi polygons at one frame look like: ![](_images/c3617ed7826f61c03c54f156b06826f05bd9d9d9268a50940acc5855684836fb.png) Using this we can then can compute the mean Voronoi density in the previously defined measurement area with [`compute_voronoi_density()`](api/methods.html#density_calculator.compute_voronoi_density "density_calculator.compute_voronoi_density") which takes the individual Voronoi data and the measurement area as inputs:

```text
from pedpy import compute_voronoi_density
density_voronoi, intersecting = compute_voronoi_density(
individual_voronoi_data=individual, measurement_area=measurement_area
)
```

![](_images/46ddd796ff0cbab78060c5c4a3b080325be3127dbd8b1a352d1ace92484e5aa0.png) Now you have set up a first analysis that computed the flow, classic density and, Voronoi density in a bottleneck experiment. With this knowledge, you can now start your own analysis. If you need further information take a look at our [User Guide](user_guide.html), where you can get more insight into what PedPy can do for you. We would love to hear some [feedback](https://github.com/PedestrianDynamics/PedPy/discussions) from you!
