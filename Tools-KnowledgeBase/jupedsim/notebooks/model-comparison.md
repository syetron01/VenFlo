# Comparative Analysis of Pedestrian Dynamics Models

## Objective

This notebook compares four pedestrian dynamics models by simulating agent behavior in a structured environment. Using simplified scenarios, we analyze how each model handles navigation, obstacle avoidance, and agent interactions. This comparison reveals the strengths and weaknesses of each approach, helping inform model selection when using JuPedSim. When choosing a pedestrian dynamics model in JuPedSim, the decision largely depends on the specific scenario you want to simulate or the behavior you want to reproduce. The available models can be divided into two main categories: force-based and velocity-based models, each with their own strengths and limitations.

### Force-Based Models

Force-based models, which include the Social Force Model (SFM) and the Generalized Centrifugal Force Model (GCFM), excel at simulating physical interactions between pedestrians. These models are particularly effective at capturing pushing behavior in dense crowds, making them ideal for evacuation scenarios or situations where physical contact between pedestrians is common. The GCFM offers some improvements over the basic SFM, particularly in handling body shape effects.

### Velocity-Based Models

On the other hand, velocity-based models like the Collision-Free Model (CFM) and the Anticipation Velocity Model (AVM) are better suited for normal walking situations where collision avoidance is the primary concern. These models typically produce smoother, more realistic trajectories in regular-density scenarios. The AVM, in particular, stands out for its superior collision avoidance capabilities and ability to reproduce lane formation behavior, as demonstrated in [recent research](https://doi.org/10.1016/j.trc.2021.103464).

### Computational Efficiency

When it comes to computational efficiency, velocity-based models generally have an advantage. The CFM offers the fastest execution times, while the AVM provides a good balance between computational efficiency and realistic behavior simulation. Force-based models, while more computationally intensive, are necessary when accurate physical interaction modeling is crucial.

### Model Selection Guidance

The choice of model ultimately comes down to your specific requirements:

- Force-based models (SFM, GCFM): Best for emergency evacuations or crowded environments with significant physical interactions.
- Velocity-based models (AVM): Ideal for typical pedestrian scenarios requiring smooth navigation and realistic avoidance behavior.
- Collision-Free Model (CFM): Suitable when computational resources are limited and physical interactions are not critical.

The key is to understand that no single model is universally superior—each has its place depending on the specific requirements of your simulation scenario. So as a final facit, which model to use? The answer is: it depends.

## Models Under Investigation

In this notebooks the models compared are:

1.  [Collision-Free Speed Model (CSM):](https://pedestriandynamics.org/models/collision_free_speed_model/) A velocity-based model focused on ensuring agents move without collisions by dynamically adjusting their speeds.
2.  [Anticipation Velocity Model (AVM):](https://doi.org/10.1016/j.trc.2021.103464) A model that incorporates anticipation and reaction times, allowing agents to predict and avoid potential collisions.
3.  [Social Force Model (SFM):](https://pedestriandynamics.org/models/social_force_model/) A force-based model where agents are influenced by attractive forces toward goals and repulsive forces from obstacles and other agents.
4.  [Generalized Centrifugal Force Model (GCFM):](https://pedestriandynamics.org/models/generalized_centrifugal_force_model/) An enhanced force-based model where agents experience centrifugal forces to better simulate realistic avoidance behavior.

> Note: All models are utilized with their default parameter settings as defined in JuPedSim.

## Scenario 1: Crossing Paths in Rooms

Four agents navigate between interconnected rooms with obstacles. Each agent aims to reach the diagonally opposite goal. Agents are expected to plan paths around obstacles while interacting with other agents in the corridors. ![](../_images/da8860c5039b8723cb58b5b36b693e57c3e8255623fcbbc811a2cfb02b72ab30.png)

### CSM Simulation

```text
model = "CFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.CollisionFreeSpeedModelV2(),
jps.CollisionFreeSpeedModelV2AgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=5000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 13.43 s
```

### AVM Simulation

```text
model = "AVM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.AnticipationVelocityModel(),
jps.AnticipationVelocityModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=5000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 14.30 s
```

### SFM Simulation

```text
model = "SFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.SocialForceModel(),
jps.SocialForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=5000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
/tmp/ipykernel_3095/1762482793.py:49: DeprecationWarning: 'desiredSpeed' is deprecated, use 'desired_speed' instead.
agent_parameters(
```

```text
Evacuation time: 24.16 s
```

### GCFM Simulation

```text
model = "GCFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.GeneralizedCentrifugalForceModel(),
jps.GeneralizedCentrifugalForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=5000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 32.01 s
```

### Evacuation times

![](../_images/488f4a5bc4d76ef2721b0745685faff16b7f3ecbdb65dcf4acdd9c638708c238.png)

## Scenario 2: Following Behavior

A single-line setup where one agent follows another slower-moving agent, testing how the models handle speed adjustments and eventually overtaking. ![](../_images/b25665a2604a6ad21cfc5c20c4577d77fa6f4832d25c67960f2a61fd3371bd9e.png)

### CSM Simulation

```text
model = "CFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.CollisionFreeSpeedModelV2(),
jps.CollisionFreeSpeedModelV2AgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 20.00 s
```

### AVM Simulation

```text
model = "AVM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.AnticipationVelocityModel(),
jps.AnticipationVelocityModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 20.00 s
```

### SFM Simulation

```text
model = "SFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.SocialForceModel(),
jps.SocialForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
/tmp/ipykernel_3095/1762482793.py:49: DeprecationWarning: 'desiredSpeed' is deprecated, use 'desired_speed' instead.
agent_parameters(
```

```text
Evacuation time: 14.51 s
```

### GCFM Simulation

```text
model = "GCFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.GeneralizedCentrifugalForceModel(),
jps.GeneralizedCentrifugalForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 20.00 s
```

## Scenario 3: Head-on Encounter

Two agents approach each other on a straight line, evaluating how different models resolve direct confrontation and determine which agent yields or how they negotiate passing space. ![](../_images/05dfac7c6697f11f591dd295a6b028995abb48d1e387c79a875bbaee5f9a81c2.png)

### CSM Simulation

```text
model = "CFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.CollisionFreeSpeedModelV2(),
jps.CollisionFreeSpeedModelV2AgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 20.00 s
```

### AVM Simulation

```text
model = "AVM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.AnticipationVelocityModel(),
jps.AnticipationVelocityModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 8.22 s
```

### SFM Simulation

```text
model = "SFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.SocialForceModel(),
jps.SocialForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
/tmp/ipykernel_3095/1762482793.py:49: DeprecationWarning: 'desiredSpeed' is deprecated, use 'desired_speed' instead.
agent_parameters(
```

```text
Evacuation time: 20.00 s
```

### GCFM Simulation

```text
model = "GCFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.GeneralizedCentrifugalForceModel(),
jps.GeneralizedCentrifugalForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=5000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 26.77 s
```

### Evacuation times

![](../_images/cceffcb64072beae3943bf9bd41bc9ffa6d72178665764ee90f32b576c4e1be7.png)

## Scenario 4: Perpendicular Crossing

Two agents move on intersecting paths - one traveling upward and another moving left to right - creating a potential collision point. This tests how models handle collision avoidance when agents approach at right angles. ![](../_images/084cf8931da15faba9c91985ae28dc00e5c5118534978c3c4aa020a82cc48127.png)

### CSM Simulation

```text
model = "CFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.CollisionFreeSpeedModelV2(),
jps.CollisionFreeSpeedModelV2AgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 9.33 s
```

### AVM Simulation

```text
model = "AVM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.AnticipationVelocityModel(),
jps.AnticipationVelocityModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 7.51 s
```

### SFM Simulation

```text
model = "SFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.SocialForceModel(),
jps.SocialForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 10.20 s
```

```text
/tmp/ipykernel_3095/1762482793.py:49: DeprecationWarning: 'desiredSpeed' is deprecated, use 'desired_speed' instead.
agent_parameters(
```

### GCFM Simulation

```text
model = "GCFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.GeneralizedCentrifugalForceModel(),
jps.GeneralizedCentrifugalForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 12.99 s
```

### Evacuation times

![](../_images/1dd309320206e51da09e6c372fad6e770c498d70f8c1ed11b598801ef70740a2.png)

## Scenario 5: Movement of individuals in a bottleneck

Agents are initialized in a semicircular formation surrounding a bottleneck. For reference, see [this experiment](https://ped.fz-juelich.de/da/doku.php?id=bottleneck_individuals). ![](../_images/adbad52c90e51d72bbb1b956bf2ff307e33e920f080f5a3d048c10be1360707f.png)

### CSM Simulation

```text
model = "CFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.CollisionFreeSpeedModelV2(),
jps.CollisionFreeSpeedModelV2AgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 10.18 s
```

### AVM Simulation

```text
model = "AVM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.AnticipationVelocityModel(),
jps.AnticipationVelocityModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 12.21 s
```

### SFM Simulation

```text
model = "SFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.SocialForceModel(),
jps.SocialForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
/tmp/ipykernel_3095/1762482793.py:49: DeprecationWarning: 'desiredSpeed' is deprecated, use 'desired_speed' instead.
agent_parameters(
```

```text
Evacuation time: 20.00 s
```

### GCFM Simulation

```text
model = "GCFM"
trajectory_file = f"{model}.sqlite"
simulation = initialize_simulation(
jps.GeneralizedCentrifugalForceModel(),
jps.GeneralizedCentrifugalForceModelAgentParameters,
geometry,
goals,
positions,
speeds,
trajectory_file,
)
times_dict[model] = run_simulation(simulation, max_iterations=2000)
trajectories, walkable_area = read_sqlite_file(trajectory_file)
animate(
trajectories,
walkable_area,
title_note=model,
every_nth_frame=5,
width=width,
height=height,
)
```

```text
Evacuation time: 20.00 s
```

### Evacuation times

![](../_images/d2536baabbef0b176a36e7ee73c4d13825b11f85f07acc9c4f1d8480096d4bf8.png)
