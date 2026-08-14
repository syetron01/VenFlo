-- ============================================================================
-- VenFlo — Initial Database Schema
-- PostgreSQL 15+ / PostGIS 3+
--
-- Convention:
--   Non-FK columns:  {TableAbbr}_{ColumnName}   (e.g. Proj_Name, User_Email)
--   FK columns:      {RefTableAbbr}_ID          (e.g. Proj_ID, User_ID)
--   PK columns:      {TableAbbr}_ID             (e.g. User_ID, Proj_ID)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- 1. USER — Planner & Admin accounts
--    Auth via Firebase; this table stores profile + preferences
-- ============================================================================
CREATE TABLE "User" (
    User_ID              SERIAL PRIMARY KEY,
    User_FirebaseUID     VARCHAR(128)  NOT NULL UNIQUE,
    User_FirstName       VARCHAR(100)  NOT NULL,
    User_LastName        VARCHAR(100)  NOT NULL,
    User_Email           VARCHAR(150)  NOT NULL UNIQUE,
    User_Type            VARCHAR(20)   NOT NULL DEFAULT 'planner'
                            CHECK (User_Type IN ('planner', 'admin')),
    User_Tier            VARCHAR(20)   NOT NULL DEFAULT 'free'
                            CHECK (User_Tier IN ('free', 'premium')),
    User_Company         VARCHAR(150),
    User_Status          VARCHAR(20)   NOT NULL DEFAULT 'active'
                            CHECK (User_Status IN ('active', 'blocked', 'flagged')),
    User_2FAEnabled      BOOLEAN       NOT NULL DEFAULT FALSE,
    User_Avatar          TEXT,
    User_CreatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    User_LastLogin       TIMESTAMPTZ,
    User_Preferences     JSONB         NOT NULL DEFAULT '{}',
    User_EngineConfig    JSONB         NOT NULL DEFAULT '{}'
);

CREATE INDEX idx_user_firebase_uid ON "User" (User_FirebaseUID);
CREATE INDEX idx_user_email        ON "User" (User_Email);
CREATE INDEX idx_user_type         ON "User" (User_Type);
CREATE INDEX idx_user_status       ON "User" (User_Status);


-- ============================================================================
-- 2. VENUE TYPE — Reusable venue templates (admin-managed)
-- ============================================================================
CREATE TABLE VenueType (
    Vntyp_ID             SERIAL PRIMARY KEY,
    Vntyp_Name           VARCHAR(150)  NOT NULL,
    Vntyp_Dimensions     JSONB         NOT NULL DEFAULT '{}',
    Vntyp_Shape          VARCHAR(50)
                            CHECK (Vntyp_Shape IN ('rectangular', 'l-shaped', 'irregular')),
    Vntyp_MaxCapacity    INT,
    Vntyp_CreatedBy      INT           NOT NULL REFERENCES "User" (User_ID),
    Vntyp_LastModified   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    Vntyp_Boundary       GEOMETRY(POLYGON, 4326)
);

CREATE INDEX idx_venuetype_createdby ON VenueType (Vntyp_CreatedBy);
CREATE INDEX idx_venuetype_boundary  ON VenueType USING GIST (Vntyp_Boundary);


-- ============================================================================
-- 3. PROJECT — Core floor plan record
-- ============================================================================
CREATE TABLE Project (
    Proj_ID              SERIAL PRIMARY KEY,
    Owner_ID             INT           NOT NULL REFERENCES "User" (User_ID),
    Vntyp_ID             INT           REFERENCES VenueType (Vntyp_ID) ON DELETE SET NULL,
    Proj_Name            VARCHAR(150)  NOT NULL,
    Proj_VenueName       VARCHAR(200),
    Proj_EventDate       DATE,
    Proj_Status          VARCHAR(50)   NOT NULL DEFAULT 'active'
                            CHECK (Proj_Status IN ('active', 'completed', 'archived')),
    Proj_Occupancy       INT,
    Proj_Version         INT           NOT NULL DEFAULT 1,
    Proj_Thumbnail       TEXT,
    Proj_CreatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    Proj_UpdatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    Proj_DeletedAt       TIMESTAMPTZ,
    Proj_Boundary        GEOMETRY(POLYGON, 4326)
);

