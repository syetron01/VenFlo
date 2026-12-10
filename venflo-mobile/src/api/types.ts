/**
 * API response shapes — mirrors backend/app/schemas.py field names exactly
 * (data-dictionary naming, e.g. Proj_Name, AsstP_X) so the client never
 * needs to translate between a "mobile" and a "server" vocabulary.
 */

export type DateFormat = 'Mon D, YYYY' | 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';

/** Mirrors the User_Preferences JSON stored on the backend. */
export interface UserPreferences {
  language?: string;
  timezone?: string;
  dateFormat?: DateFormat;
  units?: 'metric' | 'imperial';
  realTimeAuditor?: boolean;
  notifications?: { push?: boolean; sms?: boolean };
  theme?: 'navy' | 'teal' | 'violet' | 'emerald';
}

export interface DevLoginResponse {
  token?: string | null;
  requires_2fa?: boolean;
  challenge_token?: string | null;
  user: UserOut;
}

export interface UserOut {
  User_ID: number;
  User_FirebaseUID: string;
  User_FirstName: string;
  User_LastName: string;
  User_Email: string;
  User_Type: 'planner' | 'admin';
  User_Tier: 'free' | 'premium';
  User_Company?: string | null;
  User_Status: 'active' | 'blocked' | 'flagged';
  User_TermsVersion?: string | null;
  User_TermsAcceptedAt?: string | null;
  User_2FAEnabled: boolean;
  User_Avatar?: string | null;
  User_CreatedAt?: string | null;
  User_LastLogin?: string | null;
  User_Preferences: UserPreferences;
}

export interface BlockedAccountInfo {
  code?: string;
  message?: string;
  reason?: string;
  notes?: string | null;
  blockedAt?: string | null;
  blockedUntil?: string | null;
  isPermanent?: boolean;
}

export interface LegalSection {
  heading: string;
  body: string;
}

export interface LegalDocument {
  key: 'terms' | 'privacy';
  version: string;
  title: string;
  updated: string;
  appealEmail?: string;
  intro: string;
  sections: LegalSection[];
}

export interface LegalDocumentsBundle {
  terms_version: string;
  privacy_version: string;
  appeal_email: string;
  terms: LegalDocument;
  privacy: LegalDocument;
}

export interface Door {
  id: string;
  wall: 'bottom' | 'top' | 'left' | 'right';
  position: number;
  width: number;
  type?: 'entrance' | 'exit';
  hinge?: 'left' | 'right' | 'top' | 'bottom';
  swing?: 'inward' | 'outward';
}

export interface Window {
  id: string;
  wall: 'bottom' | 'top' | 'left' | 'right';
  position: number;
  width: number;
}

export interface ProjectCustomDimensions {
  boundary?: import('../screens/floorplan/ArchitectureVenue').VenueBoundary | null;
  width?: number;
  height?: number;
  doors?: Door[];
  windows?: Window[];
}

export interface ProjectOut {
  Proj_ID: number;
  Owner_ID: number;
  Vntyp_ID?: number | null;
  Proj_Name: string;
  Proj_VenueName?: string | null;
  Proj_EventDate?: string | null;
  Proj_Status: string;
  Proj_Occupancy?: number | null;
  Proj_OccupancyClass?: string | null;
  Proj_OccupancyClassConfirmed?: boolean;
  Proj_Version: number;
  Proj_Thumbnail?: string | null;
  Proj_CustomDimensions?: ProjectCustomDimensions | null;
  /** NULL means "never checked" — do not render as 0%. */
  Proj_SafetyScore?: number | null;
  Proj_OptimizationScore?: number | null;
  Proj_LastCheckedAt?: string | null;
  Proj_CreatedAt?: string | null;
  Proj_UpdatedAt?: string | null;
}

export interface ProjectListOut {
  items: ProjectOut[];
  total: number;
  page: number;
  limit: number;
}

export interface AssetOut {
  Asset_ID: number;
  Asset_Name: string;
  Asset_Category: string;
  Asset_Width: number;
  Asset_Length: number;
  Asset_Color?: string | null;
  Asset_ArtworkKey?: string | null;
  Asset_ArtworkImage?: string | null;
  Asset_IsPro: boolean;
  /** JSON string, e.g. {"seats": 10} — present on the API, optional for safety. */
  Asset_BehaviorRules?: string | null;
  Asset_Constraints?: string | null;
}

