# How the VenFlo Crowd Simulation Works

This guide explains **how to use the simulation** and **the logic behind how virtual guests behave** — written for event planners, stakeholders, and reviewers without needing to read any code.

---

## 1. What the Simulation Does (The Big Picture)

VenFlo simulates real-world pedestrian movement inside your venue floor plan using a **Social Force Model** — a standard crowd-physics model where every person:
1. **Has a goal**: They walk toward a specific target (a check-in desk, a buffet, a booth, a seat, or an exit) at their walking speed.
2. **Avoids collisions**: Walls, stages, tables, and other people push back on them naturally, so guests steer around furniture, queue up instead of stacking on top of each other, and slow down in tight bottlenecks.
3. **Follows realistic event rules**: Guests don't teleport or blindly rush — they wait in holding areas when a line is full, lose patience and skip a long line if they wait too long, and spread across tables and booths.

Because the simulation is **deterministic**, running the exact same layout and settings twice produces the exact same result, making it reliable for comparing layout changes side by side.

---

## 2. How to Use It (Step-by-Step)

### Step 1: Set Up Your Venue Layout
The simulation reads everything directly from your floor plan:
- **Room Shape & Walls**: Defines the walkable floor area.
- **Doors (`Entrance` and `Exit`)**:
  - Guests enter through the **Entrance** during arrival. (Keep the entrance clear of furniture so people can step inside.)
  - Guests leave through the nearest **Exit** (or entrance door) when dispersing or evacuating.
- **Furniture & Event Assets**:
  - **Tables / Chairs**: Any furniture with seats creates individual chair spots around it.
  - **Check-in / Registration Desks**: Create arrival check-in queues.
  - **Food / Buffet Stations**: Create food service queues.
  - **Exhibition Booths**: Create multi-stop browsing tours.
  - **Stages**: Act as gathering focal points.
  - **Obstacles (Stages, Bars, Columns, Walls)**: Block walking paths so guests must route around them.

### Step 2: Choose a Scenario in Event Config
Pick the event phase you want to test, set the **People in this run** (`1` to `600` guests), and fill in the scenario's timing:

| Scenario | What You Set | What Happens |
|---|---|---|
| **Arrival & Settling** | People count + **Arrival period** (minutes) | Guests enter steadily over the arrival period, check in at a desk (if one is placed), and head to their seats or standing spots. |
| **Circulation & Activity** | People count + **Visitor counts** per placed group (Food, Booths, Stage, Comfort, Exit) | Guests start at their seats/spots. Each group visits its assigned activity and returns (or stays put if not assigned). |
| **Disperse** | People count + **Count leaving** + **Departure period** (minutes) | Casual end-of-event exit. Leaving guests start departing evenly over the departure period (`0` = everyone leaves at once). |
| **Evacuation** | People count + **Pre-movement delay** (seconds) | Emergency egress. Everyone waits for the assumed reaction delay, then evacuates toward the nearest exit. |

- **Advanced Calibration (Optional)**: You can adjust **Desired walking speed** (default `1.3 m/s`, adjustable from `0.3` to `2.2 m/s`) to model slower or faster crowds. Changing the **Playback speed** (`0.5x`, `1x`, `2x`, `4x`) only speeds up the video — it does not change the physics.

### Step 3: Run & Inspect the Results
Once the run finishes, you get four views of how your layout performed:
1. **Crowd Playback**: Watch guests move frame by frame. Orbs tint **blue** or **light red** when people are close together, helping you spot crowding and friction visually.
2. **Live Status Bar**: Shows how many guests are **in the room**, **walking**, and **seated** at each moment in time.
3. **Heat Map**: Highlights which areas of the floor experienced the heaviest foot traffic over the entire run.
4. **Metrics & Bottleneck Summary**: Reports reach percentage, average time to destination, peak crowd count, evacuation travel time (for Evacuation), and the exact zone/location of the worst bottleneck.

---

## 3. The Logic & Flow Behind the Simulation

```mermaid
flowchart TD
    A["1. Read Floor Plan (Walls, Doors, Furniture, Roles)"] --> B["2. Build Walkable Floor & Assign Seats / Standing Spots"]
    B --> C["3. Place Guests & Assign Scenario Goals"]
    C --> D["4. Step Time Forward (10 steps per simulated second)"]
    D --> E{"Is a guest at a Queue?"}
    E -->|"Yes"| F["Wait in Holding Area -> Enter Line -> Get Served or Balk"]
    E -->|"No"| G["Walk to Booths, Stage, Seat, or Nearest Exit"]
    F --> G
    G --> H["5. Record Positions (every 0.5s), Snapshots (every 5s) & Heat Map"]
```

