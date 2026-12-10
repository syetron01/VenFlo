"""
Pydantic request/response schemas.

Response shapes match mockData.js field names so the frontend can swap
from mock data to real API without changing Redux slices or components.
"""

from datetime import date, datetime
from typing import Optional, Any, Literal
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


# ============================================================================
# USER
# ============================================================================
class UserPreferences(BaseModel):
    language: str = "en"
    timezone: str = "Asia/Manila"
    dateFormat: str = "MM/DD/YYYY"
    units: str = "metric"
    realTimeAuditor: bool = True
    notifications: dict = {"push": True, "sms": False}
    theme: str = "navy"


class UserOut(BaseModel):
    User_ID: int
    User_FirebaseUID: str
    User_FirstName: str
    User_LastName: str
    User_Email: str
    User_Type: str        # "planner" | "admin"
    User_Tier: str        # "free" | "premium"
    User_Company: Optional[str] = None
    User_Status: str      # "active" | "blocked" | "flagged"
    User_TermsVersion: Optional[str] = None
    User_TermsAcceptedAt: Optional[datetime] = None
    User_2FAEnabled: bool = False
    User_Avatar: Optional[str] = None
    User_CreatedAt: Optional[datetime] = None
    User_LastLogin: Optional[datetime] = None
    User_Preferences: dict = {}

    class Config:
        from_attributes = True


class UserUpdate(BaseModel):
    User_FirstName: Optional[str] = None
    User_LastName: Optional[str] = None
    User_Email: Optional[EmailStr] = None
    User_Company: Optional[str] = None
    User_Avatar: Optional[Literal[
        'planner-director', 'planner-coordinator', 'planner-architect', 'planner-host',
        'planner-producer', 'planner-curator', 'planner-strategist', 'planner-navigator',
        'planner-designer', 'planner-organizer', 'planner-conductor', 'planner-visionary',
    ]] = None


class PreferencesUpdate(BaseModel):
    language: Optional[str] = None
    timezone: Optional[str] = None
    dateFormat: Optional[str] = None
    units: Optional[str] = None
    realTimeAuditor: Optional[bool] = None
    notifications: Optional[dict] = None
    theme: Optional[str] = None


# ============================================================================
# VENUE TYPE
# ============================================================================
class VenueTypeOut(BaseModel):
    Vntyp_ID: int
    Vntyp_Name: str
    Vntyp_Dimensions: dict = {}
    Vntyp_StructuralData: dict = {}
    Vntyp_Shape: Optional[str] = None
    Vntyp_MaxCapacity: Optional[int] = None
    Vntyp_CreatedBy: int
    Vntyp_LastModified: Optional[datetime] = None

    class Config:
        from_attributes = True


class VenueTypeCreate(BaseModel):
    Vntyp_Name: str
    Vntyp_Dimensions: dict = {}
    Vntyp_StructuralData: dict = {}
    Vntyp_Shape: Optional[str] = None
    Vntyp_MaxCapacity: Optional[int] = None


class VenueStructurePreviewRequest(BaseModel):
    model_config = {"extra": "allow"}

    floorplan: Optional[dict] = None
    width: Optional[Any] = None
    height: Optional[Any] = None
    dimensions: Optional[dict] = None
    structural_data: Optional[dict] = None
    Vntyp_Dimensions: Optional[dict] = None
    Vntyp_StructuralData: Optional[dict] = None



# ============================================================================
# PROJECT
# ============================================================================
class ProjectCreate(BaseModel):
    Proj_Name: str = Field(..., max_length=150)
    Vntyp_ID: Optional[int] = None
    Proj_VenueName: Optional[str] = None
    Proj_EventDate: Optional[date] = None
    Proj_Occupancy: Optional[int] = Field(None, ge=0, le=5000)
    # RA 9514 occupancy classification — picks the occupant load factor.
    Proj_OccupancyClass: Optional[str] = None
    Proj_OccupancyClassConfirmed: Optional[bool] = False
    Proj_Status: Optional[str] = None
    # How the planner set the project up (Custom / AI-Assisted / Snap-a-Photos).
    # Audited in the system log, not stored on the project.
    CreationMode: Optional[Literal["manual", "assist", "capture"]] = None