export interface VenueTypeDims {
  width?: number | string | null;
  height?: number | string | null;
}

/** Reusable structural template geometry (KB Table 12, Vntyp_StructuralData). */
export interface VenueTypeStructuralData {
  boundary?: import('../screens/floorplan/ArchitectureVenue').VenueBoundary | null;
  doors?: Door[];
  windows?: Window[];
  columns?: { id?: string; x: number; y: number; width: number; height: number }[];
}

export interface VenueTypeOut {
  Vntyp_ID: number;
  Vntyp_Name: string;
  /** Free-form JSON on the backend; the engine reads numeric width/height. */
  Vntyp_Dimensions?: VenueTypeDims | null;
  Vntyp_StructuralData?: VenueTypeStructuralData | null;
  Vntyp_Shape?: string | null;
  Vntyp_MaxCapacity?: number | null;
}

export interface PlacementOut {
  AsstP_ID: number;
  Proj_ID: number;
  Asset_ID: number;
  AsstP_X: number;
  AsstP_Y: number;
  AsstP_Rotation?: number | null;
  AsstP_Width?: number | null;
  AsstP_Height?: number | null;
  AsstP_Label?: string | null;
  AsstP_Config?: { chairs?: number; headChairs?: boolean } | null;
}

export interface FireCodeRuleOut {
  Frcode_ID: number;
  Frcode_Category?: string | null;
  Frcode_Section?: string | null;
  Frcode_Title: string;
  Frcode_Metric: string;
  Frcode_OccupancyClass?: string | null;
  Frcode_Version?: number;
  Frcode_IsActive?: boolean;
  Frcode_Value: number;
  Frcode_Unit?: string | null;
  Frcode_Description?: string | null;
}

export interface ViolationOut {
  Vltn_ID: number;
  Proj_ID: number;
  Frcode_ID?: number | null;
  Vltn_X?: number | null;
  Vltn_Y?: number | null;
  Vltn_Severity: 'critical' | 'warning';
  Vltn_Description: string;
  Vltn_ResolvedFlag: boolean;
  Vltn_Fingerprint?: string | null;
  Vltn_AcknowledgedFlag?: boolean;
  Vltn_DetectedAt?: string | null;
}

export interface ComplianceCheckItem {
  rule_id: string | null;
  metric: string;
  title: string;
  status: 'pass' | 'warn' | 'fail' | 'not_evaluated';
  detail: string;
}

/** Walkable-path trace to the farthest point — fr5 Travel Distance. */
export interface TravelTrace {
  from: [number, number];
  to: [number, number];
  path: [number, number][];
  distance: number;
  max_allowed: number;
  design_benchmark?: number | null;
  destination_exit?: { id?: string | null; wall?: string | null; type?: string | null } | null;
  egress_door_count?: number;
  standard_doors_excluded?: number;
  unreachable_area_sqm?: number | null;
  unreachable_at?: [number, number] | null;
  route_width?: {
    min_width_m: number; required_width_m: number; width_status: string;
  } | null;
}

export interface OccupancyClass {
  code: string;
  label: string;
  load_factor: number;
  unit: string;
}

export interface ComplianceCheckSummary {
  total_exits: number;
  occupant_load: number;
  occupancy_class: string | null;
  occupancy_class_label: string | null;
  load_factor?: number | null;
  max_occupant_load?: number | null;
  floor_area?: number | null;
  obstructions?: number | null;
  score: number;
  checks: ComplianceCheckItem[];
  travel_trace?: TravelTrace | null;
  status?: 'safe' | 'warning' | 'violation';
  assessment_complete?: boolean;
  occupancy_class_confirmed?: boolean;
  travel_unreachable_area_sqm?: number | null;
  travel_unreachable_at?: [number, number] | null;
}

export interface ComplianceCheckResponse {
  violations: ViolationOut[];
  summary: ComplianceCheckSummary;
}

/* ------------------------------------------------------------------ */
/* Auto-resolve (AI "Auto Fix" solver)                                  */
/* ------------------------------------------------------------------ */

export type AutoResolveTier = 'layout' | 'venue' | 'event';

