---
title: "Data Dictionary"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Analysis-Design Phase — Data Dictionary"
source_pages: "119-133"
tags: [venflo, chapter-3, analysis-design-phase, data-dictionary, database-schema, tables, columns]
summary: "Full column-level schema for all 16 VenFlo database tables: User, Project, SharedLink, Asset, AssetPlacement, VenueType, Venue, VenueCapture, CapturedPhoto, FireCodeRule, ComplianceViolation, SimulationRun, FlowAnalyticsReport, Notification, SystemLog, and Report."
---

# Data Dictionary

This section presents the data dictionary for the "VenFlo" application that documents all the data elements used within the system, providing detailed descriptions of each element, its attributes, and other relevant information.

### Table 7 — USER

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| User_ID (PK) | INT | - | NOT NULL | Primary key, a unique identifier for the user |
| User_FirstName | VARCHAR | 100 | NOT NULL | User's first name |
| User_LastName | VARCHAR | 100 | NOT NULL | User's last name |
| User_Email | VARCHAR | 150 | NOT NULL | User's email address |
| User_Password | VARCHAR | 255 | NOT NULL | Hashed password credential |
| User_Type | ENUM | - | NOT NULL | User's role (Planner, Admin) |
| User_Status | VARCHAR | 50 | NOT NULL | Account status (active, blocked) |
| User_CreatedAt | TIMESTAMP | - | NOT NULL | Timestamp of account creation |

Table 8 outlines the structure of the Project table, which stores the core record for each event floor plan created within the "VenFlo" system. Every Project is linked to the Planner who created it through the Owner_ID foreign key, tying the record back to the User table.

A project's room geometry comes from one of two places. Selecting an admin-managed venue template fills it from `VenueType.Vntyp_Dimensions`; describing the room instead — through AI venue capture, the Layout Editor's blueprint panel, or the Layout Assistant chat — stores it on the project itself in `Proj_CustomDimensions`, which takes precedence when both are present. A project may therefore have no venue type at all, and until one of the two supplies a room, the compliance engine has nothing to measure.

### Table 8 — PROJECT

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Proj_ID (PK) | INT | - | NOT NULL | Unique identifier for the project |
| Owner_ID (FK) | INT | - | NOT NULL | Refers to the User (Planner) who owns this project |
| Proj_Name | VARCHAR | 150 | NOT NULL | Name of the event project |
| Proj_VenueType | VARCHAR | 100 | YES | Type of venue selected (banquet, exhibition, etc.). Optional — a planner may describe the room instead of choosing a template, in which case the geometry lives in Proj_CustomDimensions |
| Proj_CustomDimensions | JSON | - | YES | The room's own blueprint, overriding the venue template: `{width, height, doors[], windows[]}` in metres. Each door is `{id, wall, position, width, type, hinge, swing}` where `wall` is top/bottom/left/right and `type` is entrance/exit/standard; a window is the same without `type`. Written by venue capture, the Layout Editor, and the Layout Assistant's room description; read by the compliance, solver and simulation engines |
| Proj_EventDate | DATE | - | YES | Schedule the date of the event |
| Proj_Status | ENUM | - | NOT NULL | Layout status (Safe, Warning, Violation) |
| Proj_SafetyScore | FLOAT | - | YES | Overall compliance percentage |
| Proj_Optimization Score | FLOAT | - | YES | Layout optimization percentage |
| Proj_CreatedAt | TIMESTAMP | - | NOT NULL | Timestamp of project creation |

Table 9 outlines the SharedLink table, which manages secure, view-only project sharing via tokenized URLs and scannable QR codes for external stakeholders. It supports hashed passcodes for restricted viewer authorization. When linked to a specific FlowAnalyticsReport, the record displays a frozen simulation snapshot rather than the planner's live, editable canvas to ensure layout consistency during on-site inspections.

### Table 9 — SHAREDLINK

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Shrlk_ID (PK) | INT | - | NOT NULL | Unique identifier for the shared link |
| Proj_ID (FK) | INT | - | NOT NULL | Project ID for view-only access. |
| Far_ID (FK) | INT | - | YES | Snapshot of Flow Analytics Report (optional). |
| Shrlk_Token | VARCHAR | 64 | NOT NULL | Token for URL/QR code. |
| Shrlk_PasscodeH ash | VARCHAR | 255 | YES | Optional access passcode. |
| Shrlk_IsActive | BOOLEAN | - | NOT NULL | Link validity status. |
| Shrlk_CreatedAt | TIMESTAMP | - | NOT NULL | Generation timestamp. |