class ProjectUpdate(BaseModel):
    # Same ceiling as the column (String(150)) and as ProjectCreate. The
    # lower bound keeps a rename from blanking a required field; the validator
    # below catches the explicit null and whitespace-only values that
    # min_length cannot see.
    Proj_Name: Optional[str] = Field(None, max_length=150, min_length=1)
    # The venue template used to be create-only because this field was
    # missing; the editor's venue-type select sends it already.
    Vntyp_ID: Optional[int] = None
    # Same ceiling as the column (String(200)); longer values are a DataError
    # at commit, not a validation error the client can act on.
    Proj_VenueName: Optional[str] = Field(None, max_length=200)
    Proj_EventDate: Optional[date] = None
    Proj_Status: Optional[str] = None
    Proj_Occupancy: Optional[int] = Field(None, ge=0, le=5000)
    Proj_OccupancyClass: Optional[str] = None
    Proj_OccupancyClassConfirmed: Optional[bool] = None
    Proj_CustomDimensions: Optional[dict] = None

    @field_validator("Proj_CustomDimensions")
    @classmethod
    def _validate_room_structure(cls, value):
        if value and value.get('floorplan') is not None and not all(key in value for key in ('width','height')):
            raise ValueError('Architectural floor plans require overall width and height.')
        if value is None or not all(key in value for key in ("width", "height")):
            return value
        from app.venue_types import validate_venue_type
        shape = "irregular" if (value.get("boundary") or {}).get("kind") == "polygon" else "rectangular"
        _, dims, structure, _, _ = validate_venue_type("Project floor plan", value, value, shape, None)
        return {**value, **dims, **structure}

    @field_validator("Proj_Name", mode="after")
    @classmethod
    def _reject_blank_name(cls, value: Optional[str]) -> str:
        # An omitted field never reaches here (defaults are not validated), so
        # partial updates keep working; an explicit null or a blank-looking
        # rename is refused before the applier can write it to a NOT NULL
        # column.
        if value is None or not value.strip():
            raise ValueError("Proj_Name must not be blank")
        return value.strip()


class ProjectOut(BaseModel):
    Proj_ID: int
    Owner_ID: int
    Vntyp_ID: Optional[int] = None
    Proj_Name: str
    Proj_VenueName: Optional[str] = None
    Proj_EventDate: Optional[date] = None
    Proj_Status: str
    Proj_Occupancy: Optional[int] = None
    Proj_OccupancyClass: Optional[str] = None
    Proj_OccupancyClassConfirmed: bool = False
    Proj_Version: int = 1
    Proj_Thumbnail: Optional[str] = None
    Proj_CustomDimensions: Optional[dict] = None
    # NULL means "never checked" — clients must not render it as 0%.
    Proj_SafetyScore: Optional[float] = None
    Proj_OptimizationScore: Optional[float] = None
    Proj_LastCheckedAt: Optional[datetime] = None
    Proj_CreatedAt: Optional[datetime] = None
    Proj_UpdatedAt: Optional[datetime] = None

    class Config:
        from_attributes = True


class ProjectListOut(BaseModel):
    items: list[ProjectOut]
    total: int
    page: int
    limit: int


# ============================================================================
# ASSET
# ============================================================================
class AssetArtworkFields(BaseModel):
    Asset_ArtworkKey: Optional[str] = None
    Asset_ArtworkImage: Optional[str] = None


class AssetArtworkWrite(AssetArtworkFields):
    @field_validator("Asset_ArtworkKey")
    @classmethod
    def artwork_key(cls, value):
        from app.artwork import validate_artwork_key
        return validate_artwork_key(value)

    @field_validator("Asset_ArtworkImage")
    @classmethod
    def artwork_image(cls, value):
        from app.artwork import validate_artwork_image
        return validate_artwork_image(value)