export interface AutoResolveAction {
  id: string;
  kind: 'move_placement' | 'add_placement' | 'set_door_width' | 'add_door' | 'move_door' | 'set_occupancy';
  tier: AutoResolveTier;
  rules: string[];
  label: string;
  /** move_placement: [x, y]; set_door_width / move_door / set_occupancy: number. */
  from?: [number, number] | number;
  to?: [number, number] | number;
  distance?: number;
  asserts?: string;
  width?: number;
  height?: number;
  wall?: string;
}

export interface AutoResolvePlan {
  current_score: number;
  projected_score: number;
  reaches_full_compliance: boolean;
  max_achievable_score: number;
  full_compliance_possible: boolean;
  actions: AutoResolveAction[];
  selected: string[];
  default_selected: string[];
  unplaceable: string[];
  resolved_rules: string[];
  remaining_rules: string[];
}

export interface AutoResolveApplyResult {
  applied: number;
  undo: unknown[];
  summary: ComplianceCheckSummary;
  plan: AutoResolvePlan;
}

export interface NlpChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface NlpQueryCitation {
  title: string;
  section?: string | null;
  metric?: string | null;
  value?: number | null;
  unit?: string | null;
  /** Rule the citation came from; opens the linked reference article. */
  rule_id?: number | null;
  /** Knowledge-base article for the provision itself. */
  article_id?: number | null;
}

export interface NlpQueryResult {
  query: string;
  response: string;
  /** "rules" for the deterministic rule text, "gemini" when AI-phrased. */
  answer_source?: 'rules' | 'gemini' | string;
  citations?: NlpQueryCitation[];
  checked_measurements?: string[];
  follow_ups?: string[];
}

export interface SimulationRunOut {
  Sim_ID: number;
  Proj_ID: number;
  Sim_EventPhase: string;
  Sim_RunAt?: string | null;
  Sim_ZoneDistribution?: Record<string, number> | null;
  Sim_SpeedMultiplier?: number | null;
  Sim_SpawnPoints?: { zone: string; x: number; y: number }[] | null;
  /** True when the run completed and has a FlowAnalyticsReport to report on. */
  has_analytics?: boolean;
}

/** Per-agent playback frames: flat [x, y, …] metre pairs. */
export interface Timesteps {
  frames: number[][];
  dt: number;
  stride: number;
  frame_times?: number[];
  prepared_frame?: number[];
  prepared_ids?: number[];
  frame_ids?: number[][];
  /** `arrival-staging` when the prepared frame repeats entrance slots. */
  preview_kind?: string;
}

export interface SimulationJob {
  id: string;
  status: 'queued' | 'running' | 'saving' | 'cancelling' | 'completed' | 'failed' | 'cancelled' | 'timed_out' | 'interrupted';
  stage: string;
  error?: string | null;
  run_id?: number | null;
  progress?: { simulated_seconds?: number; horizon_seconds?: number; active_agents?: number; pending_agents?: number; exited_agents?: number };
  connection_error?: string;
}

export interface ZoneAnchors {
  food?: [number, number];
  comfort?: [number, number];
  registration?: [number, number];
  stage?: [number, number];
  exits?: [number, number][];
}

/** Chart sample, recorded every 5 s. */
export interface PerMinutePoint {
  t: number;
  active: number;
  seated: number;
  zones?: Record<string, number>;
}

export interface SimulationMetrics {
  agent_count: number;
  requested_occupancy?: number | null;
  spawn_failed_count?: number | null;
  ejected_count?: number | null;
  seat_capacity?: number | null;
  unseated_count?: number | null;
  seated_static_count?: number | null;
  participant_count?: number | null;
  occupant_load?: number | null;
  reached_count?: number | null;
  exited_count?: number | null;
  rset?: number | null;
  evacuation_travel_time?: number | null;
  evacuation_complete?: boolean | null;
  not_evacuated_count?: number | null;
  last_exit_time?: number | null;
  aset?: number | null;
  aset_model?: string | null;
  avg_time_to_zone?: number | null;
  crowd_reach_percent?: number | null;
  max_crowd_count?: number | null;
  nearest_exit_dist?: number | null;
  sim_seconds?: number | null;
}

export interface SimulationConfig {
  Sim_EventPhase: string;
  Sim_ZoneDistribution: Record<string, number>;
  Sim_SpeedMultiplier: number;
  /** Zone-anchor overrides; each entry carries its `zone`. */
  Sim_SpawnPoints: { zone: string; x: number; y: number }[];
  Sim_InitialPositions?: number[][];
  Sim_Occupancy?: number;
  Sim_ArrivalWindowS?: number;
  Sim_PreMovementDelayS?: number;
  Sim_DesiredSpeedMps?: number;
  /** Raise a notification when this run finishes (the run is a background job either way). */
  Sim_NotifyOnComplete?: boolean;
}

