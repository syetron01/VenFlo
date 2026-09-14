/**
 * API response shapes — mirrors backend/app/schemas.py field names exactly
 * (data-dictionary naming, e.g. Proj_Name, AsstP_X) so the client never
 * needs to translate between a "mobile" and a "server" vocabulary.
 */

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
  User_2FAEnabled: boolean;
  User_Avatar?: string | null;
  User_CreatedAt?: string | null;
  User_LastLogin?: string | null;
  User_Preferences: Record<string, unknown>;
  User_EngineConfig: Record<string, unknown>;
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
  Asset_IsPro: boolean;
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
}

export interface FireCodeRuleOut {
  Frcode_ID: number;
  Frcode_Category?: string | null;
  Frcode_Section?: string | null;
  Frcode_Title: string;
  Frcode_Metric: string;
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
  Vltn_DetectedAt?: string | null;
}

export interface ComplianceCheckItem {
  rule_id: string | null;
  metric: string;
  title: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface ComplianceCheckSummary {
  total_exits: number;
  occupant_load: number;
  occupancy_class: string | null;
  occupancy_class_label: string | null;
  score: number;
  checks: ComplianceCheckItem[];
  status?: 'safe' | 'warning' | 'violation';
}

export interface ComplianceCheckResponse {
  violations: ViolationOut[];
  summary: ComplianceCheckSummary;
}

export interface SimulationRunOut {
  Sim_ID: number;
  Proj_ID: number;
  Sim_EventPhase: string;
  Sim_RunAt?: string | null;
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
  Far_Rset?: number | null;
  Far_Aset?: number | null;
  Far_CrowdReachPercent?: number | null;
  Far_Bottleneck?: Bottleneck | null;
  heatmap?: HeatmapData | null;
  bottleneck?: Bottleneck | null;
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