class AssetOut(AssetArtworkFields):
    Asset_ID: int
    Asset_Name: str
    Asset_Category: str
    Asset_Width: float
    Asset_Length: float
    Asset_Color: Optional[str] = None
    Asset_IsPro: bool = False
    # KB Table 10 "Interaction/proximity rules for the solver" — JSON text.
    # The simulation reads {"seats": N, "seat_radius": m} from it to build the
    # seating plan, so it has to reach the client, not just the database.
    Asset_BehaviorRules: Optional[str] = None
    Asset_Constraints: Optional[str] = None
    Asset_CreatedBy: int
    Asset_CreatedAt: Optional[datetime] = None

    class Config:
        from_attributes = True


class AssetConfigurationWrite(AssetArtworkWrite):
    @field_validator("Asset_Name", "Asset_Category", check_fields=False)
    @classmethod
    def asset_text(cls, value, info):
        limit = 150 if info.field_name == "Asset_Name" else 100
        if value is None or not value.strip() or len(value.strip()) > limit:
            raise ValueError(f"Enter a value between 1 and {limit} characters.")
        return value.strip()

    @field_validator("Asset_Width", "Asset_Length", check_fields=False)
    @classmethod
    def asset_dimension(cls, value):
        import math
        if value is None or not math.isfinite(value) or value <= 0:
            raise ValueError("Asset dimensions must be positive finite numbers in meters.")
        return value

    @field_validator("Asset_BehaviorRules", "Asset_Constraints", check_fields=False)
    @classmethod
    def asset_rules(cls, value, info):
        import json
        import math
        if value is None:
            return None
        if len(value) > 16000:
            raise ValueError("Asset rules must be smaller than 16 KB.")
        def reject_constant(_):
            raise ValueError("Non-finite numbers are not valid asset rules.")
        try:
            rules = json.loads(value, parse_constant=reject_constant)
        except ValueError as exc:
            raise ValueError("Asset rules must contain a valid JSON object.") from exc
        if not isinstance(rules, dict):
            raise ValueError("Asset rules must contain a valid JSON object.")
        if info.field_name == "Asset_BehaviorRules":
            for key, minimum, maximum in (("seats", 0, 40), ("seat_radius", 0.2, 2), ("service_s", 1, 120), ("dwell_s", 10, 1800)):
                number = rules.get(key)
                if number is not None and (isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or not minimum <= number <= maximum or (key == "seats" and number != int(number))):
                    raise ValueError(f"{key} must be a number between {minimum} and {maximum}" + (" (whole seats)." if key == "seats" else "."))
            kind = rules.get("type")
            allowed_zones = {"queue": ("registration", "food"),
                             "dwell": ("booth",), "attract": ("stage",)}
            if kind is not None and (not isinstance(kind, str) or kind not in ("seating", "barrier", "booth", *allowed_zones)):
                raise ValueError("Simulation behavior must be seating, queue, dwell, attract, or barrier.")
            if kind in allowed_zones and rules.get("zone") not in allowed_zones[kind]:
                raise ValueError(f"{kind} behavior needs a valid {kind} area: {', '.join(allowed_zones[kind])}.")
            if kind == "seating" and not rules.get("seats"):
                raise ValueError("Seating behavior needs at least one seat.")
            if kind == "barrier" and rules.get("seats"):
                raise ValueError("Obstacle-only behavior cannot also declare seats.")
            if kind in ("seating", "barrier") and rules.get("zone") is not None:
                raise ValueError("Seating and obstacle-only behavior cannot target an activity area.")
            used_by = {"seats": ("seating",), "seat_radius": ("seating",),
                       "service_s": ("queue",), "dwell_s": ("dwell", "booth")}
            if kind is not None:
                for parameter, roles in used_by.items():
                    if rules.get(parameter) is not None and kind not in roles:
                        raise ValueError(f"{parameter} does not affect {kind} behavior. Choose a matching role or remove it.")
            used_by = {"seats": ("seating",), "seat_radius": ("seating",),
                       "service_s": ("queue",), "dwell_s": ("dwell", "booth")}
            if kind is not None:
                for parameter, roles in used_by.items():
                    if rules.get(parameter) is not None and kind not in roles:
                        raise ValueError(f"{parameter} does not affect {kind} behavior. Choose a matching role or remove it.")
        return json.dumps(rules, separators=(",", ":"), allow_nan=False)