export interface SimulationQuality {
  status: 'empty' | 'invalid' | 'incomplete' | 'complete' | 'unverified';
  warnings: string[];
  limitations: string[];
  venue_validated: boolean;
}

export interface SimulationLayout {
  geometry: {
    boundary?: import('../screens/floorplan/ArchitectureVenue').VenueBoundary | null;
    width: number;
    height: number;
    doors: Door[];
    windows: Window[];
    columns?: { x: number; y: number; width: number; height: number }[];
  };
  placements: {
    x: number; y: number; w: number; h: number; rotation?: number;
    label?: string; name?: string; color?: string | null;
    artwork_key?: string | null; artwork_image?: string | null;
    config?: { chairs?: number; headChairs?: boolean } | null;
    seats?: number | null;
  }[];
}

/** Walking crowd-time share for one area (server authoritative). */
export interface ZoneShareInfo {
  share_pct: number;
  avg_count?: number | null;
  peak_count?: number | null;
  peak_t?: number | null;
  source?: string | null;
  default_position?: boolean;
}

export interface SimulationRunResult {
  stale?: boolean;
  layout?: SimulationLayout | null;
  quality?: SimulationQuality | null;
  engine?: string | null;
  reproducibility?: { config?: { arrival_window_s?: number | null; [key: string]: unknown } } | null;
  run: SimulationRunOut;
  analytics: FlowAnalyticsOut;
  heatmap: HeatmapData | null;
  timesteps: Timesteps | null;
  per_minute: PerMinutePoint[];
  zone_anchors: ZoneAnchors | null;
  /** Zone provenance: activity -> "asset" | "override" | "fallback" | "none". */
  zone_sources?: Record<string, string>;
  /** Every asset-derived anchor per activity, [[x, y], ...]. */
  zone_assets?: Record<string, number[][]>;
  /** Walking crowd-time shares from the same accumulation as the heat map. */
  zone_shares?: Record<string, ZoneShareInfo> | null;
  circulation_share_pct?: number | null;
  share_basis?: string | null;
  sampled_ticks?: number | null;
  bottleneck: Bottleneck | null;
  metrics: SimulationMetrics;
  phase: string;
  config?: Record<string, unknown>;
}

/** One activity slider/row on the run-setup screen. `source`, `count` and
 *  `anchors` are absent on residual keys ("stay seated" / "stay inside"). */
export interface SimulationCapabilityKey {
  key: string;
  label: string;
  available: boolean;
  /** Where the run anchors this activity: "asset" | "override" | "fallback" |
   *  "none" | "doors". */
  source?: string;
  count?: number;
  anchors?: [number, number][];
  service_s?: number;
  dwell_s?: number;
  /** True when the key is the auto-computed remainder of the split. */
  residual?: boolean;
}

export interface SimulationScenarioCaps {
  name: string;
  note: string;
  keys: SimulationCapabilityKey[];
  readiness?: SimulationReadiness;
}

export interface SimulationLayoutIssue {
  code: string;
  title: string;
  message: string;
  action: string;
  door_id?: string;
  asset_ids: (number | string)[];
  location?: { x: number; y: number };
}

export interface SimulationReadiness {
  ready: boolean;
  blockers: SimulationLayoutIssue[];
  warnings: SimulationLayoutIssue[];
  usable_exit_count: number;
}

export interface SimulationAssetEffect {
  id: number | string;
  name: string;
  role: string;
  zone: string | null;
  activity_scenarios: string[];
  activity_effect: string;
  physical_effect: string;
}

export interface SimulationActivityGroup {
  key: string;
  label: string;
  routing: string;
  assets: { id: number | string | null; name: string }[];
}

/** `GET /simulation/projects/{id}/capabilities` (premium + owner only). */
export interface SimulationCapabilities {
  scenarios: SimulationScenarioCaps[];
  asset_effects?: SimulationAssetEffect[];
  activity_groups?: SimulationActivityGroup[];
  seat_capacity: number;
  occupancy: number;
  max_simulated_people?: number;
  assumed_speed_mps?: number;
  base_horizon_s?: number;
}

