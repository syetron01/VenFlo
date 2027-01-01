# VenFlo Demo Happy Path (Mobile & Web)

This guide walks through the smoothest end-to-end demonstration of VenFlo using **one cohesive venue story** across both the **Mobile App** and the **Web App**. Rather than jumping randomly between menus, it shows how each platform plays its intended role: **Mobile** for on-site capture, live monitoring, and field checks; **Web** for precision layout design, full analysis, and system administration.

---

## Before You Start

* **Sign in on both Mobile and Web** using the **Premium** demo planner account (`planner@venflo.com` / `password123`) so all features—AI Capture, AI Layout Assistant, AI Auto-Fix, Crowd Simulation, Heat Maps, and PDF Reports—are unlocked.
* **Keep backup photos ready on the phone:** Save 4 clear wall photos of a room (or 1 clean photo of a printed floor plan) in your phone's gallery in case the demo venue lighting is dim or cramped.
* **Optional Admin window:** If you plan to demonstrate Admin features at the end, sign in as **System Admin** (`admin@venflo.com`) in a separate browser window ahead of time, since Admin sign-in requires a second verification step.

---

## Step 1: Capture the Venue On-Site (Mobile App)

**Why start here:** Instead of guessing room dimensions back at an office, an event planner captures the real venue space directly on their phone during a site visit.

1. Open the **Capture** tab on the Mobile App (held sideways in landscape view).
2. Tap the project name pill at the top to name your new venue (for example, *"Tech Summit Hall A"*). The project is created automatically as soon as you capture or upload your first photo.
3. Choose your capture mode:
   * **4 Walls (great for showing live room capture):** Take or upload a photo of each of the four walls (`Back-Right`, `Back-Left`, `Front-Left`, `Front-Right`). Point out the on-screen level guide, room mini-map, and instant photo quality feedback.
   * **Blueprint (fastest and most reliable in low light):** Hold the phone flat over a printed floor plan using the flatness guide and snap one photo.
4. Tap **Continue** to open the calibration and preview wizard:
   * If using **4 Walls**, accept a suggested reference (such as a doorway) or tap two points on a known object in the photo and enter its real length in meters (for example, `2.03` m for a standard door).
   * Generate the scaled floor plan, preview the measured dimensions, and tap **Apply**.
5. Mobile opens the interactive **Layout** viewer showing the empty, accurately measured room.

> **Backup start (if presenting without a phone camera):** On the Web Dashboard, click **Create new project**, choose **AI-assisted**, type your room size, guest count, and event description, and jump straight into the guided review screen to refine the starter layout.

---

## Step 2: Furnish the Layout & Show Live Sync (Web App + Mobile App Side-by-Side)

**Why this matters:** Detailed furniture placement and room editing are easiest on a large desktop screen, while anyone still on-site can see updates on their phone the moment they happen.

1. **Keep the phone visible** on the **Layout** screen (notice the green **Live** status indicator at the top).
2. On the **Web App**, open the newly captured project from the Dashboard and enter the **Layout Editor**.
3. **Populate the room quickly:**
   * Open the floating **AI Layout Assistant** and ask for a setup (for example, *"Add a front stage, a registration desk near the entrance, and banquet tables for 80 guests"*), **or** drag furniture from the **Asset** panel onto the floor plan.
   * Click any table to show adjustable details (such as changing the number of chairs or rotating it), and briefly show the **Venue** tab where walls, doors, exits, columns, and stages can be adjusted.
   * Open the top-left project menu to show **Save Version** and **Version History**.
4. **Create a deliberate safety issue while syncing live:**
   * Drag a table or booth **too close to an exit door or narrow an aisle**.
   * Point the audience to the **phone screen**: the furniture moves in real time on Mobile as you drag on Web, showing who made the update.

---

## Step 3: Run Fire Code Audit & AI Auto-Fix (Web App or Mobile App)

**Why this matters:** VenFlo automatically checks the floor plan against the **Philippine Fire Code (RA 9514)**, highlights unsafe placements with clear explanations, and helps fix violations in seconds. *(Presenting this step on **Web** makes it easiest for an audience to read, or you can show it on **Mobile** to highlight field inspection.)*

