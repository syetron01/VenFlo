# jupedsim

## Package Contents

### Classes

|  |  |
|----|----|
| [`Agent`](#jupedsim.Agent "jupedsim.Agent") | Represents an Agent in the simulation. |
| [`AnticipationVelocityModel`](#jupedsim.AnticipationVelocityModel "jupedsim.AnticipationVelocityModel") | Anticipation Velocity Model (AVM). |
| [`AnticipationVelocityModelAgentParameters`](#jupedsim.AnticipationVelocityModelAgentParameters "jupedsim.AnticipationVelocityModelAgentParameters") | Agent parameters for Anticipation Velocity Model (AVM). |
| [`AnticipationVelocityModelState`](#jupedsim.AnticipationVelocityModelState "jupedsim.AnticipationVelocityModelState") |  |
| [`BuildInfo`](#jupedsim.BuildInfo "jupedsim.BuildInfo") |  |
| [`CollisionFreeSpeedModel`](#jupedsim.CollisionFreeSpeedModel "jupedsim.CollisionFreeSpeedModel") | Collision Free Speed Model |
| [`CollisionFreeSpeedModelAgentParameters`](#jupedsim.CollisionFreeSpeedModelAgentParameters "jupedsim.CollisionFreeSpeedModelAgentParameters") | Agent parameters for Collision Free Speed Model. |
| [`CollisionFreeSpeedModelState`](#jupedsim.CollisionFreeSpeedModelState "jupedsim.CollisionFreeSpeedModelState") |  |
| [`CollisionFreeSpeedModelV2`](#jupedsim.CollisionFreeSpeedModelV2 "jupedsim.CollisionFreeSpeedModelV2") | Collision Free Speed Model V2 |
| [`CollisionFreeSpeedModelV2AgentParameters`](#jupedsim.CollisionFreeSpeedModelV2AgentParameters "jupedsim.CollisionFreeSpeedModelV2AgentParameters") | Agent parameters for Collision Free Speed Model V2. |
| [`CollisionFreeSpeedModelV2State`](#jupedsim.CollisionFreeSpeedModelV2State "jupedsim.CollisionFreeSpeedModelV2State") |  |
| [`CollisionFreeSpeedModelV3`](#jupedsim.CollisionFreeSpeedModelV3 "jupedsim.CollisionFreeSpeedModelV3") | Collision Free Speed Model V3 |
| [`CollisionFreeSpeedModelV3AgentParameters`](#jupedsim.CollisionFreeSpeedModelV3AgentParameters "jupedsim.CollisionFreeSpeedModelV3AgentParameters") | Agent parameters for Collision Free Speed Model V3. |
| [`CollisionFreeSpeedModelV3State`](#jupedsim.CollisionFreeSpeedModelV3State "jupedsim.CollisionFreeSpeedModelV3State") |  |
| [`ExitStage`](#jupedsim.ExitStage "jupedsim.ExitStage") | Models an exit. |
| [`GeneralizedCentrifugalForceModel`](#jupedsim.GeneralizedCentrifugalForceModel "jupedsim.GeneralizedCentrifugalForceModel") | Parameters for Generalized Centrifugal Force Model |
| [`GeneralizedCentrifugalForceModelAgentParameters`](#jupedsim.GeneralizedCentrifugalForceModelAgentParameters "jupedsim.GeneralizedCentrifugalForceModelAgentParameters") | Parameters required to create an Agent in the Generalized Centrifugal Force |
| [`GeneralizedCentrifugalForceModelState`](#jupedsim.GeneralizedCentrifugalForceModelState "jupedsim.GeneralizedCentrifugalForceModelState") |  |
| [`Geometry`](#jupedsim.Geometry "jupedsim.Geometry") | Geometry object representing the area agents can move on. |
| [`JourneyDescription`](#jupedsim.JourneyDescription "jupedsim.JourneyDescription") | Used to describe a journey for construction by the `Simulation`. |
| [`NotifiableQueueStage`](#jupedsim.NotifiableQueueStage "jupedsim.NotifiableQueueStage") | Models a queue where agents can wait until notified. |
| [`Recording`](#jupedsim.Recording "jupedsim.Recording") |  |
| [`RecordingAgent`](#jupedsim.RecordingAgent "jupedsim.RecordingAgent") | Data for a single agent at a single frame. |
| [`RecordingFrame`](#jupedsim.RecordingFrame "jupedsim.RecordingFrame") | A single frame from the simulation. |
| [`RoutingEngine`](#jupedsim.RoutingEngine "jupedsim.RoutingEngine") | RoutingEngine to compute the shortest paths with navigation meshes. |
| [`Simulation`](#jupedsim.Simulation "jupedsim.Simulation") | Defines a simulation of pedestrian movement over a continuous walkable area. |
| [`SocialForceModel`](#jupedsim.SocialForceModel "jupedsim.SocialForceModel") | Parameters for Social Force Model |
| [`SocialForceModelAgentParameters`](#jupedsim.SocialForceModelAgentParameters "jupedsim.SocialForceModelAgentParameters") | Parameters required to create an Agent in the Social Force Model. |
| [`SocialForceModelState`](#jupedsim.SocialForceModelState "jupedsim.SocialForceModelState") |  |
| [`SqliteTrajectoryWriter`](#jupedsim.SqliteTrajectoryWriter "jupedsim.SqliteTrajectoryWriter") | Write trajectory data into a sqlite db |
| [`TrajectoryWriter`](#jupedsim.TrajectoryWriter "jupedsim.TrajectoryWriter") | Interface for trajectory serialization |
| [`Transition`](#jupedsim.Transition "jupedsim.Transition") | Describes the Transition at a stage. |
| [`WaitingSetStage`](#jupedsim.WaitingSetStage "jupedsim.WaitingSetStage") | Models a set of waiting positions that can be activated or deactivated. |
| [`WaitingSetState`](#jupedsim.WaitingSetState "jupedsim.WaitingSetState") | Create a collection of name/value pairs. |
| [`WarpDriverModel`](#jupedsim.WarpDriverModel "jupedsim.WarpDriverModel") | Parameters for WarpDriver Model. |
| [`WarpDriverModelAgentParameters`](#jupedsim.WarpDriverModelAgentParameters "jupedsim.WarpDriverModelAgentParameters") | Parameters required to create an Agent in the WarpDriver Model. |
| [`WarpDriverModelState`](#jupedsim.WarpDriverModelState "jupedsim.WarpDriverModelState") | State of an agent using the WarpDriver Model. |
| [`WaypointStage`](#jupedsim.WaypointStage "jupedsim.WaypointStage") | Models a waypoint. |

### Functions

|  |  |
|----|----|
| [`distribute_by_density`](#jupedsim.distribute_by_density "jupedsim.distribute_by_density")(→ list\[tuple\[float, float\]\]) | Generates randomized 2D coordinates based on a desired agent density per |
| [`distribute_by_number`](#jupedsim.distribute_by_number "jupedsim.distribute_by_number")(→ list\[tuple\[float, float\]\]) | Generates specified number of randomized 2D coordinates. |
| [`distribute_by_percentage`](#jupedsim.distribute_by_percentage "jupedsim.distribute_by_percentage")(\*, polygon, percent, ...\[, ...\]) | Generates randomized 2D coordinates that fill the specified area to a |
| [`distribute_in_circles_by_density`](#jupedsim.distribute_in_circles_by_density "jupedsim.distribute_in_circles_by_density")(→ list\[tuple\[float, ...) | Generates randomized 2D coordinates in a user defined number of rings |
| [`distribute_in_circles_by_number`](#jupedsim.distribute_in_circles_by_number "jupedsim.distribute_in_circles_by_number")(→ list\[tuple\[float, ...) | Generates randomized 2D coordinates in a user defined number of rings. |
| [`distribute_until_filled`](#jupedsim.distribute_until_filled "jupedsim.distribute_until_filled")(→ list\[tuple\[float, float\]\]) | Generates randomized 2D coordinates that fill the specified area. |
| [`get_build_info`](#jupedsim.get_build_info "jupedsim.get_build_info")(→ BuildInfo) | Get build information about jupedsim. |
| [`set_debug_callback`](#jupedsim.set_debug_callback "jupedsim.set_debug_callback")(→ None) | Set receiver for debug messages. |
| [`set_error_callback`](#jupedsim.set_error_callback "jupedsim.set_error_callback")(→ None) | Set receiver for error messages. |
| [`set_info_callback`](#jupedsim.set_info_callback "jupedsim.set_info_callback")(→ None) | Set receiver for info messages. |
| [`set_warning_callback`](#jupedsim.set_warning_callback "jupedsim.set_warning_callback")(→ None) | Set receiver for warning messages. |

### Attributes

|  |  |
|----|----|
| [`Hdf5TrajectoryWriter`](#jupedsim.Hdf5TrajectoryWriter "jupedsim.Hdf5TrajectoryWriter") |  |
| `__commit__` | Commit id that was used to build this module. |
| `__compiler__` | Id of the compiler used to build the native portion of this module. |
| `__version__` | The version of this module. |

exception AgentNumberError(message)[\[source\]](../../_modules/jupedsim/distributions.html#AgentNumberError)
Bases: [`Exception`](https://docs.python.org/3/library/exceptions.html#Exception "(in Python v3.14)") Common base class for all non-exit exceptions.

message

exception IncorrectParameterError(message)[\[source\]](../../_modules/jupedsim/distributions.html#IncorrectParameterError)
Bases: [`Exception`](https://docs.python.org/3/library/exceptions.html#Exception "(in Python v3.14)") Common base class for all non-exit exceptions.

message

exception NegativeValueError(message)[\[source\]](../../_modules/jupedsim/distributions.html#NegativeValueError)
Bases: [`Exception`](https://docs.python.org/3/library/exceptions.html#Exception "(in Python v3.14)") Common base class for all non-exit exceptions.

message

exception OverlappingCirclesError(message)[\[source\]](../../_modules/jupedsim/distributions.html#OverlappingCirclesError)
Bases: [`Exception`](https://docs.python.org/3/library/exceptions.html#Exception "(in Python v3.14)") Common base class for all non-exit exceptions.

message

class Agent(backing)[\[source\]](../../_modules/jupedsim/agent.html#Agent)
Represents an Agent in the simulation. Agent objects are always retrieved from the simulation and never created directly. Agents can be accessed with:

```text
# a specific agent
sim.agent(id)
# all agents as iterator
sim.agents()
# agents in a specific distance to a point as iterator
sim.agents_in_range(position, distance)
# agents in a polygon as iterator
sim.agents_in_polygon(polygon)
```

Note You need to be aware that currently there are no checks done when setting properties on an Agent instance. For example it is possible to set an Agent position outside the walkable area of the Simulation resulting in a crash.

property id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")
Numeric id of the agent in this simulation.

property journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")
Id of the `JourneyDescription` the agent is currently following.

property model: jupedsim.models.generalized_centrifugal_force.GeneralizedCentrifugalForceModelState \| jupedsim.models.collision_free_speed.CollisionFreeSpeedModelState \| jupedsim.models.collision_free_speed_v2.CollisionFreeSpeedModelV2State \| jupedsim.models.collision_free_speed_v3.CollisionFreeSpeedModelV3State \| jupedsim.models.anticipation_velocity_model.AnticipationVelocityModelState \| jupedsim.models.social_force.SocialForceModelState \| jupedsim.models.warp_driver.WarpDriverModelState
Access model specific state of this agent.

property orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]
Orientation of the agent.

property position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]
Position of the agent.

property stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")
Id of the `Stage` the Agent is currently targeting.

property target: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]
Current target of the agent. Can be used to directly steer an agent towards the given coordinate. This will bypass the strategical and tactical level, but the operational level will still be active. Important If the agent is not in a Journey with a DirectSteering stage, any change will be ignored. Important When setting the target, the given coordinates must lie within the walkable area. Otherwise, an error will be thrown at the next iteration call.

Returns:
Current target of the agent.

class AnticipationVelocityModel[\[source\]](../../_modules/jupedsim/models/anticipation_velocity_model.html#AnticipationVelocityModel)
Anticipation Velocity Model (AVM). The AVM incorporates pedestrian anticipation, divided into three phases: 1. Perception of the current situation. 2. Prediction of future situations. 3. Strategy selection leading to action. This model quantitatively reproduces bidirectional pedestrian flow by accounting for: - Anticipation of changes in neighboring pedestrians’ positions. - The strategy of following others’ movement. The AVM is a model that takes into consideration

> the anticipation of pedestrians. For this, the process of anticipation is divided into three parts: - perception of the actual situation, - prediction of a future situation and - selection of a strategy leading to action.

A general description of the AVM can be found in the originating publication <https://doi.org/10.1016/j.trc.2021.103464>

pushout_strength
The pushout mechanism ensures agents maintain a safe distance

from walls by adding a small outward component to their movement when within the

critical wall distance. This outward component, scaled by \`pushoutStrength\`,

combines with the parallel component of the agent's direction to create smooth,

gliding behavior along walls.

rng_seed
seed value of internally used rng. If not explicitly set this value will be chosen randomly.

pushout_strength: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3

rng_seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")

class AnticipationVelocityModelAgentParameters[\[source\]](../../_modules/jupedsim/models/anticipation_velocity_model.html#AnticipationVelocityModelAgentParameters)
Agent parameters for Anticipation Velocity Model (AVM). See publication for more details about this model <https://doi.org/10.1016/j.trc.2021.103464> Note Instances of this type are copied when creating the agent, you can safely create one instance of this type and modify it between calls to add_agent E.g.:

```text
positions = [...] # List of initial agent positions
params = AnticipationVelocityModelAgentParameters(desired_speed=0.9) # all agents are slower
for p in positions:
params.position = p
sim.add_agent(params)
```

position
Position of the agent.

time_gap
Time constant that describe how fast pedestrian close gaps.

desired_speed
Maximum speed of the agent.

radius
Radius of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

strength_neighbor_repulsion
Strength of the repulsion from neighbors

range_neighbor_repulsion
Range of the repulsion from neighbors

wall_buffer_distance
Buffer distance of agents to the walls.

anticipation_time
Anticipation time of an agent.

reaction_time
reaction time of an agent to change its direction.

anticipation_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

reaction_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0

time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.06

wall_buffer_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

class AnticipationVelocityModelState(backing)[\[source\]](../../_modules/jupedsim/models/anticipation_velocity_model.html#AnticipationVelocityModelState)
property anticipation_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Anticipation time of this agent.

property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Radius of this agent.

property range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Range of the repulsion from neighbors of this agent.

property reaction_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Reaction time of this agent.

property strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Strength of the repulsion from neighbors of this agent.

property time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property wall_buffer_distance
Wall buffer distance of agent to walls.

class BuildInfo[\[source\]](../../_modules/jupedsim/library.html#BuildInfo)
property compiler: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")
Compiler the native code was compiled with.

Returns:
Compiler identification.

property compiler_version: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")
Compiler version the native code was compiled with.

Returns:
Compiler version number.

property git_branch: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")
Branch this commit was crated from.

Returns:
name of the branch this version was build from.

property git_commit_date: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")
Date this commit was created.

Returns:
Date the commit of this version as string.

property git_commit_hash: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")
SHA1 commit hash of this version.

Returns:
SHA1 of this version.

property library_version: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")

class CollisionFreeSpeedModel[\[source\]](../../_modules/jupedsim/models/collision_free_speed.html#CollisionFreeSpeedModel)
Collision Free Speed Model A general description of the Collision Free Speed Model can be found in the originating publication <https://arxiv.org/abs/1512.05597> A more detailed description can be found at <https://pedestriandynamics.org/models/collision_free_speed_model/>

strength_neighbor_repulsion
Strength of the repulsion from neighbors

range_neighbor_repulsion
Range of the repulsion from neighbors

strength_geometry_repulsion
Strength of the repulsion from geometry boundaries

range_geometry_repulsion
Range of the repulsion from geometry boundaries

range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.02

range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 5.0

strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0

class CollisionFreeSpeedModelAgentParameters(\*, position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0, desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2, radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2, journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None)[\[source\]](../../_modules/jupedsim/models/collision_free_speed.html#CollisionFreeSpeedModelAgentParameters)
Agent parameters for Collision Free Speed Model. See the scientific publication for more details about this model <https://arxiv.org/abs/1512.05597> Note Instances of this type are copied when creating the agent, you can safely create one instance of this type and modify it between calls to add_agent E.g.:

```text
positions = [...] # List of initial agent positions
params = CollisionFreeSpeedModelAgentParameters(desired_speed=0.9) # all agents are slower
for p in positions:
params.position = p
sim.add_agent(params)
```

position
Position of the agent.

time_gap
Time constant that describe how fast pedestrian close gaps.

desired_speed
Maximum speed of the agent.

radius
Radius of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

class CollisionFreeSpeedModelState(backing)[\[source\]](../../_modules/jupedsim/models/collision_free_speed.html#CollisionFreeSpeedModelState)
property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Radius of this agent.

property time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Maximum speed of this agent.

class CollisionFreeSpeedModelV2[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v2.html#CollisionFreeSpeedModelV2)
Collision Free Speed Model V2 This is a variation of the Collision Free Speed Model where geometry and neighbor repulsion are individual agent parameters instead of global parameters. A general description of the Collision Free Speed Model can be found in the originating publication <https://arxiv.org/abs/1512.05597> A more detailed description can be found at <https://pedestriandynamics.org/models/collision_free_speed_model/>

class CollisionFreeSpeedModelV2AgentParameters(\*, position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0, desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2, v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2, journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0, range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1, strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 5.0, range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.02)[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v2.html#CollisionFreeSpeedModelV2AgentParameters)
Agent parameters for Collision Free Speed Model V2. See the scientific publication for more details about this model <https://arxiv.org/abs/1512.05597> Note Instances of this type are copied when creating the agent, you can safely create one instance of this type and modify it between calls to add_agent E.g.:

```text
positions = [...] # List of initial agent positions
params = CollisionFreeSpeedModelV2AgentParameters(desired_speed=0.9) # all agents are slower
for p in positions:
params.position = p
sim.add_agent(params)
```

position
Position of the agent.

time_gap
Time constant that describe how fast pedestrian close gaps.

desired_speed
Maximum speed of the agent.

radius
Radius of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

strength_neighbor_repulsion
Strength of the repulsion from neighbors

range_neighbor_repulsion
Range of the repulsion from neighbors

strength_geometry_repulsion
Strength of the repulsion from geometry boundaries

range_geometry_repulsion
Range of the repulsion from geometry boundaries

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.02

range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 5.0

strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0

time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

class CollisionFreeSpeedModelV2State(backing)[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v2.html#CollisionFreeSpeedModelV2State)
property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Radius of this agent.

property range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Range of the repulsion from geometry boundaries of this agent.

property range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Range of the repulsion from neighbors of this agent.

property strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Strength of the repulsion from geometry boundaries of this agent.

property strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Strength of the repulsion from neighbors of this agent.

property time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Maximum speed of this agent.

class CollisionFreeSpeedModelV3[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v3.html#CollisionFreeSpeedModelV3)
Collision Free Speed Model V3 This variant keeps per-agent interaction parameters and uses bounded rotational steering around the desired direction.

class CollisionFreeSpeedModelV3AgentParameters(\*, position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0, desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2, v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2, journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0, strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0, range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1, strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 5.0, range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.02, range_x_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 20.0, range_y_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0, theta_max_upper_bound: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.57, agent_buffer: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.0)[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v3.html#CollisionFreeSpeedModelV3AgentParameters)
Agent parameters for Collision Free Speed Model V3. V3 separates direction and speed updates: the walking direction is obtained by rotating a reference direction (the desired direction bent by wall repulsion) toward the side opposite the most relevant forward neighbor, while the walking speed is computed from a scalar spacing using the optimal-velocity relation. The heading angle is relaxed in time to suppress jitter. Note Instances of this type are copied when creating the agent, you can safely create one instance of this type and modify it between calls to `add_agent`. E.g.:

```text
positions = [...] # List of initial agent positions
params = CollisionFreeSpeedModelV3AgentParameters(desired_speed=0.9)
for p in positions:
params.position = p
sim.add_agent(params)
```

position
Position of the agent.

time_gap
Time constant that describes how fast a pedestrian closes gaps.

desired_speed
Maximum (free) walking speed of the agent.

radius
Radius of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

strength_neighbor_repulsion
Maximum turning angle authority (clamped against `theta_max_upper_bound`).

range_neighbor_repulsion
Base perception range; combined with the scale factors below to form the anisotropic decay lengths `r_x = range_neighbor_repulsion * range_x_scale` and `r_y = range_neighbor_repulsion * range_y_scale`.

strength_geometry_repulsion
Strength of wall repulsion that bends the reference direction.

range_geometry_repulsion
Decay length of wall repulsion.

range_x_scale
Longitudinal aspect factor for the perception field.

range_y_scale
Lateral aspect factor for the perception field.

theta_max_upper_bound
Hard upper bound on the per-step turning angle.

agent_buffer
Buffer distance subtracted from spacing in the optimal-velocity relation; shifts the speed-zero point to a positive spacing.

agent_buffer: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.0

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.02

range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

range_x_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 20.0

range_y_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 5.0

strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 8.0

theta_max_upper_bound: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.57

time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.0

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

class CollisionFreeSpeedModelV3State(backing)[\[source\]](../../_modules/jupedsim/models/collision_free_speed_v3.html#CollisionFreeSpeedModelV3State)
property agent_buffer: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property range_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property range_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property range_x_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property range_y_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property theta_max_upper_bound: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property time_gap: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

class ExitStage(backing)[\[source\]](../../_modules/jupedsim/stages.html#ExitStage)
Models an exit. Agents entering the polygon defining the exit will be removed at the beginning of the next iteration, i.e. agents will be inside the specified polygon for one frame.

count_targeting()[\[source\]](../../_modules/jupedsim/stages.html#ExitStage.count_targeting)
Returns:
Number of agents currently targeting this stage.

class GeneralizedCentrifugalForceModel[\[source\]](../../_modules/jupedsim/models/generalized_centrifugal_force.html#GeneralizedCentrifugalForceModel)
Parameters for Generalized Centrifugal Force Model All attributes are initialized with reasonably good defaults.

strength_neighbor_repulsion
Strength of the repulsion from neighbors

strength_geometry_repulsion
Strength of the repulsion from geometry boundaries

max_neighbor_interaction_distance
cut-off-radius for ped-ped repulsion (r_c in FIG. 7)

max_geometry_interaction_distance
cut-off-radius for ped-wall repulsion (r_c in FIG. 7)

max_neighbor_interpolation_distance
distance of interpolation of repulsive force for ped-ped interaction (r_eps in FIG. 7)

max_geometry_interpolation_distance
distance of interpolation of repulsive force for ped-wall interaction (r_eps in FIG. 7)

max_neighbor_repulsion_force
maximum of the repulsion force for ped-ped interaction by contact of ellipses (f_m in FIG. 7)

max_geometry_repulsion_force
maximum of the repulsion force for ped-wall interaction by contact of ellipses (f_m in FIG. 7)

max_geometry_interaction_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2

max_geometry_interpolation_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

max_geometry_repulsion_force: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 3

max_neighbor_interaction_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2

max_neighbor_interpolation_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.1

max_neighbor_repulsion_force: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 9

strength_geometry_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

strength_neighbor_repulsion: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3

class GeneralizedCentrifugalForceModelAgentParameters(\*, speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.0, desired_direction: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (1.0, 0.0), journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1, stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1, mass: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1, tau: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5, desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2, a_v: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1, a_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2, b_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2, b_max: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.4, v0=None, e0=None)[\[source\]](../../_modules/jupedsim/models/generalized_centrifugal_force.html#GeneralizedCentrifugalForceModelAgentParameters)
Parameters required to create an Agent in the Generalized Centrifugal Force Model. See the scientific publication for more details about this model <https://arxiv.org/abs/1008.4297> Note Instances of this type are copied when creating the agent, you can safely create one instance of this type and modify it between calls to add_agent E.g.:

```text
positions = [...] # List of initial agent positions
params = GeneralizedCentrifugalForceModelAgentParameters(speed=0.9) # all agents are slower
for p in positions:
params.position = p
sim.add_agent(params)
```

speed
Speed of the agent.

desired_direction
Desired direction of the agent.

position
Position of the agent.

orientation
Orientation of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

mass
Mass of the agent.

tau
Time constant that describes how fast the agent accelerates to its desired speed (v0).

desired_speed
Maximum speed of the agent.

a_v
Stretch of the ellipsis semi-axis along the movement vector.

a_min
Minimum length of the ellipsis semi-axis along the movement vector.

b_min
Minimum length of the ellipsis semi-axis orthogonal to the movement vector.

b_max
Maximum length of the ellipsis semi-axis orthogonal to the movement vector.

a_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

a_v: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1

b_max: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.4

b_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

desired_direction: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

property e0: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1

mass: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1

orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (1.0, 0.0)

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.0

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1

tau: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5

class GeneralizedCentrifugalForceModelState(backing)[\[source\]](../../_modules/jupedsim/models/generalized_centrifugal_force.html#GeneralizedCentrifugalForceModelState)
property a_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Minimum length of the ellipsis semi-axis along the movement vector.

property a_v: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Stretch of the ellipsis semi-axis along the movement vector.

property b_max: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Maximum length of the ellipsis semi-axis orthogonal to the movement vector.

property b_min: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Minimum length of the ellipsis semi-axis orthogonal to the movement vector.

property desired_direction: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired direction of this agent.

property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property e0: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]
Desired direction of this agent.

property speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Speed of this agent.

property tau: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property v0: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Maximum speed of this agent.

class Geometry(obj: jupedsim.native.Geometry)[\[source\]](../../_modules/jupedsim/geometry.html#Geometry)
Geometry object representing the area agents can move on. Gain access to the simulation’s walkable area by calling:

```text
sim.get_geometry()
```

as_wkt() → [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/geometry.html#Geometry.as_wkt)
\_summary\_

Returns:
\_description\_

Return type:
String

boundary() → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/geometry.html#Geometry.boundary)
Access the boundary polygon of the walkable area.

Returns:
List of 2d points describing the polygon.

holes() → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\]\][\[source\]](../../_modules/jupedsim/geometry.html#Geometry.holes)
Access holes (inner boundaries) of the walkable area.

Returns:
A list of polygons forming holes inside the boundary.

class JourneyDescription(stage_ids: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\] \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None)[\[source\]](../../_modules/jupedsim/journey.html#JourneyDescription)
Used to describe a journey for construction by the `Simulation`. A Journey describes the desired stations an agent should take when moving through the simulation space. A journey is described by a graph of stages (nodes) and transitions (edges). See `Transition` for an overview of the possible transitions.

add(stages: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\]) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/journey.html#JourneyDescription.add)
Add additional stage or stages.

Parameters:
stages – A single stage id or a list of stage ids.

set_transition_for_stage(stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"), transition: [Transition](#jupedsim.Transition "jupedsim.Transition")) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/journey.html#JourneyDescription.set_transition_for_stage)
Set a new transition for the specified stage. Any prior set transition for this stage will be removed.

Parameters:
- stage_id – id of the stage to set the transition for.
- transition – transition to set

class NotifiableQueueStage(backing)[\[source\]](../../_modules/jupedsim/stages.html#NotifiableQueueStage)
Models a queue where agents can wait until notified. The queues waiting positions are predefined and agents will wait on the first empty position. When agents leave the queue the remaining waiting agents move up. If there are more agents trying to enqueue than there are waiting positions defined the overflow agents will wait at the last waiting position in the queue. Note This type is used to interact with an already created stage. To create a stage of this type see `Simulation`

count_enqueued() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#NotifiableQueueStage.count_enqueued)
Returns:
Number of agents currently enqueued at this stage.

count_targeting() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#NotifiableQueueStage.count_targeting)
Returns:
Number of agents currently targeting this stage.

enqueued() → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\][\[source\]](../../_modules/jupedsim/stages.html#NotifiableQueueStage.enqueued)
Access the ids of all enqueued agents in order they are waiting at the queue.

Returns:
list of enqueued agents ordered by their position in the queue.

pop(count) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#NotifiableQueueStage.pop)
Pop count number of agents from the front of the queue.

Parameters:
count – Number of agents to be popped from the front of the queue

class Recording(db_connection_str: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)"), uri=False)[\[source\]](../../_modules/jupedsim/recording.html#Recording)
bounds() → jupedsim.internal.aabb.AABB[\[source\]](../../_modules/jupedsim/recording.html#Recording.bounds)
Get bounds of the position data contained in this recording.

frame(index: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")) → [RecordingFrame](#jupedsim.RecordingFrame "jupedsim.RecordingFrame")[\[source\]](../../_modules/jupedsim/recording.html#Recording.frame)
Access a single frame of the recording.

Parameters:
index ([int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")) – index of the frame to access.

Returns:
A single frame.

geometry() → [shapely.GeometryCollection](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)")[\[source\]](../../_modules/jupedsim/recording.html#Recording.geometry)
Access this recordings’ geometry.

Returns:
walkable area of the simulation that created this recording.

geometry_id_for_frame(frame_id) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/recording.html#Recording.geometry_id_for_frame)

db

property fps: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
How many frames are stored per second.

Returns:
Frames per second of this recording.

property num_frames: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")
Access the number of frames stored in this recording.

Returns:
Number of frames in this recording.

class RecordingAgent[\[source\]](../../_modules/jupedsim/recording.html#RecordingAgent)
Data for a single agent at a single frame.

id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")

orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]

class RecordingFrame[\[source\]](../../_modules/jupedsim/recording.html#RecordingFrame)
A single frame from the simulation.

agents: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[RecordingAgent](#jupedsim.RecordingAgent "jupedsim.RecordingAgent")\]

index: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")

class RoutingEngine(geometry: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)") \| [shapely.GeometryCollection](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") \| [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)") \| [shapely.MultiPolygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") \| [shapely.MultiPoint](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") \| [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\], \*\*kwargs: Any)[\[source\]](../../_modules/jupedsim/routing.html#RoutingEngine)
RoutingEngine to compute the shortest paths with navigation meshes.

compute_waypoints(frm: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], to: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/routing.html#RoutingEngine.compute_waypoints)
Computes shortest path between specified points.

Parameters:
- geometry – Data to create the geometry out of. Data may be supplied as:
- list of 2d points describing the outer boundary, holes may be added with use of excluded_areas kw-argument
- [`GeometryCollection`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") consisting only out of [`Polygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), [`MultiPolygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") and [`MultiPoints`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)")
- [`MultiPolygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)")
- [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")
- [`MultiPoint`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") forming a “simple” polygon when points are interpreted as linear ring without repetition of the start/end point.
- str with a valid Well Known Text. In this format the same WKT types as mentioned for the shapely types are supported: GEOMETRYCOLLETION, MULTIPOLYGON, POLYGON, MULTIPOINT. The same restrictions as mentioned for the shapely types apply.
- frm – point from which to find the shortest path
- to – point to which to find the shortest path

Keyword Arguments:
excluded_areas – describes exclusions from the walkable area. Only use this argument if geometry was provided as list\[tuple\[float, float\]\].

Returns:
List of points (path) from ‘frm’ to ‘to’ including from and to.

edges_for(vertex_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"))[\[source\]](../../_modules/jupedsim/routing.html#RoutingEngine.edges_for)

is_routable(p: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]) → [bool](https://docs.python.org/3/library/functions.html#bool "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/routing.html#RoutingEngine.is_routable)
Tests if the supplied point is inside the underlying geometry.

Returns:
If the point is inside the geometry.

mesh() → [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\], [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\]\]\][\[source\]](../../_modules/jupedsim/routing.html#RoutingEngine.mesh)
Access the navigation mesh geometry. The navigation mesh is store as a collection of convex polygons in CCW order. The returned data is to be interpreted as:

```text
tuple[
list[tuple[float, float]], # All vertices in this mesh.
list[ # List of polygons
list[int] # List of indices into the vertices that compose this polygon in CCW order
]
]
```

Returns:
A tuple of vertices and list of polygons which in turn are a list of indices tuple\[list\[tuple\[float, float\]\],list\[list\[int\]\]\]

class Simulation(\*, model: jupedsim.models.collision_free_speed.CollisionFreeSpeedModel \| jupedsim.models.generalized_centrifugal_force.GeneralizedCentrifugalForceModel \| jupedsim.models.collision_free_speed_v2.CollisionFreeSpeedModelV2 \| jupedsim.models.collision_free_speed_v3.CollisionFreeSpeedModelV3 \| jupedsim.models.anticipation_velocity_model.AnticipationVelocityModel \| jupedsim.models.social_force.SocialForceModel \| jupedsim.models.warp_driver.WarpDriverModel, geometry: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)") \| [shapely.GeometryCollection](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") \| [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)") \| [shapely.MultiPolygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") \| [shapely.MultiPoint](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") \| [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\], dt: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.01, trajectory_writer: jupedsim.serialization.TrajectoryWriter \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, \*\*kwargs: Any)[\[source\]](../../_modules/jupedsim/simulation.html#Simulation)
Defines a simulation of pedestrian movement over a continuous walkable area. Movement of agents is described with Journeys, Stages and Transitions. Agents can be added and removed at will. The simulation processes one step at a time. No automatic stop condition exists. You can simulate multiple disconnected walkable areas by instantiating multiple instances of simulation.

add_agent(parameters: jupedsim.models.generalized_centrifugal_force.GeneralizedCentrifugalForceModelAgentParameters \| jupedsim.models.collision_free_speed.CollisionFreeSpeedModelAgentParameters \| jupedsim.models.collision_free_speed_v2.CollisionFreeSpeedModelV2AgentParameters \| jupedsim.models.collision_free_speed_v3.CollisionFreeSpeedModelV3AgentParameters \| jupedsim.models.anticipation_velocity_model.AnticipationVelocityModelAgentParameters \| jupedsim.models.social_force.SocialForceModelAgentParameters \| jupedsim.models.warp_driver.WarpDriverModelAgentParameters) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_agent)
Add an agent to the simulation.

Parameters:
parameters – Agent Parameters of the newly added model. The parameters have to match the model used in this simulation. When adding agents with invalid parameters, or too close to the boundary or other agents, this will cause an error.

Returns:
Id of the added agent.

add_direct_steering_stage() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_direct_steering_stage)
Add an direct steering stage to the simulation. This stage allows a direct control of the target the agent is walking to. Thus, it will bypass the tactical and stragecial level of the simulation, but the operational level will still be active. Important A direct steering stage can only be used if it is the only stage in a Journey.

Returns:
Id of the added direct steering stage.

add_exit_stage(polygon: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)") \| [shapely.GeometryCollection](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") \| [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)") \| [shapely.MultiPolygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") \| [shapely.MultiPoint](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") \| [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\]) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_exit_stage)
Add an exit stage to the simulation.

Parameters:
polygon – Polygon without holes representing the exit stage. Polygon can be passed as:

- list of 2d points describing the outer boundary
- [`GeometryCollection`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") consisting only out of [`Polygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), [`MultiPolygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") and [`MultiPoints`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)")
- [`MultiPolygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)")
- [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")
- [`MultiPoint`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") forming a “simple” polygon when points are interpreted as linear ring without repetition of the start/end point.
- str with a valid Well Known Text. In this format the same WKT types as mentioned for the shapely types are supported: GEOMETRYCOLLETION, MULTIPOLYGON, POLYGON, MULTIPOINT. The same restrictions as mentioned for the shapely types apply.

Returns:
Id of the added exit stage.

add_journey(journey: jupedsim.journey.JourneyDescription) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_journey)
Add a journey to the simulation.

Parameters:
journey – Description of the journey.

Returns:
Id of the added Journey.

add_queue_stage(positions: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\]) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_queue_stage)
Add a new queue state to this simulation.

Parameters:
positions – Ordered list of the waiting points of this queue. The first one in the list is the head of the queue while the last one is the back of the queue.

Returns:
Id of the new stage.

add_waiting_set_stage(positions: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\]) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_waiting_set_stage)
Add a new waiting set stage to this simulation.

Parameters:
positions – Ordered list of the waiting points of this waiting set. The agents will fill the waiting points in the given order. If more agents are targeting the waiting, the remaining will wait at the last given point.

Returns:
Id of the new stage.

add_waypoint_stage(position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], distance) → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.add_waypoint_stage)
Add a new waypoint stage to this simulation.

Parameters:
- position – Position of the waypoint
- distance – Minimum distance required to reach this waypoint

Returns:
Id of the new stage.

agent(agent_id) → jupedsim.agent.Agent[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.agent)
Access specific agent in the simulation.

Parameters:
agent_id – Id of the agent to access

Returns:
Agent instance

agent_count() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.agent_count)
Number of agents in the simulation.

Returns:
Number of agents in the simulation.

agents() → Iterable\[jupedsim.agent.Agent\][\[source\]](../../_modules/jupedsim/simulation.html#Simulation.agents)
Agents in the simulation.

Returns:
Iterator over all agents in the simulation.

agents_in_polygon(poly: [str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)") \| [shapely.GeometryCollection](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") \| [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)") \| [shapely.MultiPolygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") \| [shapely.MultiPoint](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") \| [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\]) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[jupedsim.agent.Agent\][\[source\]](../../_modules/jupedsim/simulation.html#Simulation.agents_in_polygon)
Return all ids for agents inside the given polygon.

Parameters:
poly – Polygon without holes in which to check for pedestrians. Polygon can be passed as:

- list of 2d points describing the outer boundary
- [`GeometryCollection`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.GeometryCollection.html#shapely.GeometryCollection "(in Shapely)") consisting only out of [`Polygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), [`MultiPolygons`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)") and [`MultiPoints`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)")
- [`MultiPolygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPolygon.html#shapely.MultiPolygon "(in Shapely)")
- [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")
- [`MultiPoint`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.MultiPoint.html#shapely.MultiPoint "(in Shapely)") forming a “simple” polygon when points are interpreted as linear ring without repetition of the start/end point.
- str with a valid Well Known Text. In this format the same WKT types as mentioned for the shapely types are supported: GEOMETRYCOLLETION, MULTIPOLYGON, POLYGON, MULTIPOINT. The same restrictions as mentioned for the shapely types apply.

Returns:
All ids for agents inside given polygon.

agents_in_range(pos: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\][\[source\]](../../_modules/jupedsim/simulation.html#Simulation.agents_in_range)
Ids of agents within the given distance to the given position.

Parameters:
- pos – point around which to search for agents
- distance – search radius

Returns:
List of ids of agents within the given distance to the given position.

delta_time() → [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.delta_time)
Time step length in seconds of one iteration.

Returns:
Time step length of one iteration.

elapsed_time() → [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.elapsed_time)
Elapsed time in seconds since the start of the simulation.

Returns:
Time in seconds since the start of the simulation.

get_geometry() → jupedsim.geometry.Geometry[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.get_geometry)
Current geometry of the simulation.

Returns:
The geometry of the simulation.

get_stage(stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"))[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.get_stage)
Specific stage in the simulation.

Parameters:
stage_id – Id of the stage to retrieve.

Returns:
The stage object.

iterate(count: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 1) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.iterate)
Advance the simulation by the given number of iterations.

Parameters:
count – Number of iterations to advance

iteration_count() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.iteration_count)
Number of iterations performed since start of the simulation.

Returns:
Number of iterations performed.

mark_agent_for_removal(agent_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")) → [bool](https://docs.python.org/3/library/functions.html#bool "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.mark_agent_for_removal)
Marks an agent for removal. Marks the given agent for removal in the simulation. The agent will be removed from the simulation in the start of the next [`iterate()`](#jupedsim.Simulation.iterate "jupedsim.Simulation.iterate") call. The removal will take place before any interaction between agents will be computed.

Parameters:
agent_id – Id of the agent marked for removal

Returns:
marking for removal was successful

removed_agents() → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\][\[source\]](../../_modules/jupedsim/simulation.html#Simulation.removed_agents)
All agents (given by Id) removed in the last iteration. All agents removed from the simulation since the last call of [`iterate()`](#jupedsim.Simulation.iterate "jupedsim.Simulation.iterate"). These agents are can no longer be accessed.

Returns:
Ids of all removed agents since the last call of [`iterate()`](#jupedsim.Simulation.iterate "jupedsim.Simulation.iterate").

switch_agent_journey(agent_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"), journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"), stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.switch_agent_journey)
Switch agent to the given journey at the given stage.

Parameters:
- agent_id – Id of the agent to switch
- journey_id – Id of the new journey to follow
- stage_id – Id of the stage in the new journey the agent continues with

switch_geometry(geometry: jupedsim.geometry.Geometry) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/simulation.html#Simulation.switch_geometry)
Switch the geometry of the simulation. Exchanges the current geometry with the new one. Checks if all agents and stages lie within the new geometry.

Parameters:
geometry – The new geometry to be used in the simulation.

class SocialForceModel(\*, body_force: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 120000, friction: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 240000, bodyForce=None)[\[source\]](../../_modules/jupedsim/models/social_force.html#SocialForceModel)
Parameters for Social Force Model All attributes are initialized with reasonably good defaults. See the scientific publication for more details about this model <https://doi.org/10.1038/35035023>

body_force
describes the strength with which an agent is influenced by pushing forces from obstacles and neighbors in its direct proximity. \[in kg s^-2\] (is called k)

friction
describes the strength with which an agent is influenced by frictional forces from obstacles and neighbors in its direct proximity. \[in kg m^-1 s^-1\] (is called \\\kappa\\)

property bodyForce: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

body_force: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 120000

friction: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 240000

class SocialForceModelAgentParameters(position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1, stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1, velocity: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0), mass: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 80.0, desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.8, reaction_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5, agent_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2000, obstacle_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2000, force_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.08, radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3, desiredSpeed=None, reactionTime=None, agentScale=None, obstacleScale=None, forceDistance=None)[\[source\]](../../_modules/jupedsim/models/social_force.html#SocialForceModelAgentParameters)
Parameters required to create an Agent in the Social Force Model. See the scientific publication for more details about this model <https://doi.org/10.1038/35035023>

position
Position of the agent.

orientation
Orientation of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

velocity
current velocity of the agent.

mass
mass of the agent. \[in kg\] (is called m)

desired_speed
desired Speed of the agent. \[in m/s\] (is called v0)

reaction_time
reaction Time of the agent. \[in s\] (is called \\\tau\\)

agent_scale
indicates how strong an agent is influenced by pushing forces from neighbors. \[in N\] (is called A)

obstacle_scale
indicates how strong an agent is influenced by pushing forces from obstacles. \[in N\] (is called A)

force_distance
indicates how much the distance between an agent and obstacles or neighbors influences social forces. \[in m\] (is called B)

radius
radius of the space an agent occupies. \[in m\] (is called r)

property agentScale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

agent_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2000

property desiredSpeed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.8

property forceDistance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

force_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.08

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1

mass: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 80.0

property obstacleScale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

obstacle_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2000

orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3

property reactionTime: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

reaction_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = -1

velocity: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

class SocialForceModelState(backing)[\[source\]](../../_modules/jupedsim/models/social_force.html#SocialForceModelState)
property agentScale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property agent_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property desiredSpeed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
desired Speed of this agent.

property forceDistance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property force_distance: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property mass: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
mass of this agent.

property obstacleScale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property obstacle_scale: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
radius of this agent.

property reactionTime: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
reaction Time of this agent.

property reaction_time: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")

property velocity: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]
velocity of this agent.

class SqliteTrajectoryWriter(\*, output_file: [pathlib.Path](https://docs.python.org/3/library/pathlib.html#pathlib.Path "(in Python v3.14)"), every_nth_frame: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 4, commit_every_nth_write: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 100)[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter)
Bases: `jupedsim.serialization.TrajectoryWriter` Write trajectory data into a sqlite db

begin_writing(simulation: jupedsim.simulation.Simulation) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter.begin_writing)
Begin writing trajectory data. This method is intended to handle all data writing that has to be done once before the trajectory data can be written. E.g. Meta information such as framerate etc…

close() → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter.close)
Flush buffer and close DB connection. Call at simulation end.

connection() → [sqlite3.Connection](https://docs.python.org/3/library/sqlite3.html#sqlite3.Connection "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter.connection)

every_nth_frame() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter.every_nth_frame)
Returns the interval of this writer in frames between writes. 1 indicates all frames are written, 10 indicates every 10th frame is writen and so on.

Returns:
Number of frames between writes as int

write_iteration_state(simulation: jupedsim.simulation.Simulation) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/sqlite_serialization.html#SqliteTrajectoryWriter.write_iteration_state)
Write trajectory data of one simulation iteration. This method is intended to handle serialization of the trajectory data of a single iteration. The default behaviour is to buffer frames in memory and only writing to disk when the buffer is full or close() is called.

class TrajectoryWriter[\[source\]](../../_modules/jupedsim/serialization.html#TrajectoryWriter)
Interface for trajectory serialization

exception Exception
Bases: [`Exception`](https://docs.python.org/3/library/exceptions.html#Exception "(in Python v3.14)") Represents exceptions specific to the trajectory writer.

abstractmethod begin_writing(simulation) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/serialization.html#TrajectoryWriter.begin_writing)
Begin writing trajectory data. This method is intended to handle all data writing that has to be done once before the trajectory data can be written. E.g. Meta information such as frame rate etc…

abstractmethod every_nth_frame() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/serialization.html#TrajectoryWriter.every_nth_frame)
Returns the interval of this writer in frames between writes. 1 indicates all frames are written, 10 indicates every 10th frame is writen and so on.

Returns:
Number of frames between writes as int

abstractmethod write_iteration_state(simulation) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/serialization.html#TrajectoryWriter.write_iteration_state)
Write trajectory data of one simulation iteration. This method is intended to handle serialization of the trajectory data of a single iteration.

class Transition(backing)[\[source\]](../../_modules/jupedsim/journey.html#Transition)
Describes the Transition at a stage. This type describes how a agent will proceed after completing its stage. This effectively describes the set of outbound edges for a stage. There are 3 types of transitions currently available:

- Fixed transitions: On completion of this transitions stage all agents will proceed to the specified next stage.
- Round robin transitions: On completion of this transitions stage agents will proceed in a weighted round-robin manner. A round-robin transitions with 3 outgoing stages and the weights 5, 7, 11 the first 5 agents to make a choice will take the first stage, the next 7 the second stage and the next 11 the third stage. Next 5 will take the first stage, and so on…
- Least targeted transition: On completion of this stage agents will proceed towards the currently least targeted amongst the specified choices. The number of “targeting” agents is the amount of agents currently moving towards this stage. This includes agents from different journeys.

static create_fixed_transition(stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")) → [Transition](#jupedsim.Transition "jupedsim.Transition")[\[source\]](../../_modules/jupedsim/journey.html#Transition.create_fixed_transition)
Create a fixed transition. On completion of this transitions stage all agents will proceed to the specified next stage.

Parameters:
stage_id – id of the stage to move to next.

static create_least_targeted_transition(stage_ids: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\]) → [Transition](#jupedsim.Transition "jupedsim.Transition")[\[source\]](../../_modules/jupedsim/journey.html#Transition.create_least_targeted_transition)
Create a least targeted transition. On completion of this stage agents will proceed towards the currently least targeted amongst the specified choices. The number of “targeting” agents is the amount of agents currently moving towards this stage. This includes agents from different journeys.

Parameters:
stage_ids – list of stage ids to choose the next target from.

static create_round_robin_transition(stage_weights: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"), [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\]\]) → [Transition](#jupedsim.Transition "jupedsim.Transition")[\[source\]](../../_modules/jupedsim/journey.html#Transition.create_round_robin_transition)
Create a round-robin transition. Round-robin transitions: On completion of this transitions stage agents will proceed in a weighted round-robin manner. A round-robin transitions with 3 outgoing stages and the weights 5, 7, 11 the first 5 agents to make a choice will take the first stage, the next 7 the second stage and the next 11 the third stage. Next 5 will take the first stage, and so on…

Parameters:
stage_weights – list of id/weight tuples.

class WaitingSetStage(backing)[\[source\]](../../_modules/jupedsim/stages.html#WaitingSetStage)
Models a set of waiting positions that can be activated or deactivated. Similar as with a [`NotifiableQueueStage`](#jupedsim.NotifiableQueueStage "jupedsim.NotifiableQueueStage") there needs to be a set of waiting positions defined which will be filled in order of definition. The [`WaitingSetStage`](#jupedsim.WaitingSetStage "jupedsim.WaitingSetStage") now can be active or inactive. If active agents will fill waiting positions until all are occupied. Additional agents will all try to wait at the last defined waiting position. In inactive state the [`WaitingSetStage`](#jupedsim.WaitingSetStage "jupedsim.WaitingSetStage") acts as a simple waypoint at the position of the first defined waiting position.

count_targeting() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#WaitingSetStage.count_targeting)
Returns:
Number of agents currently targeting this stage.

count_waiting() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#WaitingSetStage.count_waiting)
Returns:
Number of agents currently waiting at this stage.

waiting() → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\][\[source\]](../../_modules/jupedsim/stages.html#WaitingSetStage.waiting)
Access the ids of all waiting agents in order they are waiting.

Returns:
list of waiting agents ordered by their position.

property state: [WaitingSetState](#jupedsim.WaitingSetState "jupedsim.WaitingSetState")
State of the set. Can be active or inactive, see [`WaitingSetState`](#jupedsim.WaitingSetState "jupedsim.WaitingSetState")

class WaitingSetState(\*args, \*\*kwds)[\[source\]](../../_modules/jupedsim/stages.html#WaitingSetState)
Bases: [`enum.Enum`](https://docs.python.org/3/library/enum.html#enum.Enum "(in Python v3.14)") Create a collection of name/value pairs. Example enumeration:

```text
>>> class Color(Enum):
...     RED = 1
...     BLUE = 2
...     GREEN = 3
```

Access them by:

- attribute access:

```text
>>> Color.RED
<Color.RED: 1>
```

- value lookup:

```text
>>> Color(1)
<Color.RED: 1>
```

- name lookup:

```text
>>> Color['RED']
<Color.RED: 1>
```

Enumerations can be iterated over, and know how many members they have:

```text
>>> len(Color)
3
```

```text
>>> list(Color)
[<Color.RED: 1>, <Color.BLUE: 2>, <Color.GREEN: 3>]
```

Methods can be added to enumerations, and members can have their own attributes – see the documentation for details.

ACTIVE

INACTIVE

class WarpDriverModel[\[source\]](../../_modules/jupedsim/models/warp_driver.html#WarpDriverModel)
Parameters for WarpDriver Model. Based on Wolinski, Lin, and Pettré (2016) — probabilistic collision avoidance using warped intrinsic fields.

time_horizon
look-ahead time for collision prediction \[s\].

step_size
gradient descent step size (alpha).

sigma
Gaussian spread of the intrinsic field.

time_uncertainty
time uncertainty parameter (lambda).

velocity_uncertainty_x
longitudinal velocity uncertainty parameter.

velocity_uncertainty_y
lateral velocity uncertainty parameter.

sigma: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.3

step_size: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5

time_horizon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 2.0

time_uncertainty: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.5

velocity_uncertainty_x: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

velocity_uncertainty_y: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.2

class WarpDriverModelAgentParameters[\[source\]](../../_modules/jupedsim/models/warp_driver.html#WarpDriverModelAgentParameters)
Parameters required to create an Agent in the WarpDriver Model.

position
Position of the agent.

orientation
Orientation of the agent.

journey_id
Id of the journey the agent follows.

stage_id
Id of the stage the agent targets.

desired_speed
desired speed of the agent \[m/s\].

radius
radius of the agent \[m\].

desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 1.2

journey_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

orientation: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

position: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\] = (0.0, 0.0)

radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)") = 0.15

stage_id: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 0

class WarpDriverModelState(backing)[\[source\]](../../_modules/jupedsim/models/warp_driver.html#WarpDriverModelState)
State of an agent using the WarpDriver Model.

property desired_speed: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Desired speed of this agent \[m/s\].

property radius: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")
Radius of this agent \[m\].

class WaypointStage(backing)[\[source\]](../../_modules/jupedsim/stages.html#WaypointStage)
Models a waypoint. A waypoint is considered to be reached if an agent is within the specified distance to the waypoint.

count_targeting() → [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/stages.html#WaypointStage.count_targeting)
Returns: Number of agents currently targeting this stage.

distribute_by_density(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), density: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, max_iterations: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 10000) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/distributions.html#distribute_by_density)
Generates randomized 2D coordinates based on a desired agent density per square meter. This function will generate as many 2D coordinates as required to reach the desired density. Essentially this function tries to place area \* density many agents while adhering to the distance_to_polygon and distance_to_agents constraints. This function may not always be able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – Area where to generate 2D coordinates in.
- density – desired density in agents per square meter
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")

distribute_by_number(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), number_of_agents: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, max_iterations: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 10000) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/distributions.html#distribute_by_number)
Generates specified number of randomized 2D coordinates. This function will generate the speficied number of 2D coordinates where all coordinates are inside the specified geometry and generated coordinates are constraint by distance_to_agents and distance_to_polygon. This function may not always be able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – polygon where the agents shall be placed
- number_of_agents – number of agents to be distributed
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")

distribute_by_percentage(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), percent: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, max_iterations: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 10000, k: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 30)[\[source\]](../../_modules/jupedsim/distributions.html#distribute_by_percentage)
Generates randomized 2D coordinates that fill the specified area to a percentage of a possible maximum. This function will generate 2D coordinates in the specified area. The number of positions generated depends on the ability to place aditional points. This function may not always be able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – polygon where agents can be placed.
- percent – percent value of occupancy to generate. needs to be in the intervall (0, 100\]
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000
- k – maximum number of attempts to place neighbors to already inserted points. A higher value will result in a higher density but will greatly increase runtim.

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")

distribute_in_circles_by_density(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), center_point: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], circle_segment_radii: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\], densities: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, max_iterations: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 10000) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/distributions.html#distribute_in_circles_by_density)
Generates randomized 2D coordinates in a user defined number of rings with defined density. This function will generate 2D coordinates in the intersection of the polygon and the rings specified by the centerpoint and the min/max radii of each ring. The number of positions generated is defined by the desired density and available space of each ring. This function may not always by able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – polygon where agents can be placed.
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- center_point – Center point of the rings.
- circle_segment_radii – min/max radius per ring, rings may not overlap
- desnities – density in positionsper square meter for each ring
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")
- [OverlappingCirclesError](#jupedsim.OverlappingCirclesError "jupedsim.OverlappingCirclesError") – if rings in circle_segment_radii overlapp

distribute_in_circles_by_number(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), center_point: [tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\], circle_segment_radii: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\], numbers_of_agents: [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)")\], seed=None, max_iterations=10000) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/distributions.html#distribute_in_circles_by_number)
Generates randomized 2D coordinates in a user defined number of rings. This function will generate 2D coordinates in the intersection of the polygon and the rings specified by the centerpoint and the min/max radii of each ring. number_of_agents is expected to contain the number of agents to be placed for each ring. This function may not always be able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – polygon where agents can be placed.
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- center_point – Center point of the rings.
- circle_segment_radii – min/max radius per ring, rings may not overlap
- number_of_agents – agents to be placed per ring
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")
- [OverlappingCirclesError](#jupedsim.OverlappingCirclesError "jupedsim.OverlappingCirclesError") – if rings in circle_segment_radii overlapp

distribute_until_filled(\*, polygon: [shapely.Polygon](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)"), distance_to_agents: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), distance_to_polygon: [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), seed: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") \| [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)") = None, max_iterations: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 10000, k: [int](https://docs.python.org/3/library/functions.html#int "(in Python v3.14)") = 30) → [list](https://docs.python.org/3/library/stdtypes.html#list "(in Python v3.14)")\[[tuple](https://docs.python.org/3/library/stdtypes.html#tuple "(in Python v3.14)")\[[float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)"), [float](https://docs.python.org/3/library/functions.html#float "(in Python v3.14)")\]\][\[source\]](../../_modules/jupedsim/distributions.html#distribute_until_filled)
Generates randomized 2D coordinates that fill the specified area. This function will generate 2D coordinates in the specified area. The number of positions generated depends on the ability to place aditional points. This function may not always be able to generate the requested coordinate because it cannot do so without violating the constraints. In this case the function will stop after max_iterations and raise an Exception.

Parameters:
- polygon – polygon where agents can be placed.
- distance_to_agents – minimal distance between the centers of agents
- distance_to_polygon – minimal distance between the center of agents and the polygon edges
- seed – Will be used to seed the random number generator.
- max_iterations – Up to max_iterations are attempts are made to place a random point without constraint violation, default is 10_000
- k – maximum number of attempts to place neighbors to already inserted points. A higher value will result in a higher density but will greatly increase runtim.

Returns:
2D coordinates

Raises:
- [AgentNumberError](#jupedsim.AgentNumberError "jupedsim.AgentNumberError") – if not all agents could be placed.
- [IncorrectParameterError](#jupedsim.IncorrectParameterError "jupedsim.IncorrectParameterError") – if polygon is not of type [`Polygon`](https://shapely.readthedocs.io/en/2.0.1/reference/shapely.Polygon.html#shapely.Polygon "(in Shapely)")

get_build_info() → [BuildInfo](#jupedsim.BuildInfo "jupedsim.BuildInfo")[\[source\]](../../_modules/jupedsim/library.html#get_build_info)
Get build information about jupedsim. The received [`BuildInfo`](#jupedsim.BuildInfo "jupedsim.BuildInfo") is printable, e.g.

```text
print(get_build_info())
```

This will display a human-readable string stating basic information about this library.

set_debug_callback(fn: Callable\[\[[str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")\], [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")\]) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/library.html#set_debug_callback)
Set receiver for debug messages.

Parameters:
fn (fn\<str\>) – function that accepts a msg as string

set_error_callback(fn: Callable\[\[[str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")\], [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")\]) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/library.html#set_error_callback)
Set receiver for error messages.

Parameters:
fn (fn\<str\>) – function that accepts a msg as string

set_info_callback(fn: Callable\[\[[str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")\], [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")\]) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/library.html#set_info_callback)
Set receiver for info messages.

Parameters:
fn (fn\<str\>) – function that accepts a msg as string

set_warning_callback(fn: Callable\[\[[str](https://docs.python.org/3/library/stdtypes.html#str "(in Python v3.14)")\], [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")\]) → [None](https://docs.python.org/3/library/constants.html#None "(in Python v3.14)")[\[source\]](../../_modules/jupedsim/library.html#set_warning_callback)
Set receiver for warning messages.

Parameters:
fn (fn\<str\>) – function that accepts a msg as string

Hdf5TrajectoryWriter = None[\[source\]](../../_modules/jupedsim.html#Hdf5TrajectoryWriter)
