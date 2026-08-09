---
title: "Program Specification & List of Modules"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Development/Construction/Build Phase — Program Specification / List of Modules"
source_pages: "140-143"
tags: [venflo, chapter-3, build-phase, program-specification, list-of-modules, team-assignments, planner-features, admin-features]
summary: "Full breakdown of VenFlo's 10 functional modules (Account Management, Project Lifecycle, Layout Design Canvas, Compliance Verification, Flow Analytics, Regulatory Knowledge Base) with per-feature Planner/Admin access and the programmer responsible for each."
---

# Program Specification & List of Modules

The program specification outlines the expected goals of the system and serves as a guideline for the development phase of the proposed system. It divides the application’s functionalities into modules, and team members are assigned to work on these modules accordingly.

### List of Modules — Assignment by Programmer

#### Account & System Settings Management (Owner: Mendez)

| Feature | Planner | Admin |
|---|---|---|
| 1. Register Account | ✓ |  |
| 2. Login/Logout Account | ✓ | ✓ |
| 3. Admin 2FA Verification |  | ✓ |
| 4. View/ Update Profile | ✓ | ✓ |
| 5. Change Password | ✓ | ✓ |
| 6. Manage Preferences | ✓ |  |
| 7. Simulation & Compliance Engine Configuration | ✓ |  |
| 8. Manage User Accounts |  | ✓ |
| 9. Admin Settings |  | ✓ |

#### Project & Layout Lifecycle Management (Owner: Malalay)

| Feature | Planner | Admin |
|---|---|---|
| 1. View Dashboard Overview | ✓ |  |
| 2. Create Project (Custom, AI-Assisted, Snap-a-Photos) | ✓ |  |
| 3. View, Filter, and Search Project List | ✓ |  |
| 4. View Project Statistics & Generate Report | ✓ |  |
| 5. View and Manage Notifications | ✓ |  |
| 6. View System Logs |  | ✓ |

#### Generative Layout Design Canvas (Owner: Flores)

| Feature | Planner | Admin |
|---|---|---|
| 1. Select Venue Type/ Asset Library | ✓ |  |
| 2. Drag and Drop Asset Placement | ✓ |  |
| 3. Auto Arrange (Heuristic Suggestion) | ✓ |  |
| 4. View/ Edit Asset Properties | ✓ |  |
| 5. View Floor Plan (Mobile, view-only) | ✓ |  |
| 6. Flag On-Site Issue | ✓ |  |
| 7. Manage Assets |  | ✓ |
| 8. Manage Venue Types |  | ✓ |

#### Constraint Analytics & Safety Verification (Owner: Flores)

| Feature | Planner | Admin |
|---|---|---|
| 1. Run Real-Time Compliance Auditing | ✓ |  |
| 2. View Violation Markers & Explanations | ✓ |  |
| 3. Query Compliance via NLP Box | ✓ |  |
| 4. Validate Path Clearances / Trace Egress Distance | ✓ |  |
| 5. Export BFP-Compliant Audit (PDF) | ✓ |  |
| 6. View Compliance Report | ✓ |  |
| 7. Edit Fire Code Rules/ Parameters |  | ✓ |
| 8. Commit & Propagate Rule Changes |  | ✓ |
| 9. Rollback Rule Version |  | ✓ |

#### Flow Analytics & Evacuation Simulation (Owner: Flores)

| Feature | Planner | Admin |
|---|---|---|
| 1. Run Live Simulation | ✓ |  |
| 2. View Flow Analytics Heatmap & Stats | ✓ |  |
| 3. Export Flow Analytics Report | ✓ |  |
| 4. View Flow Analytics Heatmap | ✓ |  |
| 5. Receive Push Notifications | ✓ |  |
| 6. Sync Offline Blueprint, Data | ✓ |  |

#### Regulatory Reference Knowledge Base (Owner: Goco)

| Feature | Planner | Admin |
|---|---|---|
| 1. Search/ Filter Fire Code References | ✓ |  |
| 2. Pin/ Bookmark Codes | ✓ |  |
| 3. View Compliance Guidelines & Acknowledge Updates | ✓ |  |

**Module totals:** Malalay, Flores (x3 groups), Mendez, and Goco each own one or more of the 10 total modules; Planners have access to 6 module groups and Admins to 4.