Table 10 defines the Asset table, which is managed by Admins through Display Management and consumed by Planners in the Layout Editor. It stores each asset's dimensions. The Asset_ID field is referenced by every placed instance of that asset across all projects.

### Table 10 — ASSET

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Asset_ID (PK) | INT | - | NOT NULL | Unique identifier for the asset (furniture/structure) |
| Asset_Name | VARCHAR | 150 | NOT NULL | Display name of the asset |
| Asset_Category | VARCHAR | 100 | NOT NULL | Category (table, booth, stage, structure) |
| Asset_Width | DECIMAL | - | NOT NULL | Width in meters |
| Asset_Length | DECIMAL | - | NOT NULL | Length in meters |
| Asset_BehaviorRu les | TEXT | - | YES | Interaction/proximi ty rules for the solver |
| Asset_Constraints | TEXT | - | YES | Safety-related placement constraints |
| Asset_CreatedBy( FK) | INT | - | NOT NULL | Refers to the Admin who created the asset |

Table 11 outlines the AssetPlacement table, which records the exact coordinates, rotation, and project association of each individual asset instance placed on a floor plan. This table is what the heuristic constraint solver reads from and writes to when auto-arranging or validating a layout.

### Table 11 — ASSET PLACEMENT

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| AsstP_ID (PK) | INT | - | NOT NULL | Unique identifier for the placed asset instance |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project this placement belongs to |
| Asset_ID (FK) | INT | - | NOT NULL | Refers to the asset type being placed |
| AsstP_X | DECIMAL | - | NOT NULL | X-coordinate on the canvas |
| AsstP_Y | DECIMAL | - | NOT NULL | Y-coordinate on the canvas |
| AsstP_Rotation | INT | - | YES | Rotation angle in degrees |
| AsstP_UpdatedAt | TIMESTAMP | - | NOT NULL | Timestamp of last position update |

Table 12 describes the VenueType table, which stores reusable venue floor-plan templates managed by Admins through Display Management. Planners select from these templates when starting a new project, rather than defining venue structure from scratch each time. A Venue record is likewise classified under a VenueType.

### Table 12 — VENUE TYPE

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Vntyp_ID (PK) | INT | - | NOT NULL | Unique identifier for the venue template |
| Vntyp_Name | VARCHAR | 150 | NOT NULL | Name of the venue template |
| Vntyp_Structural Data | TEXT | - | YES | Encoded wall/column/doo r layout data |
| Vntyp_MaxCapa city | INT | - | YES | Maximum occupant capacity for this venue type |
| Vntyp_CreatedB y (FK) | INT | - | NOT NULL | Refers to the Admin who created the template |

Table 13 defines the Venue table, which records each physical venue a Planner has set up on the platform — its name and the VenueType template it is classified under. A Venue is the entity a VenueCapture session is performed against, giving each capture a stable, reusable record of the physical location it describes, independent of any single Project.

### Table 13 — VENUE

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Venue_ID (PK) | INT | - | NOT NULL | Unique identifier for the venue |
| Venue_Name | VARCHAR | 150 | NOT NULL | Name of the physical venue (e.g., "Cebu Grand Convention Hall") |
| Vntyp_ID (FK) | INT | - | YES | Refers to the VenueType template this venue is classified under |
| Venue_CreatedAt | TIMESTAMP | - | NOT NULL | Timestamp the venue record was created |

Table 14 defines the VenueCapture table, which stores the outcome of a planner's four corner photo capture session, distinct from the reusable VenueType templates managed by Admins. It records the generated room polygon, the confidence level of the estimate, and whether the planner has reviewed and confirmed the layout before it becomes usable for compliance validation. Each capture belongs to the Project it was taken for and also references the physical Venue being captured, so the same Venue's capture history can be traced across the projects that have used it.

