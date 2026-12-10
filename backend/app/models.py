"""
SQLAlchemy ORM models — maps all 21 tables from 001_initial_schema.sql.

Naming: model attributes match DB column names exactly (User_FirstName, Proj_Name, etc.)
so response shapes match what the frontend Redux slices expect from mockData.js.
"""

from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, Date, Text, DateTime,
    ForeignKey, CheckConstraint, UniqueConstraint, Index
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from geoalchemy2 import Geometry
from sqlalchemy.dialects.postgresql import JSONB
from database import Base


# ============================================================================
# 1. USER
# ============================================================================
class User(Base):
    __tablename__ = "User"

    User_ID             = Column("User_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_FirebaseUID    = Column("User_FirebaseUID", String(128), unique=True, nullable=False, quote=False)
    User_FirstName      = Column("User_FirstName", String(100), nullable=False, quote=False)
    User_LastName       = Column("User_LastName", String(100), nullable=False, quote=False)
    User_Email          = Column("User_Email", String(150), unique=True, nullable=False, quote=False)
    User_Type           = Column("User_Type", String(20), nullable=False, default="planner", quote=False)
    User_Tier           = Column("User_Tier", String(20), nullable=False, default="free", quote=False)
    User_Company        = Column("User_Company", String(150), nullable=True, quote=False)
    User_Status         = Column("User_Status", String(20), nullable=False, default="active", quote=False)
    User_BlockReason    = Column("User_BlockReason", Text, nullable=True, quote=False)
    User_BlockNotes     = Column("User_BlockNotes", Text, nullable=True, quote=False)
    User_BlockedAt      = Column("User_BlockedAt", DateTime(timezone=True), nullable=True, quote=False)
    User_BlockedUntil   = Column("User_BlockedUntil", DateTime(timezone=True), nullable=True, quote=False)
    User_BlockedBy      = Column("User_BlockedBy", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)
    User_TermsVersion   = Column("User_TermsVersion", String(32), nullable=True, quote=False)
    User_TermsAcceptedAt = Column("User_TermsAcceptedAt", DateTime(timezone=True), nullable=True, quote=False)
    User_2FAEnabled     = Column("User_2FAEnabled", Boolean, nullable=False, default=False, quote=False)
    User_Avatar         = Column("User_Avatar", Text, nullable=True, quote=False)
    User_CreatedAt      = Column("User_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    User_LastLogin      = Column("User_LastLogin", DateTime(timezone=True), nullable=True, quote=False)
    User_Preferences    = Column("User_Preferences", JSONB, nullable=False, default=dict, quote=False)    # JSONB via Text

    # Relationships
    projects        = relationship("Project", back_populates="owner", foreign_keys="Project.Owner_ID")
    assets          = relationship("Asset", back_populates="creator", foreign_keys="Asset.Asset_CreatedBy")
    venue_types     = relationship("VenueType", back_populates="creator", foreign_keys="VenueType.Vntyp_CreatedBy")
    firecode_rules  = relationship("FireCodeRule", back_populates="updated_by_user", foreign_keys="FireCodeRule.Frcode_UpdatedBy")
    notifications   = relationship("Notification", back_populates="user")
    system_logs     = relationship("SystemLog", back_populates="source_user", foreign_keys="SystemLog.SysLog_Source")
    muted_projects  = relationship("UserProjectMute", back_populates="user")


# ============================================================================
# 2. VENUE TYPE
# ============================================================================
class VenueType(Base):
    __tablename__ = "venuetype"

    Vntyp_ID            = Column("Vntyp_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Vntyp_Name          = Column("Vntyp_Name", String(150), nullable=False, quote=False)
    Vntyp_Dimensions    = Column("Vntyp_Dimensions", JSONB, nullable=False, default=dict, quote=False)
    # Reusable structural template: boundary, doors, windows and columns, in
    # metres (KB Table 12). Empty for the original seeded templates, whose
    # dimensions alone still resolve.
    Vntyp_StructuralData = Column("Vntyp_StructuralData", JSONB, nullable=False, default=dict, quote=False)
    Vntyp_Shape         = Column("Vntyp_Shape", String(50), nullable=True, quote=False)
    Vntyp_MaxCapacity   = Column("Vntyp_MaxCapacity", Integer, nullable=True, quote=False)
    Vntyp_CreatedBy     = Column("Vntyp_CreatedBy", Integer, ForeignKey('User.User_ID'), nullable=False, quote=False)
    Vntyp_LastModified  = Column("Vntyp_LastModified", DateTime(timezone=True), server_default=func.now(), quote=False)
    Vntyp_Boundary      = Column("Vntyp_Boundary", Geometry("POLYGON", 4326), nullable=True, quote=False)

    creator = relationship("User", back_populates="venue_types", foreign_keys=[Vntyp_CreatedBy])
    projects = relationship("Project", back_populates="venue_type")


# ============================================================================
# 3. PROJECT
# ============================================================================
class Project(Base):
    __tablename__ = "project"

    Proj_ID             = Column("Proj_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Owner_ID            = Column("Owner_ID", Integer, ForeignKey('User.User_ID'), nullable=False, quote=False)
    Vntyp_ID            = Column("Vntyp_ID", Integer, ForeignKey('venuetype.Vntyp_ID', ondelete="SET NULL"), nullable=True, quote=False)
    Proj_Name           = Column("Proj_Name", String(150), nullable=False, quote=False)
    Proj_VenueName      = Column("Proj_VenueName", String(200), nullable=True, quote=False)
    Proj_EventDate      = Column("Proj_EventDate", Date, nullable=True, quote=False)
    Proj_Status         = Column("Proj_Status", String(50), nullable=False, default="active", quote=False)
    Proj_Occupancy      = Column("Proj_Occupancy", Integer, nullable=True, quote=False)
    # Which RA 9514 occupancy classification the layout is checked against.
    # Selects the Occupant_Load_Factor rule — concentrated (0.65 sqm/person)
    # vs less concentrated (1.40 sqm/person). NULL indicates unassessed draft.
    Proj_OccupancyClass          = Column("Proj_OccupancyClass", String(50), nullable=True, default=None, quote=False)
    Proj_OccupancyClassConfirmed = Column("Proj_OccupancyClassConfirmed", Boolean, nullable=False, default=False, quote=False)
    Proj_Version        = Column("Proj_Version", Integer, nullable=False, default=1, quote=False)
    Proj_Thumbnail      = Column("Proj_Thumbnail", Text, nullable=True, quote=False)
    Proj_CreatedAt      = Column("Proj_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Proj_UpdatedAt      = Column("Proj_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)
    Proj_DeletedAt      = Column("Proj_DeletedAt", DateTime(timezone=True), nullable=True, quote=False)
    Proj_Boundary       = Column("Proj_Boundary", Geometry("POLYGON", 4326), nullable=True, quote=False)
    Proj_CustomDimensions = Column("Proj_CustomDimensions", JSONB, nullable=True, quote=False)
    # Scores per the KB data dictionary. NULL means "never checked" — do not
    # coerce to 0, which reads as a failing project.
    Proj_SafetyScore       = Column("Proj_SafetyScore", Float, nullable=True, quote=False)
    Proj_OptimizationScore = Column("Proj_OptimizationScore", Float, nullable=True, quote=False)
    Proj_LastCheckedAt     = Column("Proj_LastCheckedAt", DateTime(timezone=True), nullable=True, quote=False)
    Proj_AcknowledgedWarnings = Column("Proj_AcknowledgedWarnings", JSONB, nullable=False, default=list, server_default="[]", quote=False)

    # Relationships
    owner           = relationship("User", back_populates="projects", foreign_keys=[Owner_ID])
    venue_type      = relationship("VenueType", back_populates="projects")
    placements      = relationship("AssetPlacement", back_populates="project", cascade="all, delete-orphan")
    violations      = relationship("ComplianceViolation", back_populates="project", cascade="all, delete-orphan")
    simulations     = relationship("SimulationRun", back_populates="project", cascade="all, delete-orphan")
    shared_links    = relationship("SharedLink", back_populates="project", cascade="all, delete-orphan")
    reports         = relationship("Report", back_populates="project", cascade="all, delete-orphan")
    venue_captures  = relationship("VenueCapture", back_populates="project", cascade="all, delete-orphan")
    versions        = relationship("ProjectVersion", back_populates="project", cascade="all, delete-orphan")
    muted_by_users  = relationship("UserProjectMute", back_populates="project")


# ============================================================================
# 4. ASSET
# ============================================================================
class Asset(Base):
    __tablename__ = "asset"

    Asset_ID            = Column("Asset_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Asset_Name          = Column("Asset_Name", String(150), nullable=False, quote=False)
    Asset_Category      = Column("Asset_Category", String(100), nullable=False, quote=False)
    Asset_Width         = Column("Asset_Width", Float, nullable=False, quote=False)
    Asset_Length        = Column("Asset_Length", Float, nullable=False, quote=False)
    Asset_Color         = Column("Asset_Color", String(7), nullable=True, quote=False)
    Asset_ArtworkKey    = Column("Asset_ArtworkKey", String(60), nullable=True, quote=False)
    Asset_ArtworkImage  = Column("Asset_ArtworkImage", Text, nullable=True, quote=False)
    Asset_IsPro         = Column("Asset_IsPro", Boolean, nullable=False, default=False, quote=False)
    Asset_BehaviorRules = Column("Asset_BehaviorRules", Text, nullable=True, quote=False)
    Asset_Constraints   = Column("Asset_Constraints", Text, nullable=True, quote=False)
    Asset_CreatedBy     = Column("Asset_CreatedBy", Integer, ForeignKey('User.User_ID'), nullable=False, quote=False)
    Asset_CreatedAt     = Column("Asset_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Asset_UpdatedAt     = Column("Asset_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    creator     = relationship("User", back_populates="assets", foreign_keys=[Asset_CreatedBy])
    placements  = relationship("AssetPlacement", back_populates="asset")


# ============================================================================
# 5. ASSET PLACEMENT
# ============================================================================
class AssetPlacement(Base):
    __tablename__ = "assetplacement"

    AsstP_ID            = Column("AsstP_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID             = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Asset_ID            = Column("Asset_ID", Integer, ForeignKey('asset.Asset_ID', ondelete="RESTRICT"), nullable=False, quote=False)
    AsstP_X             = Column("AsstP_X", Float, nullable=False, quote=False)
    AsstP_Y             = Column("AsstP_Y", Float, nullable=False, quote=False)
    AsstP_Rotation      = Column("AsstP_Rotation", Integer, default=0, quote=False)
    AsstP_Width         = Column("AsstP_Width", Float, nullable=True, quote=False)
    AsstP_Height        = Column("AsstP_Height", Float, nullable=True, quote=False)
    AsstP_Label         = Column("AsstP_Label", String(150), nullable=True, quote=False)
    AsstP_Config        = Column("AsstP_Config", JSONB, nullable=True, quote=False)
    AsstP_UpdatedAt     = Column("AsstP_UpdatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    AsstP_Geometry      = Column("AsstP_Geometry", Geometry("POINT", 4326), nullable=True, quote=False)

    project = relationship("Project", back_populates="placements")
    asset   = relationship("Asset", back_populates="placements")


# ============================================================================
# 6. VENUE CAPTURE
# ============================================================================
class VenueCapture(Base):
    __tablename__ = "venuecapture"

    Capture_ID                  = Column("Capture_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID                     = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Capture_Method              = Column("Capture_Method", String(20), nullable=False, quote=False)
    Capture_DefaultHeightUsed   = Column("Capture_DefaultHeightUsed", Float, nullable=True, quote=False)
    Capture_GeneratedPolygon    = Column("Capture_GeneratedPolygon", Text, nullable=True, quote=False)
    Capture_OverallConfidence   = Column("Capture_OverallConfidence", String(20), nullable=True, quote=False)
    Capture_Status              = Column("Capture_Status", String(30), nullable=False, default="Pending Review", quote=False)
    Capture_CreatedAt           = Column("Capture_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    # Calibration (migration 009). Photographs give shape but not size, so the
    # reference length AND the pixel span it was measured across are both
    # stored — that pair is what makes a derived dimension auditable.
    Capture_RefLengthM          = Column("Capture_RefLengthM", Float, nullable=True, quote=False)
    Capture_RefPixels           = Column("Capture_RefPixels", Float, nullable=True, quote=False)
    Capture_RefImageWidth       = Column("Capture_RefImageWidth", Integer, nullable=True, quote=False)
    # TRUE when the reference length was the model's estimate rather than a
    # confirmed standard (migration 013). Caps the derived confidence.
    Capture_RefEstimated        = Column("Capture_RefEstimated", Boolean, nullable=False, default=False, server_default="false", quote=False)
    Capture_RefLabel            = Column("Capture_RefLabel", String(100), nullable=True, quote=False)
    # Which photo the pixel span was measured on (migration 024). Retaking that
    # corner clears the calibration; see app/capture/session_state.py.
    Capture_RefCorner          = Column("Capture_RefCorner", String(20), nullable=True, quote=False)
    Capture_DerivedWidth        = Column("Capture_DerivedWidth", Float, nullable=True, quote=False)
    Capture_DerivedHeight       = Column("Capture_DerivedHeight", Float, nullable=True, quote=False)
    Capture_Diagnostics         = Column("Capture_Diagnostics", JSONB, nullable=True, quote=False)
    # Wall outlines traced by the planner when the segmentation model is
    # unreachable (migration 012). Same polygons, same measurement path.
    Capture_ManualWalls         = Column("Capture_ManualWalls", JSONB, nullable=True, quote=False)
    Capture_InputKind           = Column("Capture_InputKind", String(20), nullable=False, default="photos", server_default="photos", quote=False)
    Capture_BlueprintDraft      = Column("Capture_BlueprintDraft", JSONB, nullable=True, quote=False)

    project = relationship("Project", back_populates="venue_captures")
    photos  = relationship("CapturedPhoto", back_populates="capture", cascade="all, delete-orphan")


# ============================================================================
# 7. CAPTURED PHOTO
# ============================================================================
class CapturedPhoto(Base):
    __tablename__ = "capturedphoto"

    Photo_ID                = Column("Photo_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Capture_ID              = Column("Capture_ID", Integer, ForeignKey('venuecapture.Capture_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Photo_CornerLabel       = Column("Photo_CornerLabel", String(20), nullable=False, quote=False)
    Photo_URL               = Column("Photo_URL", Text, nullable=False, quote=False)
    Photo_ConfidenceScore   = Column("Photo_ConfidenceScore", Float, nullable=True, quote=False)
    Photo_ReferenceUsed     = Column("Photo_ReferenceUsed", String(100), nullable=True, quote=False)
    Photo_UploadedAt        = Column("Photo_UploadedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    # Vision quality report (migration 009) — blur, exposure, resolution and
    # the warnings shown to the planner, so a bad corner can be named.
    Photo_Quality           = Column("Photo_Quality", JSONB, nullable=True, quote=False)
    Photo_Width             = Column("Photo_Width", Integer, nullable=True, quote=False)
    Photo_Height            = Column("Photo_Height", Integer, nullable=True, quote=False)

    capture = relationship("VenueCapture", back_populates="photos")


# ============================================================================
# 8. FIRE CODE RULE
# ============================================================================
class FireCodeRule(Base):
    __tablename__ = "firecoderule"

    Frcode_ID               = Column("Frcode_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Frcode_Category         = Column("Frcode_Category", String(100), nullable=True, quote=False)
    Frcode_Section          = Column("Frcode_Section", String(100), nullable=True, quote=False)
    Frcode_Title            = Column("Frcode_Title", String(200), nullable=False, quote=False)
    Frcode_Metric           = Column("Frcode_Metric", String(100), nullable=False, quote=False)
    Frcode_Value            = Column("Frcode_Value", Float, nullable=False, quote=False)
    Frcode_Unit             = Column("Frcode_Unit", String(50), nullable=True, quote=False)
    Frcode_Operator         = Column("Frcode_Operator", String(10), nullable=True, quote=False)
    Frcode_Description      = Column("Frcode_Description", Text, nullable=True, quote=False)
    Frcode_ComplianceLevel  = Column("Frcode_ComplianceLevel", String(20), nullable=False, default="mandatory", quote=False)
    Frcode_Version          = Column("Frcode_Version", Integer, nullable=False, default=1, quote=False)
    Frcode_UpdatedBy        = Column("Frcode_UpdatedBy", Integer, ForeignKey('User.User_ID'), nullable=False, quote=False)
    Frcode_UpdatedAt        = Column("Frcode_UpdatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Frcode_IsActive         = Column("Frcode_IsActive", Boolean, nullable=False, default=True, quote=False)
    # Occupancy classification this rule is scoped to. NULL = applies to every
    # classification (the case for every rule except the occupant load factor).
    Frcode_OccupancyClass   = Column("Frcode_OccupancyClass", String(50), nullable=True, quote=False)

    updated_by_user = relationship("User", back_populates="firecode_rules", foreign_keys=[Frcode_UpdatedBy])
    violations      = relationship("ComplianceViolation", back_populates="rule")
    versions        = relationship("FireCodeRuleVersion", back_populates="rule", cascade="all, delete-orphan")
    articles        = relationship("FireCodeArticle", back_populates="rule")


# ============================================================================
# 9. FIRE CODE RULE VERSION
# ============================================================================
class FireCodeRuleVersion(Base):
    __tablename__ = "firecoderuleversion"

    FrcV_ID         = Column("FrcV_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Frcode_ID       = Column("Frcode_ID", Integer, ForeignKey('firecoderule.Frcode_ID', ondelete="CASCADE"), nullable=False, quote=False)
    FrcV_Version    = Column("FrcV_Version", Integer, nullable=False, quote=False)
    FrcV_Value      = Column("FrcV_Value", Float, nullable=False, quote=False)
    FrcV_UpdatedBy  = Column("FrcV_UpdatedBy", Integer, ForeignKey('User.User_ID'), nullable=False, quote=False)
    FrcV_UpdatedAt  = Column("FrcV_UpdatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    rule = relationship("FireCodeRule", back_populates="versions")

    __table_args__ = (UniqueConstraint("Frcode_ID", "FrcV_Version"),)


class FireCodeSourceVerification(Base):
    __tablename__ = "firecodesourceverification"

    FrcSrc_ID                 = Column("FrcSrc_ID", Integer, primary_key=True, quote=False)
    FrcSrc_Edition            = Column("FrcSrc_Edition", String(120), nullable=False, default="RA 9514 — 2019 RIRR", quote=False)
    FrcSrc_Url                = Column("FrcSrc_Url", String(500), nullable=False, default="https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/", quote=False)
    FrcSrc_LastVerifiedAt     = Column("FrcSrc_LastVerifiedAt", DateTime(timezone=True), server_default=func.now(), nullable=False, quote=False)
    FrcSrc_VerifiedBy         = Column("FrcSrc_VerifiedBy", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)
    FrcSrc_ReviewIntervalDays = Column("FrcSrc_ReviewIntervalDays", Integer, nullable=False, default=90, quote=False)
    FrcSrc_Status             = Column("FrcSrc_Status", String(20), nullable=False, default="verified", quote=False)
    FrcSrc_Note               = Column("FrcSrc_Note", Text, nullable=True, quote=False)


# ============================================================================
# 10. COMPLIANCE VIOLATION
# ============================================================================
class ComplianceViolation(Base):
    __tablename__ = "complianceviolation"

    Vltn_ID             = Column("Vltn_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID             = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Frcode_ID           = Column("Frcode_ID", Integer, ForeignKey('firecoderule.Frcode_ID', ondelete="SET NULL"), nullable=True, quote=False)
    Vltn_X              = Column("Vltn_X", Float, nullable=True, quote=False)
    Vltn_Y              = Column("Vltn_Y", Float, nullable=True, quote=False)
    Vltn_Severity       = Column("Vltn_Severity", String(20), nullable=False, default="warning", quote=False)
    Vltn_Description    = Column("Vltn_Description", Text, nullable=False, quote=False)
    Vltn_ResolvedFlag   = Column("Vltn_ResolvedFlag", Boolean, nullable=False, default=False, quote=False)
    Vltn_Fingerprint    = Column("Vltn_Fingerprint", String(160), nullable=True, quote=False)
    Vltn_AcknowledgedFlag = Column("Vltn_AcknowledgedFlag", Boolean, nullable=False, default=False, server_default="false", quote=False)
    Vltn_DetectedAt     = Column("Vltn_DetectedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Vltn_Geometry       = Column("Vltn_Geometry", Geometry("POINT", 4326), nullable=True, quote=False)

    project = relationship("Project", back_populates="violations")
    rule    = relationship("FireCodeRule", back_populates="violations")


# ============================================================================
# 11. SIMULATION RUN
# ============================================================================
class SimulationRun(Base):
    __tablename__ = "simulationrun"

    Sim_ID                  = Column("Sim_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID                 = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Sim_EventPhase          = Column("Sim_EventPhase", String(100), nullable=False, quote=False)
    Sim_ZoneDistribution    = Column("Sim_ZoneDistribution", JSONB, nullable=False, default=dict, quote=False)
    Sim_SpeedMultiplier     = Column("Sim_SpeedMultiplier", Float, nullable=False, default=1.0, quote=False)
    Sim_SpawnPoints         = Column("Sim_SpawnPoints", JSONB, nullable=False, default=list, quote=False)
    # Sim_Hazard (migration 014) is retained in the database but no longer
    # mapped: hazard scenarios were a hackathon addition and are not part of
    # the KB's simulation. The column stays nullable and unwritten rather than
    # being dropped, so databases that already applied 014 stay consistent with
    # the migration chain.
    Sim_RunAt               = Column("Sim_RunAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    project             = relationship("Project", back_populates="simulations")
    flow_analytics      = relationship("FlowAnalyticsReport", back_populates="simulation", cascade="all, delete-orphan")


# ============================================================================
# 12. FLOW ANALYTICS REPORT
# ============================================================================
class FlowAnalyticsReport(Base):
    __tablename__ = "flowanalyticsreport"

    Far_ID                  = Column("Far_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Sim_ID                  = Column("Sim_ID", Integer, ForeignKey('simulationrun.Sim_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Far_HeatmapURL          = Column("Far_HeatmapURL", Text, nullable=False, quote=False)
    Far_AvgTimeToZone       = Column("Far_AvgTimeToZone", Float, nullable=True, quote=False)
    Far_MaxCrowdCount       = Column("Far_MaxCrowdCount", Integer, nullable=True, quote=False)
    Far_NearestExitDist     = Column("Far_NearestExitDist", Float, nullable=True, quote=False)
    Far_GeneratedAt         = Column("Far_GeneratedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Far_Rset                = Column("Far_Rset", Float, nullable=True, quote=False)
    Far_Aset                = Column("Far_Aset", Float, nullable=True, quote=False)
    Far_CrowdReachPercent   = Column("Far_CrowdReachPercent", Float, nullable=True, quote=False)
    Far_Bottleneck          = Column("Far_Bottleneck", JSONB, nullable=True, quote=False)
    Far_Payload             = Column("Far_Payload", JSONB, nullable=True, quote=False)

    simulation  = relationship("SimulationRun", back_populates="flow_analytics")
    shared_links = relationship("SharedLink", back_populates="flow_report")


# ============================================================================
# 13. SHARED LINK
# ============================================================================
class SharedLink(Base):
    __tablename__ = "sharedlink"

    Shrlk_ID            = Column("Shrlk_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID             = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Far_ID              = Column("Far_ID", Integer, ForeignKey('flowanalyticsreport.Far_ID', ondelete="SET NULL"), nullable=True, quote=False)
    Shrlk_Token         = Column("Shrlk_Token", String(64), unique=True, nullable=False, quote=False)
    Shrlk_PasscodeHash  = Column("Shrlk_PasscodeHash", String(255), nullable=True, quote=False)
    Shrlk_IsActive      = Column("Shrlk_IsActive", Boolean, nullable=False, default=True, quote=False)
    Shrlk_CreatedAt     = Column("Shrlk_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    project     = relationship("Project", back_populates="shared_links")
    flow_report = relationship("FlowAnalyticsReport", back_populates="shared_links")


# ============================================================================
# 14. NOTIFICATION
# ============================================================================
class Notification(Base):
    __tablename__ = "notification"

    Notif_ID            = Column("Notif_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID             = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Notif_Title         = Column("Notif_Title", String(200), nullable=True, quote=False)
    Notif_Type          = Column("Notif_Type", String(150), nullable=False, quote=False)
    Notif_Severity      = Column("Notif_Severity", String(20), nullable=False, default="info", quote=False)
    Notif_Message       = Column("Notif_Message", Text, nullable=False, quote=False)
    Notif_Action        = Column("Notif_Action", String(100), nullable=True, quote=False)
    Notif_ActionLink    = Column("Notif_ActionLink", String(500), nullable=True, quote=False)
    Notif_ReadFlag      = Column("Notif_ReadFlag", Boolean, nullable=False, default=False, quote=False)
    Notif_CreatedAt     = Column("Notif_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    # Structured detail behind the message: the finding list for a critical
    # layout alert, the run id and metrics for a finished simulation. Kept out
    # of Notif_Message so the copy stays readable and the data stays queryable.
    Notif_Meta          = Column("Notif_Meta", JSONB, nullable=True, quote=False)

    user = relationship("User", back_populates="notifications")


# ============================================================================
# 15. SYSTEM LOG
# ============================================================================
class SystemLog(Base):
    __tablename__ = "systemlog"

    SysLog_ID           = Column("SysLog_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    SysLog_Severity     = Column("SysLog_Severity", String(20), nullable=False, quote=False)
    SysLog_Module       = Column("SysLog_Module", String(100), nullable=False, quote=False)
    SysLog_Event        = Column("SysLog_Event", String(200), nullable=False, quote=False)
    SysLog_Detail       = Column("SysLog_Detail", Text, nullable=True, quote=False)
    SysLog_Source       = Column("SysLog_Source", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)
    # The account a log entry concerns, when that differs from who acted:
    # an administrator blocking a planner writes Source=admin, Subject=planner,
    # so the planner's audit trail still carries the event.
    SysLog_Subject      = Column("SysLog_Subject", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)
    SysLog_IPAddress    = Column("SysLog_IPAddress", String(45), nullable=True, quote=False)
    SysLog_Timestamp    = Column("SysLog_Timestamp", DateTime(timezone=True), server_default=func.now(), quote=False)

    source_user = relationship("User", back_populates="system_logs", foreign_keys=[SysLog_Source])


# ============================================================================
# 16. REPORT
# ============================================================================
class Report(Base):
    __tablename__ = "report"

    Rprt_ID             = Column("Rprt_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID             = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Rprt_Type           = Column("Rprt_Type", String(50), nullable=False, quote=False)
    Rprt_Format         = Column("Rprt_Format", String(10), nullable=False, quote=False)
    Rprt_FileURL        = Column("Rprt_FileURL", Text, nullable=False, quote=False)
    Rprt_GeneratedAt    = Column("Rprt_GeneratedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    # Traceability for frozen snapshots: the saved version or run they came
    # from, plus the measured values shown in the reports history.
    Rprt_SourceVersion  = Column("Rprt_SourceVersion", Integer, nullable=True, quote=False)
    Rprt_SourceRun      = Column("Rprt_SourceRun", Integer, ForeignKey('simulationrun.Sim_ID', ondelete="SET NULL"), nullable=True, quote=False)
    Rprt_Meta           = Column("Rprt_Meta", JSONB, nullable=True, quote=False)

    project = relationship("Project", back_populates="reports")


# ============================================================================
# 17. FIRE CODE ARTICLE
# ============================================================================
class FireCodeArticle(Base):
    __tablename__ = "firecodearticle"

    FrcA_ID             = Column("FrcA_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Frcode_ID           = Column("Frcode_ID", Integer, ForeignKey('firecoderule.Frcode_ID', ondelete="SET NULL"), nullable=True, quote=False)
    FrcA_Chapter        = Column("FrcA_Chapter", String(100), nullable=False, quote=False)
    FrcA_Section        = Column("FrcA_Section", String(100), nullable=False, quote=False)
    FrcA_Title          = Column("FrcA_Title", String(200), nullable=False, quote=False)
    FrcA_PlainText      = Column("FrcA_PlainText", Text, nullable=False, quote=False)
    FrcA_Compliance     = Column("FrcA_Compliance", String(20), nullable=False, default="mandatory", quote=False)
    FrcA_RuleTag        = Column("FrcA_RuleTag", String(100), nullable=True, quote=False)
    FrcA_IsPinned       = Column("FrcA_IsPinned", Boolean, nullable=False, default=False, quote=False)
    # Engine metric this article governs, matching the `metric` field of a
    # compliance-check result. NULL means the article is narrative — the code
    # requires it but VenFlo does not evaluate it, which the UI has to say
    # plainly rather than leave a manual step looking covered.
    FrcA_Metric         = Column("FrcA_Metric", String(80), nullable=True, quote=False)
    FrcA_Why            = Column("FrcA_Why", Text, nullable=True, quote=False)
    FrcA_HowChecked     = Column("FrcA_HowChecked", Text, nullable=True, quote=False)
    # confirmed | partial | design-rule | unverified | reference — mirrors the
    # verification_status block of backend/reference/bfp_ra9514_rules.json so a
    # conservative in-house figure never reads as statute.
    FrcA_Verification   = Column("FrcA_Verification", String(20), nullable=False, default="reference", quote=False)
    FrcA_SourceUrl      = Column("FrcA_SourceUrl", Text, nullable=True, quote=False)
    FrcA_Order          = Column("FrcA_Order", Integer, nullable=False, default=100, quote=False)
    FrcA_CreatedAt      = Column("FrcA_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    FrcA_UpdatedAt      = Column("FrcA_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    rule = relationship("FireCodeRule", back_populates="articles")


# ============================================================================
# 18. COMPLIANCE GUIDELINE
# ============================================================================
class ComplianceGuideline(Base):
    __tablename__ = "complianceguideline"

    CmpG_ID             = Column("CmpG_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    CmpG_Stage          = Column("CmpG_Stage", String(100), nullable=False, quote=False)
    CmpG_Description    = Column("CmpG_Description", Text, nullable=True, quote=False)
    CmpG_Status         = Column("CmpG_Status", String(20), nullable=False, default="todo", quote=False)
    CmpG_Order          = Column("CmpG_Order", Integer, nullable=False, default=0, quote=False)

    items = relationship("GuidelineItem", back_populates="guideline", cascade="all, delete-orphan")


# ============================================================================
# 19. GUIDELINE ITEM
# ============================================================================
class GuidelineItem(Base):
    __tablename__ = "guidelineitem"

    CmpI_ID             = Column("CmpI_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    CmpG_ID             = Column("CmpG_ID", Integer, ForeignKey('complianceguideline.CmpG_ID', ondelete="CASCADE"), nullable=False, quote=False)
    CmpI_Text           = Column("CmpI_Text", Text, nullable=False, quote=False)
    CmpI_Done           = Column("CmpI_Done", Boolean, nullable=False, default=False, quote=False)
    CmpI_Order          = Column("CmpI_Order", Integer, nullable=False, default=0, quote=False)
    CmpI_Detail         = Column("CmpI_Detail", Text, nullable=True, quote=False)
    # Planner | Venue engineer | BFP — half a filing checklist is not the
    # planner's own work, and a step with no owner does not get done.
    CmpI_Owner          = Column("CmpI_Owner", String(60), nullable=True, quote=False)
    FrcA_ID             = Column("FrcA_ID", Integer, ForeignKey('firecodearticle.FrcA_ID', ondelete="SET NULL"), nullable=True, quote=False)

    guideline = relationship("ComplianceGuideline", back_populates="items")
    article   = relationship("FireCodeArticle")


# ============================================================================
# 20. PROJECT VERSION
# ============================================================================
class ProjectVersion(Base):
    __tablename__ = "projectversion"

    ProjV_ID                = Column("ProjV_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID                 = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    ProjV_Version           = Column("ProjV_Version", Integer, nullable=False, quote=False)
    ProjV_LayoutAccuracy    = Column("ProjV_LayoutAccuracy", Float, nullable=True, quote=False)
    ProjV_SafetyCompliance  = Column("ProjV_SafetyCompliance", Float, nullable=True, quote=False)
    ProjV_Optimization      = Column("ProjV_Optimization", Float, nullable=True, quote=False)
    ProjV_Changes           = Column("ProjV_Changes", Text, nullable=True, quote=False)
    ProjV_Snapshot          = Column("ProjV_Snapshot", JSONB, nullable=True, quote=False)   # JSONB
    ProjV_CreatedAt         = Column("ProjV_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    project = relationship("Project", back_populates="versions")

    __table_args__ = (UniqueConstraint("Proj_ID", "ProjV_Version"),)


# ============================================================================
# 21. USER PROJECT MUTE
# ============================================================================
class UserProjectMute(Base):
    __tablename__ = "userprojectmute"

    UsrPrjMute_ID       = Column("UsrPrjMute_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID             = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Proj_ID             = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    UsrPrjMute_CreatedAt = Column("UsrPrjMute_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    user    = relationship("User", back_populates="muted_projects")
    project = relationship("Project", back_populates="muted_by_users")

    __table_args__ = (UniqueConstraint("User_ID", "Proj_ID"),)


# ============================================================================
# 22. ASSISTANT PLANNING SESSION
# ============================================================================
class AssistantPlanningSession(Base):
    __tablename__ = "assistantplanningsession"

    AsstS_ID                = Column("AsstS_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID                 = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, unique=True, quote=False)
    AsstS_EventType         = Column("AsstS_EventType", String(100), nullable=True, quote=False)
    AsstS_AttendeeCount     = Column("AsstS_AttendeeCount", Integer, nullable=True, quote=False)
    AsstS_SeatingPreference = Column("AsstS_SeatingPreference", String(100), nullable=True, quote=False)
    AsstS_AwaitingQuestion  = Column("AsstS_AwaitingQuestion", String(80), nullable=True, quote=False)
    AsstS_Preferences       = Column("AsstS_Preferences", JSONB, nullable=False, default=dict, quote=False)
    AsstS_PendingProposal   = Column("AsstS_PendingProposal", JSONB, nullable=True, quote=False)
    AsstS_Messages          = Column("AsstS_Messages", JSONB, nullable=False, default=list, quote=False)
    AsstS_CreatedAt         = Column("AsstS_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    AsstS_UpdatedAt         = Column("AsstS_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    project = relationship("Project")


# ============================================================================
# 23. SUBSCRIPTION
# ============================================================================
class Subscription(Base):
    __tablename__ = "subscription"

    Sub_ID                 = Column("Sub_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID                = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Sub_Plan               = Column("Sub_Plan", String(30), nullable=False, quote=False)
    Sub_Status             = Column("Sub_Status", String(30), nullable=False, default="active", quote=False)
    Sub_Provider           = Column("Sub_Provider", String(30), nullable=False, default="mock", quote=False)
    Sub_ProviderRef        = Column("Sub_ProviderRef", String(150), nullable=True, quote=False)
    Sub_AmountCentavos     = Column("Sub_AmountCentavos", Integer, nullable=False, default=0, quote=False)
    Sub_Currency           = Column("Sub_Currency", String(10), nullable=False, default="PHP", quote=False)
    Sub_CurrentPeriodStart = Column("Sub_CurrentPeriodStart", DateTime(timezone=True), nullable=True, quote=False)
    Sub_CurrentPeriodEnd   = Column("Sub_CurrentPeriodEnd", DateTime(timezone=True), nullable=True, quote=False)
    Sub_CancelAtPeriodEnd  = Column("Sub_CancelAtPeriodEnd", Boolean, nullable=False, default=False, quote=False)
    Sub_CreatedAt          = Column("Sub_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Sub_UpdatedAt          = Column("Sub_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    user         = relationship("User")
    transactions = relationship("PaymentTransaction", back_populates="subscription")


# ============================================================================
# 24. PAYMENT TRANSACTION
# ============================================================================
class PaymentTransaction(Base):
    __tablename__ = "paymenttransaction"

    Pay_ID                = Column("Pay_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID               = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Sub_ID                = Column("Sub_ID", Integer, ForeignKey('subscription.Sub_ID', ondelete="SET NULL"), nullable=True, quote=False)
    Pay_Reference         = Column("Pay_Reference", String(64), unique=True, nullable=False, quote=False)
    Pay_Plan              = Column("Pay_Plan", String(30), nullable=False, quote=False)
    Pay_Method            = Column("Pay_Method", String(30), nullable=False, quote=False)
    Pay_Provider          = Column("Pay_Provider", String(30), nullable=False, default="mock", quote=False)
    Pay_ProviderSessionId = Column("Pay_ProviderSessionId", String(150), nullable=True, quote=False)
    Pay_AmountCentavos    = Column("Pay_AmountCentavos", Integer, nullable=False, quote=False)
    Pay_Currency          = Column("Pay_Currency", String(10), nullable=False, default="PHP", quote=False)
    Pay_Status            = Column("Pay_Status", String(30), nullable=False, default="pending", quote=False)
    Pay_Meta              = Column("Pay_Meta", JSONB, nullable=False, default=dict, quote=False)
    Pay_PaidAt            = Column("Pay_PaidAt", DateTime(timezone=True), nullable=True, quote=False)
    Pay_CreatedAt         = Column("Pay_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)

    user         = relationship("User")
    subscription = relationship("Subscription", back_populates="transactions")


# ============================================================================
# 25. PROJECT & USER GUIDELINE ITEM PROGRESS
# ============================================================================
class ProjectGuidelineItem(Base):
    __tablename__ = "projectguidelineitem"

    PrjGI_ID        = Column("PrjGI_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    Proj_ID         = Column("Proj_ID", Integer, ForeignKey('project.Proj_ID', ondelete="CASCADE"), nullable=False, quote=False)
    CmpI_ID         = Column("CmpI_ID", Integer, ForeignKey('guidelineitem.CmpI_ID', ondelete="CASCADE"), nullable=False, quote=False)
    PrjGI_Done      = Column("PrjGI_Done", Boolean, nullable=False, default=False, quote=False)
    PrjGI_UpdatedAt = Column("PrjGI_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    project = relationship("Project")
    item    = relationship("GuidelineItem")

    __table_args__ = (UniqueConstraint("Proj_ID", "CmpI_ID"),)


class UserGuidelineItem(Base):
    __tablename__ = "userguidelineitem"

    UsrGI_ID        = Column("UsrGI_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID         = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    CmpI_ID         = Column("CmpI_ID", Integer, ForeignKey('guidelineitem.CmpI_ID', ondelete="CASCADE"), nullable=False, quote=False)
    UsrGI_Done      = Column("UsrGI_Done", Boolean, nullable=False, default=False, quote=False)
    UsrGI_UpdatedAt = Column("UsrGI_UpdatedAt", DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), quote=False)

    user = relationship("User")
    item = relationship("GuidelineItem")

    __table_args__ = (UniqueConstraint("User_ID", "CmpI_ID"),)


# ============================================================================
# 26. GEMINI API USAGE LOG
# ============================================================================
class GeminiUsageLog(Base):
    __tablename__ = "geminiusagelog"

    GemU_ID               = Column("GemU_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID               = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)
    GemU_Model            = Column("GemU_Model", String(100), nullable=False, quote=False)
    GemU_Feature          = Column("GemU_Feature", String(50), nullable=False, quote=False)
    GemU_Operation        = Column("GemU_Operation", String(80), nullable=False, quote=False)
    GemU_Status           = Column("GemU_Status", String(30), nullable=False, default="success", quote=False)
    GemU_HttpStatus       = Column("GemU_HttpStatus", Integer, nullable=True, quote=False)
    GemU_PromptTokens     = Column("GemU_PromptTokens", Integer, nullable=False, default=0, quote=False)
    GemU_CandidatesTokens = Column("GemU_CandidatesTokens", Integer, nullable=False, default=0, quote=False)
    GemU_TotalTokens      = Column("GemU_TotalTokens", Integer, nullable=False, default=0, quote=False)
    GemU_DurationMs       = Column("GemU_DurationMs", Integer, nullable=False, default=0, quote=False)
    GemU_CreatedAt        = Column("GemU_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)


# ============================================================================
# 27. USER MODERATION STRIKES
# ============================================================================
class UserStrike(Base):
    __tablename__ = "userstrike"

    Strike_ID        = Column("Strike_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID          = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    Strike_Trigger   = Column("Strike_Trigger", String(64), nullable=False, quote=False)
    Strike_Reason    = Column("Strike_Reason", Text, nullable=False, quote=False)
    Strike_Action    = Column("Strike_Action", String(32), nullable=False, quote=False)
    Strike_Detail    = Column("Strike_Detail", Text, nullable=True, quote=False)
    Strike_CreatedAt = Column("Strike_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)
    Strike_ExpiresAt = Column("Strike_ExpiresAt", DateTime(timezone=True), nullable=False, quote=False)
    Strike_ClearedAt = Column("Strike_ClearedAt", DateTime(timezone=True), nullable=True, quote=False)
    Strike_ClearedBy = Column("Strike_ClearedBy", Integer, ForeignKey('User.User_ID', ondelete="SET NULL"), nullable=True, quote=False)


# ============================================================================
# 28. MONTHLY QUOTA USAGE EVENTS
# ============================================================================
class UserQuotaEvent(Base):
    __tablename__ = "userquotaevent"

    QuotaEv_ID        = Column("QuotaEv_ID", Integer, primary_key=True, autoincrement=True, quote=False)
    User_ID           = Column("User_ID", Integer, ForeignKey('User.User_ID', ondelete="CASCADE"), nullable=False, quote=False)
    QuotaEv_Key       = Column("QuotaEv_Key", String(48), nullable=False, quote=False)
    QuotaEv_Amount    = Column("QuotaEv_Amount", Integer, nullable=False, default=1, quote=False)
    QuotaEv_CreatedAt = Column("QuotaEv_CreatedAt", DateTime(timezone=True), server_default=func.now(), quote=False)