class AssetCreate(AssetConfigurationWrite):
    Asset_Name: str
    Asset_Category: str
    Asset_Width: float
    Asset_Length: float
    Asset_Color: Optional[str] = None
    Asset_IsPro: bool = False
    Asset_BehaviorRules: Optional[str] = '{"type":"barrier"}'
    Asset_Constraints: Optional[str] = None


class AssetUpdate(AssetConfigurationWrite):
    Asset_Name: Optional[str] = None
    Asset_Category: Optional[str] = None
    Asset_Width: Optional[float] = None
    Asset_Length: Optional[float] = None
    Asset_Color: Optional[str] = None
    Asset_IsPro: Optional[bool] = None
    Asset_BehaviorRules: Optional[str] = None
    Asset_Constraints: Optional[str] = None


# ============================================================================
# ASSET PLACEMENT
# ============================================================================
class PlacementCreate(BaseModel):
    Asset_ID: int
    AsstP_X: float
    AsstP_Y: float
    AsstP_Rotation: int = 0
    AsstP_Width: Optional[float] = None
    AsstP_Height: Optional[float] = None
    AsstP_Label: Optional[str] = None
    AsstP_Config: Optional[dict] = None


class PlacementUpdate(BaseModel):
    AsstP_X: Optional[float] = None
    AsstP_Y: Optional[float] = None
    AsstP_Rotation: Optional[int] = None
    AsstP_Width: Optional[float] = None
    AsstP_Height: Optional[float] = None
    AsstP_Label: Optional[str] = None
    AsstP_Config: Optional[dict] = None


class PlacementOut(BaseModel):
    AsstP_ID: int
    Proj_ID: int
    Asset_ID: int
    AsstP_X: float
    AsstP_Y: float
    AsstP_Rotation: Optional[int] = 0
    AsstP_Width: Optional[float] = None
    AsstP_Height: Optional[float] = None
    AsstP_Label: Optional[str] = None
    AsstP_Config: Optional[dict] = None
    AsstP_UpdatedAt: Optional[datetime] = None

    class Config:
        from_attributes = True


# ============================================================================
# FIRE CODE RULE
# ============================================================================
class FireCodeRuleOut(BaseModel):
    Frcode_ID: int
    Frcode_Category: Optional[str] = None
    Frcode_Section: Optional[str] = None
    Frcode_Title: str
    Frcode_Metric: str
    # NULL = applies to every occupancy classification. Only the occupant load
    # factor is currently scoped (A-1 vs A-2).
    Frcode_OccupancyClass: Optional[str] = None
    Frcode_Value: float
    Frcode_Unit: Optional[str] = None
    Frcode_Operator: Optional[str] = None
    Frcode_Description: Optional[str] = None
    Frcode_ComplianceLevel: str = "mandatory"
    Frcode_Version: int
    Frcode_IsActive: bool = True
    Frcode_UpdatedAt: Optional[datetime] = None
    Frcode_SourceUrl: Optional[str] = None

    class Config:
        from_attributes = True


# ============================================================================
# COMPLIANCE VIOLATION
# ============================================================================
class ViolationOut(BaseModel):
    Vltn_ID: int
    Proj_ID: int
    Frcode_ID: Optional[int] = None
    Vltn_X: Optional[float] = None
    Vltn_Y: Optional[float] = None
    Vltn_Severity: str
    Vltn_Description: str
    Vltn_ResolvedFlag: bool = False
    Vltn_Fingerprint: Optional[str] = None
    Vltn_AcknowledgedFlag: bool = False
    Vltn_DetectedAt: Optional[datetime] = None
    Proj_SafetyScore: Optional[int] = None