export interface HeatmapData {
  grid: number[];
  gx: number;
  cell: number;
  max: number;
}

export interface Bottleneck {
  cell: [number, number];
  count: number;
  step?: number;
  zone?: string;
}

export interface FlowAnalyticsOut {
  Far_ID: number;
  Sim_ID: number;
  Far_HeatmapURL: string;
  Far_AvgTimeToZone?: number | null;
  Far_MaxCrowdCount?: number | null;
  Far_NearestExitDist?: number | null;
  Far_GeneratedAt?: string | null;
  Far_Rset?: number | null;
  Far_Aset?: number | null;
  Far_CrowdReachPercent?: number | null;
  Far_Bottleneck?: Bottleneck | null;
  heatmap?: HeatmapData | null;
  bottleneck?: Bottleneck | null;
}

/**
 * Full analytics payload from `GET /simulation/runs/{id}/analytics` — the
 * Far_* report row plus the stored engine payload and integrity metrics.
 */
export interface SimulationAnalytics extends FlowAnalyticsOut {
  stale?: boolean;
  layout?: SimulationLayout | null;
  quality?: SimulationQuality | null;
  reproducibility?: { config?: { arrival_window_s?: number | null; [key: string]: unknown } } | null;
  engine?: string | null;
  evacuation_travel_time?: number | null;
  evacuation_complete?: boolean | null;
  not_evacuated_count?: number | null;
  last_exit_time?: number | null;
  per_minute?: PerMinutePoint[];
  zone_anchors?: ZoneAnchors | null;
  /** Zone provenance: activity -> "asset" | "override" | "fallback" | "none". */
  zone_sources?: Record<string, string>;
  /** Every asset-derived anchor per activity, [[x, y], ...]. */
  zone_assets?: Record<string, number[][]>;
  zone_shares?: Record<string, ZoneShareInfo> | null;
  circulation_share_pct?: number | null;
  share_basis?: string | null;
  sampled_ticks?: number | null;
  agent_count?: number | null;
  requested_occupancy?: number | null;
  spawn_failed_count?: number | null;
  ejected_count?: number | null;
  seat_capacity?: number | null;
  unseated_count?: number | null;
  seated_static_count?: number | null;
  participant_count?: number | null;
  reached_count?: number | null;
  reach_denominator?: number | null;
  occupant_load?: number | null;
  aset_model?: string | null;
  phase?: string | null;
  arrival?: Record<string, unknown> | null;
  trials?: Record<string, unknown> | null;
  timesteps?: Timesteps | null;
}

export interface NotificationOut {
  Notif_ID: number;
  User_ID: number;
  Notif_Title?: string | null;
  Notif_Type: string;
  Notif_Severity: 'critical' | 'warning' | 'info';
  Notif_Message: string;
  Notif_Action?: string | null;
  Notif_ActionLink?: string | null;
  Notif_ReadFlag: boolean;
  Notif_CreatedAt?: string | null;
}

export interface ApiError extends Error {
  status?: number;
  data?: unknown;
}

/* ------------------------------------------------------------------ */
/* Knowledge base (regulations)                                         */
/* ------------------------------------------------------------------ */

export interface FireCodeArticleOut {
  FrcA_ID: number;
  Frcode_ID?: number | null;
  FrcA_Chapter: string;
  FrcA_Section: string;
  FrcA_Title: string;
  FrcA_PlainText: string;
  FrcA_Compliance: string;
  FrcA_RuleTag?: string | null;
  FrcA_IsPinned: boolean;
  FrcA_Metric?: string | null;
  FrcA_Why?: string | null;
  FrcA_HowChecked?: string | null;
  FrcA_Verification: string;
  FrcA_SourceUrl?: string | null;
  FrcA_Order: number;
  FrcA_Threshold?: number | null;
  FrcA_ThresholdUnit?: string | null;
  FrcA_ThresholdOperator?: string | null;
  FrcA_RuleVersion?: number | null;
}

export interface GuidelineItemOut {
  CmpI_ID: number;
  CmpG_ID: number;
  CmpI_Text: string;
  CmpI_Done: boolean;
  CmpI_Order: number;
  CmpI_Detail?: string | null;
  CmpI_Owner?: string | null;
  FrcA_ID?: number | null;
  FrcA_Title?: string | null;
}

