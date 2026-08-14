# Getting started

Welcome to the getting started guide of JuPedSim, we want to guide you through the first steps for setting up a simulation. First things first, to use JuPedSim install it via:

```text
pip install jupedsim
```

Now, you are ready to set up your first simulation with JuPedSim. To access this Jupyter Notebook on your local machine, you can download it [`here`](../_downloads/efda07670258b4331c6c853db51b3cfb/getting_started.ipynb) along with the accompanying data file [`here`](../_downloads/46bd9974e8e21d7ef412fec395a358d3/040_c_56_h-.txt).

## Let’s simulate an experiment

This is a bottleneck experiment conducted at the University of Wuppertal in 2018. You can see the basic setup of the experiment in the picture below: [![](../_images/040_c_56_h-.png)](../_images/040_c_56_h-.png) We aim to replicate the bottleneck scenario described in the experimental series linked to this [study](https://doi.org/10.34735/ped.2018.1) and detailed in the publication [“Crowds in front of bottlenecks at entrances from the perspective of physics and social psychology”](https://doi.org/10.1098/rsif.2019.0871). Our objective in this guide is to simulate this scenario using JuPedSim. If you use JuPedSim in your work, please cite it using the following information from Zenodo: [![](https://zenodo.org/badge/DOI/10.5281/1293771.svg)](https://doi.org/10.5281/zenodo.1293771)

## Setting up the simulation geometry

The first thing to consider when setting up a simulation is the area where the agents can move. In this scenario, we have a rectangular room with two obstacles that form a bottleneck, as displayed above. These obstacles are excluded areas from the simulation, which means that agents can not move inside these obstacles.

```text
import shapely
geometry = shapely.Polygon(
# complete area
[
(3.5, -2),
(3.5, 8),
(-3.5, 8),
(-3.5, -2),
],
holes=[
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

This leads to the following setup: ![](../_images/f3322e762b22df63de8116f96e518ebee2063aae862f5543c31d4caa6c66ef29.png) In this geometric setup, we now need to define, where the agents can exit the simulation, e.g., where their target is located. For this scenario, the exit is at the end of the bottleneck. If we would put it at the beginning of the bottleneck, the agents would disappear, hence, they wouldn’t be an obstacle for following agents. An exit can be defined as:

```text
exit_polygon = shapely.Polygon(
[(-0.2, -1.9), (0.2, -1.9), (0.2, -1.7), (-0.2, -1.7)]
)
```

The complete setup would then look like, where the exit is shown in red: ![](../_images/3e08e751481d150e94cc095033b76cfb67eb317abdc8e7440d749bde220243e9.png)

## Distribute the agents in the geometry

The next step is to provide the initial positions of the agents in the simulation. JuPedSim provides different helper functions to automatically distribute the agents:

- distribute a given number of agents inside a polygon (see [`distribute_by_number()`](../api/jupedsim/index.html#jupedsim.distribute_by_number "jupedsim.distribute_by_number"))
- distribute agents by a given density inside a polygon (see [`distribute_by_density()`](../api/jupedsim/index.html#jupedsim.distribute_by_density "jupedsim.distribute_by_density"))
- … (more methods can be found in the [API reference](../api/jupedsim/index.html), the names start with `distribute`)

However, as we want to compare our simulation to the real-life experimental data, the agents in the simulation will start at the same positions as the pedestrians in the experiment. So we load the trajectory from the experiment and extract the locations at frame 0, which is the start of the experiment.

```text
import pandas
experiment_data = pandas.read_csv(
"demo-data/bottleneck/040_c_56_h-.txt",
comment="#",
sep="\t",
header=None,
names=["id", "frame", "x", "y", "z"],
)
start_positions = experiment_data[experiment_data.frame == 0][["x", "y"]].values
```

## Collision-free speed model

At first, we want to run the simulation with the Collision-free speed model. In [“Collision-free speed model for pedestrian dynamics”](https://arxiv.org/abs/1512.05597) you can find the complete description of the model. To use it in JuPedSim we need to state, that we will use this model in the creation of the simulation object. We also need to provide the previously defined geometry and the output file, where the resulting trajectories will be stored. Here, we will use the built-in [`SqliteTrajectoryWriter`](../api/jupedsim/index.html#jupedsim.SqliteTrajectoryWriter "jupedsim.SqliteTrajectoryWriter"), which will write the results as a `sqlite`-database.

```text
import pathlib
import jupedsim as jps
trajectory_file = "bottleneck_cfsm.sqlite"
simulation_cfsm = jps.Simulation(
model=jps.CollisionFreeSpeedModel(),
geometry=geometry,
trajectory_writer=jps.SqliteTrajectoryWriter(
output_file=pathlib.Path(trajectory_file)
),
)
```

After we defined the simulation we need to add a goal, which the agents should target. As we already defined the exit polygon above, we can add it to the simulation as a stage. After adding the exit to the simulation, we need to create a journey containing that exit. Journeys are used to manage more complex routing situation, an explanation of the underlying routing concept can be found [here](../concepts/routing.html).

```text
exit_id = simulation_cfsm.add_exit_stage(exit_polygon)
journey = jps.JourneyDescription([exit_id])
journey_id = simulation_cfsm.add_journey(journey)
```

Now we have the setup for the simulation. But there are no agents in simulation yet, so we need to add them. Before adding a simulation we need to define the agent specific parameters. In this example, all the agents will get the same parameters. We will now re-use the above extracted start positions of the agents.

```text
for position in start_positions:
simulation_cfsm.add_agent(
jps.CollisionFreeSpeedModelAgentParameters(
journey_id=journey_id,
stage_id=exit_id,
position=position,
radius=0.12,
)
)
```

After, we have added the agents. We’ve got everything needed to start a simulation. Here, we will iterate, as long as there are agents inside the simulation, e.g., some agents have not yet reached the exit. At the end of the simulation we need to explicitly close the output file which writes all currently buffered data.

```text
while (
simulation_cfsm.agent_count() > 0
and simulation_cfsm.iteration_count() < 10000
):
simulation_cfsm.iterate()
simulation_cfsm._writer.close()
```

Now, every agent has left the simulation. Let’s have a look at the result:

We have set up a first simple simulation with JuPedSim. The results are saved in trajectory files, which can be used for further analyzes. For more examples, how to set up simulations have a look at the following notebooks:

- [Movement around corners](corner.html)
- [Movement through bottlenecks](double-bottleneck.html)
- [How to work with Journeys](journey.html)
- [Lane formation in bi-directional flow](lane-formation.html)
- [Modelling Motivation](motivation.html)
- [Waiting in Queues](queues_waiting.html)
- [How Route Choice can Impact Evacuation Times](../concepts/routing.html#routing)
- [Simulating Single-File Movement](single-file.html)

We would love to hear some [feedback](https://www.github.com/PedestrianDynamics/jupedsim/discussions) from you!

## Comparison

After simulating a bottleneck scenario with the initial positions as in the experimental setup, we now want to compare the simulation results with the experiment results. The first step here, is to have a look at the trajectories of both: ![](../_images/d25030dfe07f4c485116717b4b22914695bc4b9c8130dd6dbaca4494ece3f793.png) But we do not only want to have a qualitative comparision, but also a quantitive one. We will use [PedPy](https://pedpy.readthedocs.io) for this analysis, it is a Python library designed for analysing pedestrian movement data. So, we want to compare the flow of the data sets at the bottleneck. First, we create a measurement line at the beginning of the bottleneck:

```text
import pedpy
measurement_line = pedpy.MeasurementLine([(0.35, 0), (-0.35, 0)])
```

![](../_images/c0c0be219c888de044a74a990adfe763f0385a13b2eee6f8aebd25c40f1e2d41.png) For this line we can then compute the flow:

```text
import pedpy
nt_experiment, _ = pedpy.compute_n_t(
traj_data=experimental_trajectories,
measurement_line=measurement_line,
)
nt_cfsm, _ = pedpy.compute_n_t(
traj_data=cfsm_data,
measurement_line=measurement_line,
)
```

The results can be seen here: ![](../_images/3cceeaf8fe2fb28394e50614d19545adfc891a795bae844f4b4cd0ca01e6decb.png)