### Table 14 — VENUE CAPTURE

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Capture_ID (PK) | INT | - | NOT NULL | Unique identifier for the capture session |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project this capture belongs to |
| Venue_ID (FK) | INT | - | NOT NULL | Refers to the venue being captured |
| Capture_Met hod | ENUM | - | NOT NULL | Capture method used (Snap, Upload) |
| Capture_Def aultHeightUs ed | DECIMAL | - | YES | Venue-type default ceiling height applied as scale reference |
| Capture_Gen eratedPolygo n | TEXT | - | YES | Encoded coordinate polygon representing the estimated room outline |
| Capture_Ove rallConfiden ce | ENUM | - | YES | System-computed confidence level (High, Medium, Low) |
| Capture_Stat us | ENUM | - | NOT NULL | Review status (Pending Review, Confirmed, Adjusted) |
| Capture_Cre atedAt | TIMESTAMP | - | NOT NULL | Timestamp when the capture was generated. |

Table 15 outlines the CapturePhoto table, which stores each of the four individual corner photographs associated with a capture session, along with the per-photo confidence score and reference basis used for scale estimation. Low-confidence entries in this table drive the system's prompt for the planner to retake a specific corner rather than the entire sequence.

### Table 15 — CAPTURED PHOTO

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Photo_ID (PK) | INT | - | NOT NULL | Unique identifier for the individual corner photo |
| Capture_ID (FK) | INT | 150 | NOT NULL | Refers to the capture session this photo belongs to |
| Photo_CornerLa bel | ENUM | - | NOT NULL | Corner position (Front-Left, FrontRight, Back-Right, Back-Left) |
| Photo_URL | TEXT | - | NOT NULL | Path to the stored image in Cloud Storage |
| Photo_Confiden ceScore | FLOAT | - | YES | Confidence score of geometry detection for this photo |
| Photo_Reference Used | VARCHAR | 100 | YES | Reference basis applied (Default Ceiling Height, Detected Door, etc.) |
| Photo_Uploaded At | TIMESTAMP | - | NOT NULL | Timestamp the photo was uploaded. |

Table 16 defines the FireCodeRule table, which stores the RA 9514-derived compliance thresholds Admins manage through Fire Code Rules Management. Each rule change is versioned, supporting the rollback capability described in the UI specification, and is the source of truth that the Constraint Analytics engine validates layouts against.

### Table 16 — FIRECODE RULE

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Frcode_ID (PK) | INT | - | NOT NULL | Unique identifier for the compliance rule |
| Frcode_Metric | VARCHAR | 100 | NOT NULL | Metric governed (occupant load, aisle width, etc.) |
| Frcode_Value | DECIMAL | - | NOT NULL | Threshold value for the metric |
| Frcode_Version | INT | - | NOT NULL | Version number of this rule |
| Frcode_Updated By (FK) | INT | - | NOT NULL | Refers to the Admin who last modified the rule |
| Frcode_Updated At | TIMESTAMP | - | NOT NULL | Timestamp of last rule update |

Table 17 presents the ComplianceViolation table, which logs each individual rule violation detected by the Real-Time Code Auditing engine, including its location on the canvas and the specific rule breached. This table feeds both the red-pin markers in Constraint Analytics and the exportable audit PDF.

### Table 17 — COMPLIANCE VIOLATION

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Vltn_ID (PK) | INT | - | NOT NULL | Unique identifier for the violation record |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project where the violation occurred |
| Frcode_ID (FK) | INT | - | YES | Refers to the rule that was violated |
| Vltn_X | DECIMAL | - | YES | X-coordinate of the violation marker |
| Vltn_Y | DECIMAL | - | NOT NULL | Y-coordinate of the violation marker |
| Vltn_Description | TEXT | - | NOT NULL | Plain-language explanation of the violation |
| Vltn_ResolvedFl ag | BOOLEAN | - | NOT NULL | Whether the violation has been resolved |
| Vltn_DetectedAt | TIMESTAMP | - | NOT NULL | Timestamp the violation was flagged |

Table 18 outlines the SimulationRun table, which stores the configuration and metadata of each live crowd-movement simulation a Planner executes, including the event phase, zone distribution, and spawn point settings defined in the Simulation screen.