class AcknowledgeViolationRequest(BaseModel):
    acknowledged: bool = True

    class Config:
        from_attributes = True


# ============================================================================
# SIMULATION
# ============================================================================
class SimulationCreate(BaseModel):
    """Run request. Sim_EventPhase accepts the canonical scenario names
    (Arrival & Settling, Evacuation) and legacy aliases (Registration, Event Close).
    Sim_ZoneDistribution keys are scenario-specific: only the activities in the
    scenario's bucket set, or the legacy `seated` synonym of `stay`, are accepted."""

    Sim_EventPhase: str
    Sim_ZoneDistribution: dict = {}
    Sim_SpeedMultiplier: float = Field(default=1.0, ge=0.25, le=3.0, allow_inf_nan=False)
    Sim_SpawnPoints: list = []
    # Optional starting [x, y] coordinates (e.g., settled positions from Arrival & Settling
    # handed into Evacuation so evacuees start where they settled).
    Sim_InitialPositions: Optional[list[list[float]]] = None
    # Attendees to simulate. Defaults to the project's Proj_Occupancy when
    # omitted; supplied per-run so a planner can ask "what if 300 show up?"
    # without editing the project.
    Sim_Occupancy: Optional[int] = Field(default=None, ge=0, le=5000)
    # "Notify me when done": the run already happens in a background job, so
    # this only decides whether a notification is raised when it finishes.
    Sim_NotifyOnComplete: bool = False
    Sim_ArrivalWindowS: Optional[int] = Field(default=None, ge=1, le=1500)
    Sim_PreMovementDelayS: Optional[int] = Field(default=None, ge=0, le=900)
    Sim_DesiredSpeedMps: Optional[float] = Field(default=None, ge=0.3, le=2.2, allow_inf_nan=False)
    Sim_Seed: int = Field(default=42, ge=0, le=4294967295, strict=True)
    Sim_TrialCount: Literal[1, 3, 5] = 1
    Sim_SpeedStdMps: float = Field(default=0, ge=0, le=0.5, allow_inf_nan=False)
    Sim_PersonalSpaceScale: float = Field(default=1, ge=0.5, le=2, allow_inf_nan=False)
    Sim_CalibrationSource: Literal["assumptions", "observations"] = "assumptions"
    Sim_CalibrationNotes: str = Field(default="", max_length=500)

    @field_validator("Sim_CalibrationNotes")
    @classmethod
    def clean_calibration_notes(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def require_observation_reference(self):
        if self.Sim_CalibrationSource == "observations" and not self.Sim_CalibrationNotes:
            raise ValueError("Describe the observations used for calibration, including their source.")
        return self

    @field_validator("Sim_SpawnPoints")
    @classmethod
    def validate_simulation_anchors(cls, value):
        import math

        zones = {"food", "booth", "stage", "comfort", "registration"}
        for point in value:
            if not isinstance(point, dict) or point.get("zone") not in zones:
                raise ValueError("Each anchor must name a supported activity zone")
            try:
                coords = [float(point[k]) for k in ("x", "y")]
            except (KeyError, TypeError, ValueError):
                raise ValueError("Anchor coordinates must be finite non-negative numbers") from None
            if any(not math.isfinite(n) or n < 0 for n in coords):
                raise ValueError("Anchor coordinates must be finite non-negative numbers")
        return value


class SimulationRunOut(BaseModel):
    Sim_ID: int
    Proj_ID: int
    Sim_EventPhase: str
    Sim_ZoneDistribution: Any = {}
    Sim_SpeedMultiplier: float = 1.0
    Sim_SpawnPoints: Any = []
    Sim_RunAt: Optional[datetime] = None
    # True when a FlowAnalyticsReport exists, i.e. the run completed and can
    # be viewed or turned into a report.
    has_analytics: bool = False

    class Config:
        from_attributes = True


class FlowAnalyticsOut(BaseModel):
    Far_ID: int
    Sim_ID: int
    Far_HeatmapURL: str
    Far_AvgTimeToZone: Optional[float] = None
    Far_MaxCrowdCount: Optional[int] = None
    Far_NearestExitDist: Optional[float] = None
    Far_GeneratedAt: Optional[datetime] = None
    Far_Rset: Optional[float] = None
    Far_Aset: Optional[float] = None
    Far_CrowdReachPercent: Optional[float] = None
    Far_Bottleneck: Optional[Any] = None

    class Config:
        from_attributes = True


# ============================================================================
# KB
# ============================================================================
class FireCodeArticleOut(BaseModel):
    FrcA_ID: int
    Frcode_ID: Optional[int] = None
    FrcA_Chapter: str
    FrcA_Section: str
    FrcA_Title: str
    FrcA_PlainText: str
    FrcA_Compliance: str = "mandatory"
    FrcA_RuleTag: Optional[str] = None
    FrcA_IsPinned: bool = False
    FrcA_Metric: Optional[str] = None
    FrcA_Why: Optional[str] = None
    FrcA_HowChecked: Optional[str] = None
    FrcA_Verification: str = "reference"
    FrcA_SourceUrl: Optional[str] = None
    FrcA_Order: int = 100
    # Denormalised from the linked FireCodeRule so the reference library can
    # show the threshold the engine is actually enforcing today — the two drifted
    # apart once already (migration 004 moved the aisle minimum, the article
    # kept quoting the old figure).
    FrcA_Threshold: Optional[float] = None
    FrcA_ThresholdUnit: Optional[str] = None
    FrcA_ThresholdOperator: Optional[str] = None
    FrcA_RuleVersion: Optional[int] = None

    class Config:
        from_attributes = True


class GuidelineItemOut(BaseModel):
    CmpI_ID: int
    CmpG_ID: int
    CmpI_Text: str
    CmpI_Done: bool = False
    CmpI_Order: int = 0
    CmpI_Detail: Optional[str] = None
    CmpI_Owner: Optional[str] = None
    FrcA_ID: Optional[int] = None
    # Article title carried alongside the id so the checklist can label the link
    # without the client holding the whole article list.
    FrcA_Title: Optional[str] = None

    class Config:
        from_attributes = True


class GuidelineStageOut(BaseModel):
    CmpG_ID: int
    CmpG_Stage: str
    CmpG_Description: Optional[str] = None
    # Rolled up from the items on read, never trusted from the column alone.
    CmpG_Status: str = "todo"
    CmpG_Order: int = 0
    items: list[GuidelineItemOut] = []

    class Config:
        from_attributes = True


class OccupancyFactorOut(BaseModel):
    """A row of the occupant-load quick reference, derived from live rules.

    Every field comes from a FireCodeRule the engine reads, so the table cannot
    quietly disagree with the check that uses it.
    """
    code: str
    label: str
    description: str
    areaPerPerson: float
    exitWidthMm: Optional[int] = None
    section: Optional[str] = None
    complianceLevel: str = "mandatory"
    ruleVersion: Optional[int] = None


# ============================================================================
# NOTIFICATION
# ============================================================================
class NotificationOut(BaseModel):
    Notif_ID: int
    User_ID: int
    Notif_Title: Optional[str] = None
    Notif_Type: str
    Notif_Severity: str
    Notif_Message: str
    Notif_Action: Optional[str] = None
    Notif_ActionLink: Optional[str] = None
    Notif_ReadFlag: bool = False
    Notif_CreatedAt: Optional[datetime] = None
    Notif_Meta: Optional[dict] = None

    class Config:
        from_attributes = True


# ============================================================================
# PROJECT VERSION (Stats)
# ============================================================================
class ProjectVersionOut(BaseModel):
    ProjV_ID: int
    Proj_ID: int
    ProjV_Version: int
    ProjV_SafetyCompliance: Optional[float] = None
    ProjV_Changes: Optional[str] = None
    ProjV_CreatedAt: Optional[datetime] = None

    class Config:
        from_attributes = True


class VersionCreate(BaseModel):
    # Optional planner note appended to the auto-generated change summary.
    note: Optional[str] = Field(None, max_length=500)


class VersionPreviewOut(BaseModel):
    """What the Save version dialog shows before the planner commits."""

    version: int
    has_layout: bool
    changes: list[str]
    changes_text: str
    metrics: dict


# ============================================================================
# REPORT (generated report history)
# ============================================================================
class ReportCreate(BaseModel):
    Rprt_Type: str
    Rprt_Format: str
    Sim_ID: Optional[int] = None


class ReportOut(BaseModel):
    Rprt_ID: int
    Proj_ID: int
    Rprt_Type: str
    Rprt_Format: str
    Rprt_FileURL: str
    Rprt_GeneratedAt: Optional[datetime] = None
    Rprt_SourceVersion: Optional[int] = None
    Rprt_SourceRun: Optional[int] = None
    Rprt_Meta: Optional[dict] = None

    class Config:
        from_attributes = True


# ============================================================================
# NLP QUERY
# ============================================================================
class NlpChatTurn(BaseModel):
    role: str = "user"          # user | assistant
    content: str = ""


class NlpQueryRequest(BaseModel):
    query: str
    history: list[NlpChatTurn] = []


class NlpQueryCitation(BaseModel):
    title: str
    section: Optional[str] = None
    metric: Optional[str] = None
    value: Optional[float] = None
    unit: Optional[str] = None
    # Identifiers let a client open the provision itself rather than search
    # for its title. `article_id` and `rule_id` are sent together when the
    # article is linked to a rule, so either client can resolve the target.
    rule_id: Optional[int] = None
    article_id: Optional[int] = None


class NlpQueryResponse(BaseModel):
    query: str
    response: str
    # "rules" when the deterministic rule text answered; "gemini" when the
    # model phrased the same facts. The UI shows which one the planner got.
    answer_source: str = "rules"
    citations: list[NlpQueryCitation] = []
    checked_measurements: list[str] = []
    follow_ups: list[str] = []


# ============================================================================
# LAYOUT ASSISTANT (chat over the heuristic constraint solver)
# ============================================================================
class AssistantTurn(BaseModel):
    role: str                       # "user" | "assistant"
    content: str


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    # Prior turns, sent by the client — the assistant keeps no server-side
    # session, so a reload starts a clean conversation rather than resuming a
    # half-remembered one.
    history: list[AssistantTurn] = []
    # The point the planner clicked on the floor plan, in metres. This is the
    # only place a coordinate may enter the assistant, and it comes from the
    # planner, never from the language model.
    focus: Optional[list[float]] = None
    # The previous turn's command, so "four more" knows what "more" refers to.
    previous: Optional[dict] = None
    # Which workflow screen the planner is looking at. A hint only: it selects
    # starter prompts and nudges the model's classification. It never widens or
    # narrows what the assistant may be asked to do, and an unrecognised value
    # is ignored rather than rejected, so an older client keeps working.
    screen: Optional[str] = None
    preview: Optional[bool] = False
    approve: Optional[bool] = None
    selected_placement_id: Optional[int] = None
    proposal_id: Optional[str] = None
    layout_fingerprint: Optional[str] = None


class AssistantUndoRequest(BaseModel):
    undo: list[dict] = []


class AssistantBriefRequest(BaseModel):
    brief: str = Field(default="", max_length=6000)
    project_name: Optional[str] = Field(default=None, max_length=150)
    event_type: Optional[str] = Field(default=None, max_length=80)
    expected_guests: Optional[int] = Field(default=None, ge=1, le=5000)
    room_width_m: Optional[float] = Field(default=None, ge=3.0, le=200.0)
    room_length_m: Optional[float] = Field(default=None, ge=3.0, le=200.0)
    exit_count: Optional[int] = Field(default=None, ge=1, le=20)
    venue_name: Optional[str] = Field(default=None, max_length=150)
    event_date: Optional[str] = Field(default=None, max_length=40)