### A. Building the Room & Assigning Places
1. **Mapping Roles**: The engine inspects each placed item's behavior role (check-in desk, buffet, booth, stage, or plain obstacle) and places an anchor point right in front of it on the walkable floor. Even if a desk sits flush against a wall, the anchor snaps to the open floor side in front of the desk.
2. **Assigning Seats & Standing Spots**:
   - Every chair around your tables is collected into a seating plan. Seats are assigned in a spread-out order across all tables so the first guests don't all pile into one corner table.
   - If you simulate more people than there are chairs (for example, `100` people in a room with `85` seats), the remaining `15` guests are assigned **standing spots** spaced at least `1.0 m` apart across open floor areas — always kept at least `3.0 m` clear of doors.

### B. How Queues, Holding Areas, and Patience Work
In **Arrival & Settling** (at Check-in desks) and **Circulation & Activity** (at Food/Buffet stations), lines follow a realistic three-stage flow so crowds don't crush into a single point:

1. **Visible Queue Line**: Each desk or buffet forms a single-file line of up to **15 slots** (`0.8 m` apart) extending along the clearest open direction from the front of the desk.
2. **Dispersed Holding Area**: When the 15-slot line is full (or filling up), arriving guests don't shove into the back of the line. Instead, they wait in a **holding area** (`1.5 m` to `4.0 m` around the desk, expanding outward nearest-first if needed, while staying `3.0 m` clear of exits and `1.5 m` clear of entrances). As soon as a spot opens in the line, a holding guest steps into the queue.
3. **Service Time**: The person at the front of the line is served every **10 seconds** at Check-in (or **12 seconds** at Food/Buffet, unless customized on the asset), then moves on to their seat or standing spot.
4. **Losing Patience (Balking)**: Real guests don't wait forever. If a guest waits **~90 seconds** (adjusted by individual patience) without getting into the line — or waits too long inside the line — they **skip the queue** and head straight to their seat or standing spot.

### C. How Each Scenario Flows

#### 1. Arrival & Settling
- **Start**: Guests appear just inside the entrance door, staggered evenly across your **Arrival period** (if the doorway is temporarily crowded, the next guest waits a moment before stepping in).
- **If a Check-in desk is placed**: Guests walk to their holding spot near the desk, enter the check-in line as space opens, get checked in (or skip the line if they lose patience), and then walk to their assigned seat and sit down (or stand at their standing spot).
- **If no Check-in desk is placed**: Guests walk directly from the entrance to their assigned seat or standing spot.

#### 2. Circulation & Activity
- **Start**: All guests begin already at their seats or standing spots.
- **Activity Split**:
  - **Food**: Walks to the nearest buffet's holding area/queue, gets served (or balks), and returns to their own seat.
  - **Booths**: Visits every booth in a touring loop — starting at the nearest booth, then striding across the others — pausing at each booth for the dwell time (default **2 minutes / 120 seconds**) before returning to their own seat.
  - **Stage / Comfort**: Walks to the nearest stage or comfort area.
  - **Exit**: Walks out through the nearest door.
  - **Seated**: Stays seated for the whole phase.

#### 3. Disperse
- **Start**: All guests begin at their seats or standing spots.
- **Flow**: The departing share is released evenly over the **Departure period** (or all at once if set to `0`), and each guest walks out through the **nearest door**. Anyone marked to stay remains seated.

#### 4. Evacuation
- **Start**: All guests begin at their seats or standing spots.
- **Flow**: Guests wait for the **Pre-movement delay** (reaction time), then everyone evacuates toward their **nearest exit door** simultaneously.
- **Safety Integrity**: Only guests who physically pass through an exit door count as evacuated. If extreme crowding pushes a virtual agent out of bounds, the engine flags it rather than counting it as a successful exit.

### D. Stepping Time & Recording
- The simulation advances in **0.1-second logic steps** (with finer `0.01–0.02 s` physics sub-steps underneath so people smoothly avoid walls and each other).
- **Duration Limit**: A run lasts at least **5 minutes** and extends up to **5 minutes after the last scheduled arrival, departure, or pre-movement release** (capped at `30` minutes), ending early as soon as everyone has finished their goal or exited.
- **Outputs**:
  - Guest positions are recorded every **0.5 seconds** for smooth playback.
  - Crowd counts and zone summaries are sampled every **5 seconds** for the timeline and analytics.
  - Every step adds to the **Heat Map**, showing where people spent the most time or got stuck.