export interface GuidelineStageOut {
  CmpG_ID: number;
  CmpG_Stage: string;
  CmpG_Description?: string | null;
  CmpG_Status: string;
  CmpG_Order: number;
  items: GuidelineItemOut[];
}

export interface OccupancyFactorOut {
  code: string;
  label: string;
  description: string;
  areaPerPerson: number;
  exitWidthMm?: number | null;
  section?: string | null;
  complianceLevel: string;
  ruleVersion?: number | null;
}

/* ------------------------------------------------------------------ */
/* Share links                                                          */
/* ------------------------------------------------------------------ */

export interface ShareLinkOut {
  Shrlk_ID: number;
  Proj_ID: number;
  Shrlk_Token: string;
  Shrlk_IsActive: boolean;
  Shrlk_CreatedAt?: string | null;
  has_passcode: boolean;
  /** Web-relative path, e.g. "/r/<token>". Mobile prepends WEB_BASE. */
  share_path: string;
}

/* ------------------------------------------------------------------ */
/* Share Layout — public viewer payload (unauthenticated)               */
/* ------------------------------------------------------------------ */

export interface ShareMeta {
  requires_passcode: boolean;
}

export interface ShareBriefExit {
  id: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  type?: string | null;
  /** Centre of the opening, in metres. */
  x: number;
  y: number;
  width_m: number;
  meets_min_width: boolean;
}

export interface ShareBriefPlacement {
  asset_id?: number;
  artwork_key?: string | null;
  config?: { chairs?: number; headChairs?: boolean } | null;
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  label?: string | null;
  category?: string | null;
  name?: string | null;
}

export interface ShareBrief {
  venue: {
    project_name?: string | null;
    venue_name?: string | null;
    width_m: number;
    height_m: number;
    floor_area_sqm: number;
    event_date?: string | null;
  };
  occupancy: {
    expected?: number | null;
    code_maximum?: number | null;
    over_capacity?: boolean;
  };
  exits: ShareBriefExit[];
  exit_count: number;
  exit_width_min_m?: number | null;
  compliance: {
    safety_score?: number | null;
    last_checked_at?: string | null;
    unresolved_total?: number;
    unresolved_critical?: number;
  };
  layout: {
    boundary?: import('../screens/floorplan/ArchitectureVenue').VenueBoundary | null;
    placements: ShareBriefPlacement[];
    artwork?: Record<string, string>;
    windows: Window[];
    doors: Door[];
  };
  generated_at: string;
}

/* ------------------------------------------------------------------ */
/* Project version history (stats)                                      */
/* ------------------------------------------------------------------ */

export interface ProjectVersionOut {
  ProjV_ID: number;
  Proj_ID: number;
  ProjV_Version: number;
  ProjV_SafetyCompliance?: number | null;
  ProjV_Changes?: string | null;
  ProjV_CreatedAt?: string | null;
}

/* ------------------------------------------------------------------ */
/* Generated reports (frozen snapshots)                                 */
/* ------------------------------------------------------------------ */

export type ReportType = 'Project Statistics' | 'Compliance Audit' | 'Flow Analytics';
export type ReportFormat = 'PDF' | 'CSV';

export interface ReportOut {
  Rprt_ID: number;
  Proj_ID: number;
  Rprt_Type: ReportType;
  Rprt_Format: ReportFormat;
  Rprt_FileURL: string;
  Rprt_GeneratedAt?: string | null;
  Rprt_SourceVersion?: number | null;
  Rprt_SourceRun?: number | null;
  Rprt_Meta?: Record<string, unknown> | null;
}

export interface ReportCreate {
  Rprt_Type: ReportType;
  Rprt_Format: ReportFormat;
  Sim_ID?: number;
}

/* ------------------------------------------------------------------ */
/* Regulatory update application                                        */
/* ------------------------------------------------------------------ */

export interface NotificationApplyProjectResult {
  proj_id: number;
  name: string;
  score?: number | null;
  status?: string | null;
  violations?: number;
  critical?: number;
  error?: string;
}

export interface NotificationApplyResult {
  applied: number;
  results: NotificationApplyProjectResult[];
  new_critical: number;
  notification: NotificationOut;
}

/* ------------------------------------------------------------------ */
/* Billing & Premium checkout                                         */
/* ------------------------------------------------------------------ */