1. Open **Compliance / Violations** (real-time auditing runs automatically).
2. **Select the Occupancy Classification:** Because new drafts start unassessed, choose the assembly type (for example, **Concentrated assembly without fixed seats — 0.65 m² per person**). Point out the plain-language breakdown showing how the room's usable area determines the maximum allowed occupant load.
3. Click **Validate Clearances** and **Trace Egress** to spotlight aisle/exit spacing issues and trace the longest walking path to an exit.
4. Click a red **Critical** marker on the floor plan, then click **Ask AI** to open the **Fire Code Assistant**, which explains why the placement violates safety rules and cites the matching Fire Code section.
5. Click **AI Auto-Fix / Auto-Resolve**:
   * Show the **Before vs. After** compliance check comparison and summary of moved items.
   * Click **Apply** to let VenFlo reposition the conflicting assets (noting that **Undo** is available right away if a planner wants to revert).
   * Confirm that all critical violations are cleared and the compliance score improves.
6. Click **Export Preliminary RA 9514 Report (PDF)** to download a ready-to-review safety audit document.

---

## Step 4: Simulate Crowd Flow & View Heat Maps (Web App, Optional Replay on Mobile)

**Why this matters:** Passing static spacing rules is only half the picture—planners also want to see how real crowds behave during arrival and emergency evacuation. *(Note: VenFlo blocks running a simulation while any critical compliance violation remains unresolved, so clearing Step 3 naturally unlocks this step.)*

1. Open **Simulation** on the Web App and point out the **Readiness** check showing the exits are clear.
2. Run an **Arrival & Settling** simulation (set guest count, arrival duration, and walking speed), then press **Play** (`1×` or `2×`) to watch attendees enter and fill seats or booths.
3. Switch the scenario to **Evacuation** (which starts from where guests settled at the end of arrival) and run it to observe crowd movement toward exits and see the **estimated evacuation time**.
4. Open **Heat Map / Flow Analytics** to display:
   * The color-coded **crowd density heat map** over the floor plan.
   * Congestion bottlenecks, zone breakdowns, and the minute-by-minute crowd chart.
5. *(Optional Mobile highlight)* Switch to **Heat Map** on Mobile—or toggle the heat map layer in the Mobile **Layout** viewer—to show the exact same simulation playback and heat map available on the go.

---

## Step 5: Share an Entrance QR Poster & View as a Responder (Web App → Mobile Camera)

**Why this matters:** Venue staff, clients, and fire safety inspectors on-site need immediate access to exit locations and capacity limits without needing to create an account or log in.

1. On **Web** (or **Mobile**), open **Share** for the project.
2. Optionally turn on a **4-to-10-digit passcode**, then click **Generate** to publish the link and printable **Entrance Poster** with a QR code.
3. **Scan the QR code with the phone's camera** (and enter the passcode if you enabled one).
4. Point out the clean **View-Only** page that opens:
   * Event name, room dimensions, expected occupants vs. Fire Code maximum, and compliance score.
   * Clearly lettered exits (`A`, `B`, etc.) on an interactive pan-and-zoom map—with all editing controls and internal clutter kept out of sight.

---

## Optional Add-Ons (Great for Panel Q&A)

### A. System Admin & Live Regulatory Updates (Web Admin → Mobile)
If asked how fire code rules, templates, or users are managed:
1. In the **Web Admin** panel, briefly show **Platform Health**, **Display Management** (where Admins manage furniture catalogs and draw reusable venue templates on a full-screen canvas), **Manage Accounts**, and **System Logs**.
2. Open **Fire Code Rules**, adjust a threshold, and click **Commit & Propagate** (showing version history and rollback support).
3. Check the **Notifications** tab on **Mobile** to show the regulatory update arriving in real time, ready to be reviewed and applied to active projects.

### B. Free vs. Premium Tier & Checkout Flow
If asked about business model or subscription limits:
1. Sign in as **Juan Dela Cruz** (`free@venflo.com` / `password123`) to show Free-tier boundaries (maximum 2 active projects, manual room setup, and basic compliance checks, while AI Capture, Pro assets, AI Auto-Fix, Simulation, and PDF reports display an upgrade lock).
2. Open **Billing** to show the test upgrade checkout supporting **GCash**, **Maya**, **Card**, and **Bank Transfer**. *(Do this last if you complete the payment, as upgrading converts that demo account to Premium.)*

---

## Quick Presenter Reminders

* **Follow the order of Step 3 → Step 4:** Always clear critical compliance violations before opening Simulation, otherwise Simulation will display a safety blocker.
* **Confirm Occupancy Classification in Step 3:** New drafts start unassessed until you pick an occupancy classification (`0.65` or `1.40` m²/person).
* **Keep the story about one venue:** Using the same room from capture all the way to the scanned QR poster makes the Mobile + Web connection effortless to understand.