CREATE INDEX idx_project_owner     ON Project (Owner_ID);
CREATE INDEX idx_project_venuetype ON Project (Vntyp_ID);
CREATE INDEX idx_project_status    ON Project (Proj_Status);
CREATE INDEX idx_project_boundary  ON Project USING GIST (Proj_Boundary);
CREATE INDEX idx_project_deleted   ON Project (Proj_DeletedAt) WHERE Proj_DeletedAt IS NOT NULL;


-- ============================================================================
-- 4. ASSET — Furniture/booth/stage definitions (admin-managed library)
-- ============================================================================
CREATE TABLE Asset (
    Asset_ID             SERIAL PRIMARY KEY,
    Asset_Name           VARCHAR(150)  NOT NULL,
    Asset_Category       VARCHAR(100)  NOT NULL,
    Asset_Width          DECIMAL(10,3) NOT NULL,
    Asset_Length         DECIMAL(10,3) NOT NULL,
    Asset_Color          VARCHAR(7),
    Asset_IsPro          BOOLEAN       NOT NULL DEFAULT FALSE,
    Asset_BehaviorRules  TEXT,
    Asset_Constraints    TEXT,
    Asset_CreatedBy      INT           NOT NULL REFERENCES "User" (User_ID),
    Asset_CreatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    Asset_UpdatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_asset_category  ON Asset (Asset_Category);
CREATE INDEX idx_asset_createdby ON Asset (Asset_CreatedBy);
CREATE INDEX idx_asset_ispro     ON Asset (Asset_IsPro);


-- ============================================================================
-- 5. ASSET PLACEMENT — Placed asset instance on a project canvas
-- ============================================================================
CREATE TABLE AssetPlacement (
    AsstP_ID             SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Asset_ID             INT           NOT NULL REFERENCES Asset (Asset_ID) ON DELETE RESTRICT,
    AsstP_X              DECIMAL(10,3) NOT NULL,
    AsstP_Y              DECIMAL(10,3) NOT NULL,
    AsstP_Rotation       INT           DEFAULT 0,
    AsstP_Width          DECIMAL(10,3),
    AsstP_Height         DECIMAL(10,3),
    AsstP_Label          VARCHAR(150),
    AsstP_UpdatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    AsstP_Geometry       GEOMETRY(POINT, 4326)
);

CREATE INDEX idx_placement_project  ON AssetPlacement (Proj_ID);
CREATE INDEX idx_placement_asset    ON AssetPlacement (Asset_ID);
CREATE INDEX idx_placement_geometry ON AssetPlacement USING GIST (AsstP_Geometry);


-- ============================================================================
-- 6. VENUE CAPTURE — 4-corner photo capture session outcome
-- ============================================================================
CREATE TABLE VenueCapture (
    Capture_ID                SERIAL PRIMARY KEY,
    Proj_ID                   INT         NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Capture_Method            VARCHAR(20) NOT NULL
                                 CHECK (Capture_Method IN ('Snap', 'Upload')),
    Capture_DefaultHeightUsed DECIMAL(10,3),
    Capture_GeneratedPolygon  TEXT,
    Capture_OverallConfidence VARCHAR(20)
                                 CHECK (Capture_OverallConfidence IN ('High', 'Medium', 'Low')),
    Capture_Status            VARCHAR(30) NOT NULL DEFAULT 'Pending Review'
                                 CHECK (Capture_Status IN ('Pending Review', 'Confirmed', 'Adjusted')),
    Capture_CreatedAt         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_capture_project ON VenueCapture (Proj_ID);
CREATE INDEX idx_capture_status  ON VenueCapture (Capture_Status);


-- ============================================================================
-- 7. CAPTURED PHOTO — Individual corner photo within a capture session
-- ============================================================================
CREATE TABLE CapturedPhoto (
    Photo_ID               SERIAL PRIMARY KEY,
    Capture_ID             INT          NOT NULL REFERENCES VenueCapture (Capture_ID) ON DELETE CASCADE,
    Photo_CornerLabel      VARCHAR(20)  NOT NULL
                              CHECK (Photo_CornerLabel IN ('Front-Left','Front-Right','Back-Right','Back-Left')),
    Photo_URL              TEXT         NOT NULL,
    Photo_ConfidenceScore  FLOAT,
    Photo_ReferenceUsed    VARCHAR(100),
    Photo_UploadedAt       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_photo_capture ON CapturedPhoto (Capture_ID);


-- ============================================================================
-- 8. FIRE CODE RULE — RA 9514 compliance thresholds (admin-managed, versioned)
-- ============================================================================
CREATE TABLE FireCodeRule (
    Frcode_ID               SERIAL PRIMARY KEY,
    Frcode_Category         VARCHAR(100),
    Frcode_Section          VARCHAR(100),
    Frcode_Title            VARCHAR(200) NOT NULL,
    Frcode_Metric           VARCHAR(100) NOT NULL,
    Frcode_Value            DECIMAL(10,4) NOT NULL,
    Frcode_Unit             VARCHAR(50),
    Frcode_Operator         VARCHAR(10)
                               CHECK (Frcode_Operator IN ('>=', '<=', '=', '>', '<')),
    Frcode_Description      TEXT,
    Frcode_ComplianceLevel  VARCHAR(20) NOT NULL DEFAULT 'mandatory'
                               CHECK (Frcode_ComplianceLevel IN ('mandatory', 'recommended')),
    Frcode_Version          INT         NOT NULL DEFAULT 1,
    Frcode_UpdatedBy        INT         NOT NULL REFERENCES "User" (User_ID),
    Frcode_UpdatedAt        TIMESTAMPTZ NOT NULL DEFAULT now(),
    Frcode_IsActive         BOOLEAN     NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_frcode_metric   ON FireCodeRule (Frcode_Metric);
CREATE INDEX idx_frcode_category ON FireCodeRule (Frcode_Category);
CREATE INDEX idx_frcode_active   ON FireCodeRule (Frcode_IsActive) WHERE Frcode_IsActive = TRUE;


-- ============================================================================
-- 9. FIRE CODE RULE VERSION — Historical values for admin rollback
-- ============================================================================
CREATE TABLE FireCodeRuleVersion (
    FrcV_ID              SERIAL PRIMARY KEY,
    Frcode_ID            INT           NOT NULL REFERENCES FireCodeRule (Frcode_ID) ON DELETE CASCADE,
    FrcV_Version         INT           NOT NULL,
    FrcV_Value           DECIMAL(10,4) NOT NULL,
    FrcV_UpdatedBy       INT           NOT NULL REFERENCES "User" (User_ID),
    FrcV_UpdatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (Frcode_ID, FrcV_Version)
);

CREATE INDEX idx_frcv_frcode ON FireCodeRuleVersion (Frcode_ID);


-- ============================================================================
-- 10. COMPLIANCE VIOLATION — Individual rule breach detected during validation
-- ============================================================================
CREATE TABLE ComplianceViolation (
    Vltn_ID              SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Frcode_ID            INT           REFERENCES FireCodeRule (Frcode_ID) ON DELETE SET NULL,
    Vltn_X               DECIMAL(10,3),
    Vltn_Y               DECIMAL(10,3),
    Vltn_Severity        VARCHAR(20)   NOT NULL DEFAULT 'warning'
                            CHECK (Vltn_Severity IN ('critical', 'warning', 'info')),
    Vltn_Description     TEXT          NOT NULL,
    Vltn_ResolvedFlag    BOOLEAN       NOT NULL DEFAULT FALSE,
    Vltn_DetectedAt      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    Vltn_Geometry        GEOMETRY(POINT, 4326)
);

CREATE INDEX idx_violation_project   ON ComplianceViolation (Proj_ID);
CREATE INDEX idx_violation_frcode    ON ComplianceViolation (Frcode_ID);
CREATE INDEX idx_violation_resolved  ON ComplianceViolation (Vltn_ResolvedFlag);
CREATE INDEX idx_violation_geometry  ON ComplianceViolation USING GIST (Vltn_Geometry);


-- ============================================================================
-- 11. SIMULATION RUN — Crowd movement simulation configuration + metadata
-- ============================================================================
CREATE TABLE SimulationRun (
    Sim_ID               SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Sim_EventPhase       VARCHAR(100)  NOT NULL,
    Sim_ZoneDistribution JSONB         NOT NULL DEFAULT '{}',
    Sim_SpeedMultiplier  FLOAT         NOT NULL DEFAULT 1.0,
    Sim_SpawnPoints      JSONB         NOT NULL DEFAULT '[]',
    Sim_RunAt            TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_simulation_project ON SimulationRun (Proj_ID);


-- ============================================================================
-- 12. FLOW ANALYTICS REPORT — Post-run heatmap + stats (frozen snapshot)
-- ============================================================================
CREATE TABLE FlowAnalyticsReport (
    Far_ID               SERIAL PRIMARY KEY,
    Sim_ID               INT           NOT NULL REFERENCES SimulationRun (Sim_ID) ON DELETE CASCADE,
    Far_HeatmapURL       TEXT          NOT NULL,
    Far_AvgTimeToZone    FLOAT,
    Far_MaxCrowdCount    INT,
    Far_NearestExitDist  FLOAT,
    Far_GeneratedAt      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_flowreport_simulation ON FlowAnalyticsReport (Sim_ID);


-- ============================================================================
-- 13. SHARED LINK — Tokenized view-only project sharing
-- ============================================================================
CREATE TABLE SharedLink (
    Shrlk_ID             SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Far_ID               INT           REFERENCES FlowAnalyticsReport (Far_ID) ON DELETE SET NULL,
    Shrlk_Token          VARCHAR(64)   NOT NULL UNIQUE,
    Shrlk_PasscodeHash   VARCHAR(255),
    Shrlk_IsActive       BOOLEAN       NOT NULL DEFAULT TRUE,
    Shrlk_CreatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_sharedlink_project ON SharedLink (Proj_ID);
CREATE INDEX idx_sharedlink_token   ON SharedLink (Shrlk_Token);
CREATE INDEX idx_sharedlink_active  ON SharedLink (Shrlk_IsActive);


-- ============================================================================
-- 14. NOTIFICATION — System alerts (violations, compliance, regulatory)
-- ============================================================================
CREATE TABLE Notification (
    Notif_ID             SERIAL PRIMARY KEY,
    User_ID              INT           NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    Notif_Title          VARCHAR(200),
    Notif_Type           VARCHAR(150)  NOT NULL,
    Notif_Severity       VARCHAR(20)   NOT NULL DEFAULT 'info'
                            CHECK (Notif_Severity IN ('critical', 'warning', 'info')),
    Notif_Message        TEXT          NOT NULL,
    Notif_Action         VARCHAR(100),
    Notif_ActionLink     VARCHAR(500),
    Notif_ReadFlag       BOOLEAN       NOT NULL DEFAULT FALSE,
    Notif_CreatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_notification_user ON Notification (User_ID);
CREATE INDEX idx_notification_read ON Notification (User_ID, Notif_ReadFlag);


-- ============================================================================
-- 15. SYSTEM LOG — Platform-wide audit trail (structured logging)
-- ============================================================================
CREATE TABLE SystemLog (
    SysLog_ID            SERIAL PRIMARY KEY,
    SysLog_Severity      VARCHAR(20)   NOT NULL
                            CHECK (SysLog_Severity IN ('info', 'warning', 'error', 'critical')),
    SysLog_Module        VARCHAR(100)  NOT NULL,
    SysLog_Event         VARCHAR(200)  NOT NULL,
    SysLog_Detail        TEXT,
    SysLog_Source        INT           REFERENCES "User" (User_ID) ON DELETE SET NULL,
    SysLog_IPAddress     VARCHAR(45),
    SysLog_Timestamp     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_syslog_severity  ON SystemLog (SysLog_Severity);
CREATE INDEX idx_syslog_module    ON SystemLog (SysLog_Module);
CREATE INDEX idx_syslog_timestamp ON SystemLog (SysLog_Timestamp DESC);
CREATE INDEX idx_syslog_source    ON SystemLog (SysLog_Source);


-- ============================================================================
-- 16. REPORT — Exported outputs (PDF/CSV)
-- ============================================================================
CREATE TABLE Report (
    Rprt_ID              SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    Rprt_Type            VARCHAR(50)   NOT NULL
                            CHECK (Rprt_Type IN ('Compliance Audit','Flow Analytics','Project Statistics')),
    Rprt_Format          VARCHAR(10)   NOT NULL
                            CHECK (Rprt_Format IN ('PDF', 'CSV')),
    Rprt_FileURL         TEXT          NOT NULL,
    Rprt_GeneratedAt     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_project ON Report (Proj_ID);
CREATE INDEX idx_report_type    ON Report (Rprt_Type);


-- ============================================================================
-- 17. FIRE CODE ARTICLE — Educational KB articles (separate from programmatic rules)
-- ============================================================================
CREATE TABLE FireCodeArticle (
    FrcA_ID              SERIAL PRIMARY KEY,
    Frcode_ID            INT           REFERENCES FireCodeRule (Frcode_ID) ON DELETE SET NULL,
    FrcA_Chapter         VARCHAR(100)  NOT NULL,
    FrcA_Section         VARCHAR(100)  NOT NULL,
    FrcA_Title           VARCHAR(200)  NOT NULL,
    FrcA_PlainText       TEXT          NOT NULL,
    FrcA_Compliance      VARCHAR(20)   NOT NULL DEFAULT 'mandatory'
                            CHECK (FrcA_Compliance IN ('mandatory', 'recommended')),
    FrcA_RuleTag         VARCHAR(100),
    FrcA_IsPinned        BOOLEAN       NOT NULL DEFAULT FALSE,
    FrcA_CreatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    FrcA_UpdatedAt       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX idx_frca_frcode  ON FireCodeArticle (Frcode_ID);
CREATE INDEX idx_frca_chapter ON FireCodeArticle (FrcA_Chapter);
CREATE INDEX idx_frca_pinned  ON FireCodeArticle (FrcA_IsPinned) WHERE FrcA_IsPinned = TRUE;


-- ============================================================================
-- 18. COMPLIANCE GUIDELINE — 5-stage checklist (global template)
-- ============================================================================
CREATE TABLE ComplianceGuideline (
    CmpG_ID              SERIAL PRIMARY KEY,
    CmpG_Stage           VARCHAR(100)  NOT NULL,
    CmpG_Description     TEXT,
    CmpG_Status          VARCHAR(20)   NOT NULL DEFAULT 'todo'
                            CHECK (CmpG_Status IN ('complete', 'progress', 'todo')),
    CmpG_Order           INT           NOT NULL DEFAULT 0
);

CREATE INDEX idx_cmpg_order ON ComplianceGuideline (CmpG_Order);


-- ============================================================================
-- 19. GUIDELINE ITEM — Nested checklist items under each guideline stage
-- ============================================================================
CREATE TABLE GuidelineItem (
    CmpI_ID              SERIAL PRIMARY KEY,
    CmpG_ID              INT           NOT NULL REFERENCES ComplianceGuideline (CmpG_ID) ON DELETE CASCADE,
    CmpI_Text            TEXT          NOT NULL,
    CmpI_Done            BOOLEAN       NOT NULL DEFAULT FALSE,
    CmpI_Order           INT           NOT NULL DEFAULT 0
);

CREATE INDEX idx_cmpi_guideline ON GuidelineItem (CmpG_ID);
CREATE INDEX idx_cmpi_order     ON GuidelineItem (CmpG_ID, CmpI_Order);


-- ============================================================================
-- 20. PROJECT VERSION — Frozen snapshots for project history
-- ============================================================================
CREATE TABLE ProjectVersion (
    ProjV_ID             SERIAL PRIMARY KEY,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    ProjV_Version        INT           NOT NULL,
    ProjV_LayoutAccuracy DECIMAL(5,2),
    ProjV_SafetyCompliance DECIMAL(5,2),
    ProjV_Optimization   DECIMAL(5,2),
    ProjV_Changes        TEXT,
    ProjV_Snapshot       JSONB,
    ProjV_CreatedAt      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (Proj_ID, ProjV_Version)
);

CREATE INDEX idx_projv_project ON ProjectVersion (Proj_ID);


-- ============================================================================
-- 21. USER PROJECT MUTE — Per-user notification muting for specific projects
-- ============================================================================
CREATE TABLE UserProjectMute (
    UsrPrjMute_ID        SERIAL PRIMARY KEY,
    User_ID              INT           NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    Proj_ID              INT           NOT NULL REFERENCES Project (Proj_ID) ON DELETE CASCADE,
    UsrPrjMute_CreatedAt TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (User_ID, Proj_ID)
);

CREATE INDEX idx_mute_user    ON UserProjectMute (User_ID);
CREATE INDEX idx_mute_project ON UserProjectMute (Proj_ID);


-- ============================================================================
-- VIEWS — Computed / derived fields (not stored)
-- ============================================================================

-- Project compliance score + stability (derived from violations)
CREATE OR REPLACE VIEW vw_project_scores AS
SELECT
    p.Proj_ID,
    p.Proj_Name,
    COALESCE(
        (COUNT(v.Vltn_ID) FILTER (WHERE v.Vltn_ResolvedFlag = TRUE) * 100.0)
        / NULLIF(COUNT(v.Vltn_ID), 0),
        100.0
    ) AS computed_compliance_score,
    CASE
        WHEN COUNT(v.Vltn_ID) FILTER (WHERE v.Vltn_ResolvedFlag = FALSE) = 0 THEN 'stable'
        WHEN COUNT(v.Vltn_ID) FILTER (WHERE v.Vltn_ResolvedFlag = FALSE) <= 3 THEN 'warning'
        ELSE 'critical'
    END AS computed_stability,
    COUNT(v.Vltn_ID) FILTER (WHERE v.Vltn_ResolvedFlag = FALSE) AS open_violations
FROM Project p
LEFT JOIN ComplianceViolation v ON p.Proj_ID = v.Proj_ID
GROUP BY p.Proj_ID;

-- VenueType area (derived from dimensions JSON)
CREATE OR REPLACE VIEW vw_venuetype_area AS
SELECT
    Vntyp_ID,
    Vntyp_Name,
    (Vntyp_Dimensions->>'width')::numeric * (Vntyp_Dimensions->>'height')::numeric AS computed_area
FROM VenueType;

-- Asset usage count across projects (derived from placements)
CREATE OR REPLACE VIEW vw_asset_venue_count AS
SELECT
    a.Asset_ID,
    a.Asset_Name,
    COUNT(DISTINCT ap.Proj_ID) AS venue_count
FROM Asset a
LEFT JOIN AssetPlacement ap ON a.Asset_ID = ap.Asset_ID
GROUP BY a.Asset_ID;

-- VenueType asset count (derived from placements)
CREATE OR REPLACE VIEW vw_venuetype_asset_count AS
SELECT
    vt.Vntyp_ID,
    vt.Vntyp_Name,
    COUNT(ap.AsstP_ID) AS computed_asset_count
FROM VenueType vt
LEFT JOIN Project p ON vt.Vntyp_ID = p.Vntyp_ID
LEFT JOIN AssetPlacement ap ON p.Proj_ID = ap.Proj_ID
GROUP BY vt.Vntyp_ID;