### Table 18 — SIMULATION RUN

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Sim_ID (PK) | INT | - | NOT NULL | Unique identifier for the simulation run |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project being simulated |
| Sim_EventPhase | VARCHAR | 100 | NOT NULL | Event phase label (e.g., "1:30 Lunch") |
| Sim_ZoneDistri bution | TEXT | - | NOT NULL | Encoded zone distribution percentages |
| Sim_SpeedMulti plier | FLOAT | - | NOT NULL | Crowd movement speed multiplier |
| Sim_SpawnPoin ts | TEXT | - | NOT NULL | Encoded spawn point coordinates |
| Sim_RunAt | TIMESTAMP | - | NOT NULL | Timestamp the simulation was executed |

Table 19 defines the FlowAnalyticsReport table, which stores the frozen, post-run statistics and heatmap reference generated after a Simulation completes. This is the record viewed in the Flow Analytics screen and exported for reports or defense material.

### Table 19 — FLOW ANALYTICS REPORT

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Far_ID (PK) | INT | - | NOT NULL | Unique identifier for the analytics report |
| Sim_ID (FK) | INT | - | NOT NULL | Refers to the simulation run that this report summarizes |
| Far_HeatmapUR L | TEXT | - | NOT NULL | Path to the generated heatmap image/data |
| Far_AvgTimeTo Zone | FLOAT | - | YES | Average time to reach a zone (seconds) |
| Far_MaxCrowd Count | INT | - | YES | Peak crowd count recorded |
| Far_NearestExit Dist | FLOAT | - | YES | Distance to the nearest exit |
| Far_GeneratedA t | TIMESTAMP | - | NOT NULL | Timestamp the report was generated |

Table 20 presents the Notification table, which stores system-generated alerts covering spatial violations, compliance threshold breaches, and regulatory guidance updates, mirrored across both web and mobile. Each notification is tied to the Project it concerns rather than to a User directly; the recipient Planner is reached through that Project's Owner_ID.

### Table 20 — NOTIFICATION

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Notif_ID (PK) | INT | - | NOT NULL | Unique identifier for the notification |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project this notification concerns |
| Notif_Type | VARCHAR | 150 | NOT NULL | Type (Spatial Violation, Compliance Threshold, Regulatory Guidance, etc.) |
| Notif_Severity | ENUM | - | NOT NULL | Severity level (Critical, Warning, Info) |
| Notif_Message | TEXT | - | NOT NULL | Notification content |
| Notif_ReadFlag | BOOLEAN | - | NOT NULL | Whether the notification has been read |
| Notif_CreatedAt | TIMESTAMP | - | NOT NULL | Timestamp the notification was generated |

Table 21 describes the SystemLog table, which records platform-wide activity for Admin review through the System Logs screen, supporting filtering by severity, type, and time, as well as CSV export for external handoff.

### Table 21 — SYSTEM LOG

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| SysLog_ID (PK) | INT | - | NOT NULL | Unique identifier for the log entry |
| SysLog_Type | VARCHAR | - | NOT NULL | Log type (info, warning, error, critical) |
| SysLog_Messag e | TEXT | - | NOT NULL | Log message content |
| SysLog_Source (FK) | INT | - | YES | Refers to the User/source that triggered the log |
| SysLog_IPAddre ss | VARCHAR | - | YES | IP address associated with the event |
| SysLog_Timesta mp | TIMESTAMP | - | YES | Timestamp of the logged event |

Table 22 outlines the Report table, which consolidates all exportable outputs across the system, including BFP-compliant compliance audits, Flow Analytics summaries, and Project Statistics reports, in either PDF or CSV format depending on their use case.

### Table 22 — REPORT

| Column Name | Data Type | Field Size | Null | Description |
|---|---|---|---|---|
| Rprt_ID (PK) | INT | - | NOT NULL | Unique identifier for the generated report |
| Proj_ID (FK) | INT | - | NOT NULL | Refers to the project the report covers |
| Rprt_Type | ENUM | - | NOT NULL | Report type (Compliance Audit, Flow Analytics, Project Statistics) |
| Rprt_Format | ENUM | - | NOT NULL | Export format (PDF, CSV) |
| Rprt_FileURL | TEXT | - | NOT NULL | Path to the generated file |
| Rprt_Generated At | TIMESTAMP | - | NOT NULL | Timestamp the report was generated |
