---
title: "Database Design & Entity Relationship Diagram"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Analysis-Design Phase — Database Design / Entity Relationship Diagram"
source_pages: "116-118"
tags: [venflo, chapter-3, analysis-design-phase, database-design, erd, entity-relationship-diagram, data-model]
summary: "VenFlo's entity-relationship model: User, Project, Venue, VenueType, VenueCapture, AssetPlacement, FireCodeRule, ComplianceViolation, SimulationRun, Notification, and SharedLink entities and how they connect."
---

# Database Design & Entity Relationship Diagram

erDiagram
    User ||--o{ SystemLog : "Logs"
    User ||--o{ Project : "owns"

    Project ||--o{ Notification : "Triggers"
    Project ||--o{ VenueCapture : "has"
    Project }o--|| VenueType : "uses"
    Project ||--o{ AssetPlacement : "contains"
    Project ||--o{ SimulationRun : "runs"
    Project ||--o{ ComplianceViolation : "generates"
    Project ||--o{ Report : "produces"
    Project ||--o{ SharedLink : "has"

    VenueType ||--o{ Venue : "Classifies"
    Venue ||--o{ VenueCapture : "Capture via"

    VenueCapture ||--|{ CapturedPhoto : "Contains"

    Asset ||--o{ AssetPlacement : "placed in"

    SimulationRun ||--o| FlowAnalyticsReport : "produces"
    FlowAnalyticsReport ||--o{ SharedLink : "shared via"

    ComplianceViolation }o--|| FireCodeRule : "refers"

    User {
        int User_ID PK
        string User_FirstName
        string User_LastName
        string User_Email
        string User_Password
        string User_Type
        string User_Status
        datetime User_CreatedAt
    }

    SystemLog {
        int SysLog_ID PK
        string SysLog_Type
        string SysLog_Message
        int SysLog_Source FK
        string SysLog_IPAddress
        datetime SysLog_Timestamp
    }

    Notification {
        int Notif_ID PK
        int Proj_ID FK
        string Notif_Type
        string Notif_Severity
        string Notif_Message
        boolean Notif_ReadFlag
        datetime Notif_CreatedAt
    }

    Venue {
        int Venue_ID PK
        string Venue_Name
        int Vntyp_ID FK
        datetime Venue_CreatedAt
    }

    VenueType {
        int Vntyp_ID PK
        json Vntyp_StructuralData
        int Vntyp_MaxCapacity
        string Vntyp_Name
        int Vntyp_CreatedBy FK
    }

    Project {
        int Proj_ID PK
        int Owner_ID FK
        string Proj_Name
        string Proj_VenueType
        datetime Proj_EventDate
        string Proj_Status
        decimal Proj_SafetyScore
        decimal Proj_OptimizationScore
        datetime Proj_CreatedAt
    }

    VenueCapture {
        int Capture_ID PK
        int Proj_ID FK
        int Venue_ID FK
        string Capture_Method
        decimal Capture_DefaultHeightUsed
        json Capture_GeneratedPolygon
        decimal Capture_OverallConfidence
        datetime Capture_CreatedAt
    }

    CapturedPhoto {
        int Photo_ID PK
        int Capture_ID FK
        string Photo_CornerLabel
        string Photo_URL
        decimal Photo_ConfidenceScore
        string Photo_ReferenceUsed
        datetime Photo_UploadedAt
    }

    AssetPlacement {
        int AsstP_ID PK
        int Project_ID FK
        int Asset_ID FK
        decimal AsstP_X
        decimal AsstP_Y
        decimal AsstP_Rotation
        datetime AsstP_UpdatedAt
    }

    Asset {
        int Asset_ID PK
        string Asset_Name
        string Asset_Category
        decimal Asset_Width
        decimal Asset_Length
        json Asset_BehaviorRules
        json Asset_Constraints
        int Asset_CreatedBy FK
    }

    SimulationRun {
        int Sim_ID PK
        int Proj_ID FK
        string Sim_EventPhase
        json Sim_ZoneDistribution
        decimal Sim_SpeedMultiplier
        json Sim_SpawnPoints
        datetime Sim_RunAt
    }

    FlowAnalyticsReport {
        int Far_ID PK
        int Sim_Run FK
        string Far_HeatmapURL
        decimal Far_AvgTimeToZone
        int Far_MaxCrowdCount
        decimal Far_NearestExitDist
        datetime Far_GeneratedAt
    }

    ComplianceViolation {
        int Vltn_ID PK
        int Proj_ID FK
        int Frcode_ID FK
        decimal Vltn_X
        decimal Vltn_Y
        string Vltn_Description
        boolean Vltn_ResolvedFlag
        datetime Vltn_DetectedAt
    }

    FireCodeRule {
        int Frcode_ID PK
        string Frcode_Metric
        decimal Frcode_Value
        string Frcode_Version
        int Frcode_UpdatedBy FK
        datetime Frcode_UpdatedAt
    }

    Report {
        int Rprt_ID PK
        int Proj_ID FK
        string Rprt_Type
        string Rprt_Format
        string Rprt_FileURL
        datetime Rprt_GeneratedAt
    }

    SharedLink {
        int Shrlk_ID PK
        int Proj_ID FK
        int Far_ID FK
        string Shrlk_Token
        string Shrlk_PasscodeHash
        boolean Shrlk_IsActive
        datetime Shrlk_CreatedAt
    }
    
This section refers to the process of creating a detailed data structure for storing, managing, and organizing data in a database management system (DBMS). It involves designing the layout, relationships, and rules that govern how data is stored and accessed within the database. Figure 56: Entity Relationship Diagram

Figure 56 presents the Entity Relationship Diagram (ERD) of the "VenFlo" platform, illustrating the structural relationships between its primary entities, designed to support event floor planning, fire-safety compliance validation, and crowd-flow simulation.

At the heart of the system lies the User entity, which stores crucial account details such as name, email, password, and user type (Planner or Admin). Planners interact with the platform by creating projects, which are captured in the Project entity, containing metadata like venue type, event date, safety score, and optimization score.

Each Project selects a VenueType, the reusable, Admin-managed template (banquet, exhibition, etc.) that a Venue's structural layout is based on. VenueType is also the classification carried by the Venue entity, which records the physical location's own name and other identifying details, separate from the template it follows. A Venue is what a VenueCapture session is performed against, capturing the four-corner photo outline of that physical location. Additionally, each Project may itself be associated with a VenueCapture record — the outcome of the capture process run for that project — which references both the Project it was taken for and the Venue it describes, so a location's capture history stays traceable even as it is reused across projects. A VenueCapture is composed of four individual CapturedPhoto entries, each corresponding to one corner of the venue, allowing the system to track per-photo confidence alongside the final reconciled room geometry.

The Project entity is directly linked to the AssetPlacement entity, which records the exact coordinates, rotation, and asset type placed within each layout. AssetPlacements reference items from the Asset entity, which stores furniture, booth, and stage definitions managed by admins.

The FireCodeRule entity stores versioned RA 9514 compliance thresholds maintained by admins. These rules may be referenced by the ComplianceViolation entity, which logs each instance where a layout breaches a specific rule, including its location and description.

Simulation runs are created when planners execute a crowd-movement simulation for a project. These runs are tracked in the SimulationRun entity, which stores the event phase, zone distribution, and spawn point configuration. The FlowAnalyticsReport entity records the resulting heatmap and summary statistics, including average time to zone and peak crowd count, confirming the outcome of each simulation run — at most one report per run.

The Notification entity plays a crucial role in keeping users informed of key events such as compliance violations, threshold breaches, and regulatory updates. Each notification is triggered by and connected to a specific Project rather than directly to a User, since the events that raise a notification — a violation, a simulation result, a capture update — are project-scoped; the recipient Planner is reached through that Project's Owner_ID. Each notification is timestamped for easy tracking.

The SharedLink entity enables secure, view-only sharing of project blueprints through unique encrypted links or QR codes. It belongs to a Project and can optionally reference a FlowAnalyticsReport, allowing stakeholders and inspectors to view a specific simulation snapshot without a VenFlo account. Security is provided through optional passcode protection and an active status that allows shared links to be revoked without deleting records.

This ERD emphasizes the modular and interconnected nature of the VenFlo platform, where projects, assets, compliance rules, and simulations are closely integrated. This structure ensures efficient management and traceability of all activities across the platform, enhancing the user experience and ensuring safety compliance in event planning services.