export interface BillingPlanOut {
  id: string;
  name: string;
  tier: string;
  billing_cycle: 'monthly' | 'annual' | string;
  duration_days: number;
  amount_centavos: number;
  amount: number;
  currency: string;
  badge?: string | null;
  description: string;
  features: string[];
}

export interface PaymentMethodOut {
  id: 'gcash' | 'maya' | 'card' | 'bank_transfer' | string;
  label: string;
  description: string;
  category: string;
}

export interface BillingPlansResponse {
  plans: BillingPlanOut[];
  payment_methods: PaymentMethodOut[];
  currency: string;
  provider: string;
  sandbox: boolean;
}

export interface SubscriptionOut {
  Sub_ID: number;
  Sub_Plan: string;
  Sub_Status: string;
  Sub_Provider: string;
  Sub_AmountCentavos: number;
  Sub_Amount: number;
  Sub_Currency: string;
  Sub_CurrentPeriodStart?: string | null;
  Sub_CurrentPeriodEnd?: string | null;
  Sub_CancelAtPeriodEnd: boolean;
  Sub_CreatedAt?: string | null;
}

export interface PaymentTransactionOut {
  Pay_ID: number;
  Pay_Reference: string;
  Pay_Plan: string;
  Pay_Method: string;
  Pay_Provider: string;
  Pay_ProviderSessionId?: string | null;
  Pay_AmountCentavos: number;
  Pay_Amount: number;
  Pay_Currency: string;
  Pay_Status: 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded' | string;
  Pay_Meta?: {
    billing_name?: string;
    billing_email?: string;
    company?: string;
    plan_name?: string;
    credential_summary?: {
      type?: string;
      display?: string;
      brand?: string;
      last4?: string;
    };
  };
  Pay_PaidAt?: string | null;
  Pay_CreatedAt?: string | null;
}

export interface BillingQuotaItem {
  key: string;
  label: string;
  unit: string;
  used: number;
  limit: number;
  remaining: number;
}

export interface BillingUsageSummary {
  period_start: string;
  resets_at: string;
  reset_label: string;
  quotas: Record<string, BillingQuotaItem>;
  items: BillingQuotaItem[];
}

export interface BillingStatusResponse {
  tier: 'free' | 'premium' | string;
  provider: string;
  sandbox: boolean;
  subscription: SubscriptionOut | null;
  transactions: PaymentTransactionOut[];
  usage?: BillingUsageSummary;
}

export interface CheckoutCreateRequest {
  plan_id: string;
  payment_method: string;
  payment_credentials?: Record<string, string>;
  billing_name?: string | null;
  billing_email?: string | null;
  company?: string | null;
  notes?: string | null;
}

export interface CheckoutResponse {
  transaction: PaymentTransactionOut;
  plan: BillingPlanOut;
  checkout_mode: 'mock' | 'redirect' | string;
  checkout_url?: string | null;
}

export interface ConfirmCheckoutResponse {
  detail: string;
  tier: 'free' | 'premium' | string;
  transaction: PaymentTransactionOut;
  subscription: SubscriptionOut | null;
}

/* ------------------------------------------------------------------ */
/* AI Venue Capture & Blueprint Capture                                */
/* ------------------------------------------------------------------ */

export type CaptureCornerKey = 'Back-Right' | 'Back-Left' | 'Front-Left' | 'Front-Right';
export type CaptureInputKind = 'photos' | 'blueprint';

export interface CaptureQuality {
  usable?: boolean;
  width?: number;
  height?: number;
  blur_variance?: number;
  brightness?: number;
  warnings?: string[];
  advisories?: string[];
}

export interface CapturePhotoSlot {
  url: string | null;
  quality?: CaptureQuality | null;
  uploaded_at?: string | null;
}

export interface BlueprintDraftOut {
  revision: number;
  image_url?: string | null;
  prepared_image_url?: string | null;
  status?: string | null;
  geometry?: Record<string, unknown> | null;
  notes?: string[];
  warnings?: string[];
  dimensions?: { width?: number; height?: number; estimated?: boolean } | null;
}

export interface CaptureSessionOut {
  input_kind: CaptureInputKind;
  blueprint?: BlueprintDraftOut | null;
  capture_id: number;
  method?: 'Snap' | 'Upload' | string;
  status: string;
  stage: 'photos' | 'calibration' | 'generate' | 'review' | 'applied' | string;
  corner_order: CaptureCornerKey[];
  corner_targets: Record<string, string>;
  calibration?: {
    label?: string | null;
    length_m?: number | null;
    pixels?: number | null;
    image_width?: number | null;
    estimated?: boolean;
    corner?: string | null;
    scale?: number | null;
  } | null;
  photos: Record<string, CapturePhotoSlot>;
  captured_corners: CaptureCornerKey[];
  missing_corners: CaptureCornerKey[];
  traced_walls: Record<string, CaptureTracedWall>;
  derived?: {
    width?: number | null;
    height?: number | null;
    confidence?: string | null;
    polygon?: unknown;
  } | null;
  diagnostics?: {
    wall_overlays?: Record<string, CaptureWallOverlay[]>;
    [key: string]: unknown;
  } | null;
}

export interface CaptureWallOverlay {
  label: string;
  position: 'center' | 'side' | string;
  source?: string;
  points: number[][]; // 0..1 normalized [x, y]
}

export interface CaptureWallTraceMeasurement {
  full_wall: boolean;
  reference?: {
    axis: 'width' | 'height';
    length_m: number;
    points: number[][]; // 0..1000 normalized [y, x]
  };
  metres?: number;
}

export interface CaptureTracedWall {
  label?: string;
  polygon: number[][]; // 0..1000 normalized [y, x]
  traced_at?: string;
  measurement?: CaptureWallTraceMeasurement;
}

export interface CaptureGenerateErrorDetail {
  message?: string;
  trace_required?: CaptureCornerKey[];
  wall_overlays?: Record<string, CaptureWallOverlay[]>;
  estimate?: {
    missing?: Array<'width' | 'depth'>;
    warnings?: string[];
    lower_bounds?: Array<{
      dimension?: 'width' | 'depth' | string;
      metres?: number;
      clipped?: string[];
    }>;
  };
  analysis?: {
    per_corner?: Record<string, { quality?: CaptureQuality }>;
  };
}

export interface CaptureWallDraftOut {
  label: string;
  polygon: number[][] | null;
  source: 'gemini' | 'planner' | 'none' | string;
  confirmed?: boolean;
  confidence?: string;
}

export interface CaptureWallDetectResponse {
  walls: Record<string, CaptureWallDraftOut>;
  warnings: string[];
  ai_unavailable?: boolean;
  capture: CaptureSessionOut;
}

export interface CapturePhotoUploadResponse {
  corner: CaptureCornerKey;
  quality?: CaptureQuality | null;
  calibration_cleared: boolean;
  capture: CaptureSessionOut;
}

export interface CaptureCalibrationCandidate {
  corner: CaptureCornerKey;
  key: string;
  label: string;
  suggested_length_m: number;
  axis?: 'vertical' | 'horizontal' | string;
  pixels: number;
  image_width: number;
  image_height: number;
  polygon?: number[][];
  confidence?: string;
  oblique?: boolean;
  estimated?: boolean;
  standard?: boolean;
  basis?: string;
  reasoning?: string;
}

export interface CaptureCalibrationDetectResponse {
  candidates: CaptureCalibrationCandidate[];
  warnings: string[];
  estimated?: boolean;
}

export interface CaptureDoorwayOut {
  id?: string;
  wall?: 'top' | 'bottom' | 'left' | 'right' | string;
  position?: number;
  width?: number;
  type?: string;
  style?: string;
  hinge?: string;
  swing?: string;
  [key: string]: unknown;
}

export interface CaptureWallMeasurement {
  corner: CaptureCornerKey;
  label: string;
  dimension?: 'width' | 'depth' | null;
  orientation: 'facing' | 'receding' | string;
  is_target?: boolean;
  clipped?: string[];
  span_px?: number;
  metres: number;
  perspective_corrected?: boolean;
  source?: string;
  model_confidence?: string;
}

export interface CaptureGenerateResponse {
  width: number;
  height: number;
  polygon: number[][];
  confidence: string;
  rectangular?: boolean;
  reasoning?: string;
  warnings?: string[];
  measurements?: CaptureWallMeasurement[];
  doors?: CaptureDoorwayOut[];
  door_review_walls?: string[];
  capture: CaptureSessionOut;
}

export interface CaptureApplyResponse {
  width: number;
  height: number;
  confidence?: string;
  message: string;
}
