// Mock Users
export const mockUsers = [
  {
    User_ID: 'u1',
    User_Email: 'planner@venflo.com',
    User_Password: 'password123',
    User_FirstName: 'Maria',
    User_LastName: 'Santos',
    User_Role: 'planner',
    User_Tier: 'premium',
    User_Company: 'Elite Events PH',
    User_Status: 'active',
    User_2FAEnabled: false,
    User_Avatar: null,
    User_CreatedAt: '2026-06-15T08:00:00Z',
    User_LastLogin: '2026-08-10T09:30:00Z',
    User_Preferences: {
      language: 'en',
      timezone: 'Asia/Manila',
      dateFormat: 'MM/DD/YYYY',
      units: 'metric',
      realTimeAuditor: true,
      notifications: { push: true, sms: false },
      theme: 'navy',
    },
  },
  {
    User_ID: 'u2',
    User_Email: 'free@venflo.com',
    User_Password: 'password123',
    User_FirstName: 'Juan',
    User_LastName: 'Dela Cruz',
    User_Role: 'planner',
    User_Tier: 'free',
    User_Company: 'Barangay Events Co.',
    User_Status: 'active',
    User_2FAEnabled: false,
    User_Avatar: null,
    User_CreatedAt: '2026-07-01T10:00:00Z',
    User_LastLogin: '2026-08-09T14:00:00Z',
    User_Preferences: {
      language: 'en',
      timezone: 'Asia/Manila',
      dateFormat: 'MM/DD/YYYY',
      units: 'metric',
      realTimeAuditor: true,
      notifications: { push: true, sms: false },
      theme: 'teal',
    },
  },
  {
    User_ID: 'u3',
    User_Email: 'admin@venflo.com',
    User_Password: 'admin123',
    User_FirstName: 'System',
    User_LastName: 'Admin',
    User_Role: 'admin',
    User_Tier: 'premium',
    User_Company: 'VenFlo Systems',
    User_Status: 'active',
    User_2FAEnabled: true,
    User_Avatar: null,
    User_CreatedAt: '2026-06-01T08:00:00Z',
    User_LastLogin: '2026-08-10T08:00:00Z',
    User_Preferences: {
      language: 'en',
      timezone: 'Asia/Manila',
      dateFormat: 'MM/DD/YYYY',
      units: 'metric',
    },
  },
];

// Mock Venue Types
export const mockVenueTypes = [
  {
    VenuT_ID: 'vt1',
    VenuT_Name: 'Conference Hall A',
    VenuT_Dimensions: { width: 20, height: 15 },
    VenuT_Area: 300,
    VenuT_Shape: 'rectangular',
    VenuT_AssetCount: 12,
    VenuT_LastModified: '2026-08-01T10:00:00Z',
  },
  {
    VenuT_ID: 'vt2',
    VenuT_Name: 'Exhibition Hall B',
    VenuT_Dimensions: { width: 30, height: 20 },
    VenuT_Area: 600,
    VenuT_Shape: 'rectangular',
    VenuT_AssetCount: 25,
    VenuT_LastModified: '2026-08-05T14:00:00Z',
  },
  {
    VenuT_ID: 'vt3',
    VenuT_Name: 'Seminar Room C',
    VenuT_Dimensions: { width: 12, height: 10 },
    VenuT_Area: 120,
    VenuT_Shape: 'rectangular',
    VenuT_AssetCount: 8,
    VenuT_LastModified: '2026-07-28T09:00:00Z',
  },
  {
    VenuT_ID: 'vt4',
    VenuT_Name: 'Ballroom D',
    VenuT_Dimensions: { width: 25, height: 18 },
    VenuT_Area: 450,
    VenuT_Shape: 'rectangular',
    VenuT_AssetCount: 30,
    VenuT_LastModified: '2026-08-08T16:00:00Z',
  },
];

// Mock Assets (Asset Library)
export const mockAssets = [
  // Furniture & Seating
  { Asset_ID: 'a1', Asset_Name: 'Round Table (6-seater)', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1.5, height: 1.5 }, Asset_Color: '#8B4513', Asset_VenueCount: 3, Asset_IsPro: false },
  { Asset_ID: 'a2', Asset_Name: 'Rectangular Table (8-seater)', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 2.4, height: 0.9 }, Asset_Color: '#A0522D', Asset_VenueCount: 4, Asset_IsPro: false },
  { Asset_ID: 'a3', Asset_Name: 'Folding Chair', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 0.45, height: 0.45 }, Asset_Color: '#555555', Asset_VenueCount: 4, Asset_IsPro: false },
  { Asset_ID: 'a4', Asset_Name: 'VIP Lounge Sofa', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 2.0, height: 0.8 }, Asset_Color: '#8B0000', Asset_VenueCount: 2, Asset_IsPro: true },
  { Asset_ID: 'a5', Asset_Name: 'Cocktail High Table', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 0.8, height: 0.8 }, Asset_Color: '#DAA520', Asset_VenueCount: 3, Asset_IsPro: true },
  // Structures
  { Asset_ID: 'a6', Asset_Name: 'Stage Platform (Small)', Asset_Category: 'Structures', Asset_Dimensions: { width: 4.0, height: 3.0 }, Asset_Color: '#696969', Asset_VenueCount: 3, Asset_IsPro: false },
  { Asset_ID: 'a7', Asset_Name: 'Stage Platform (Large)', Asset_Category: 'Structures', Asset_Dimensions: { width: 8.0, height: 4.0 }, Asset_Color: '#808080', Asset_VenueCount: 2, Asset_IsPro: true },
  { Asset_ID: 'a8', Asset_Name: 'Exhibition Booth (3x3m)', Asset_Category: 'Structures', Asset_Dimensions: { width: 3.0, height: 3.0 }, Asset_Color: '#4169E1', Asset_VenueCount: 2, Asset_IsPro: false },
  { Asset_ID: 'a9', Asset_Name: 'Registration Desk', Asset_Category: 'Structures', Asset_Dimensions: { width: 2.0, height: 0.6 }, Asset_Color: '#2E8B57', Asset_VenueCount: 4, Asset_IsPro: false },
  { Asset_ID: 'a10', Asset_Name: 'Buffet Station', Asset_Category: 'Structures', Asset_Dimensions: { width: 3.0, height: 0.8 }, Asset_Color: '#CD853F', Asset_VenueCount: 3, Asset_IsPro: false },
  // Signage & Safety
  { Asset_ID: 'a11', Asset_Name: 'Emergency Exit Sign', Asset_Category: 'Signage & Safety', Asset_Dimensions: { width: 0.3, height: 0.2 }, Asset_Color: '#00FF00', Asset_VenueCount: 4, Asset_IsPro: false },
  { Asset_ID: 'a12', Asset_Name: 'Fire Extinguisher Station', Asset_Category: 'Signage & Safety', Asset_Dimensions: { width: 0.4, height: 0.3 }, Asset_Color: '#FF0000', Asset_VenueCount: 4, Asset_IsPro: false },
  { Asset_ID: 'a13', Asset_Name: 'Directional Signage', Asset_Category: 'Signage & Safety', Asset_Dimensions: { width: 0.3, height: 0.1 }, Asset_Color: '#0000FF', Asset_VenueCount: 3, Asset_IsPro: false },
];

// Mock Projects
export const mockProjects = [
  {
    Proj_ID: 'p1',
    Proj_Name: 'Tech Summit 2026',
    Proj_UserID: 'u1',
    Proj_VenueTypeID: 'vt1',
    Proj_VenueName: 'SMX Convention Center — Function Room 1',
    Proj_EventDate: '2026-09-15',
    Proj_Status: 'active',
    Proj_ComplianceScore: 87,
    Proj_OptimizationScore: 72,
    Proj_Occupancy: 250,
    Proj_Stability: 'stable',
    Proj_CreatedAt: '2026-08-01T10:00:00Z',
    Proj_UpdatedAt: '2026-08-09T16:00:00Z',
    Proj_Thumbnail: null,
    Proj_Version: 3,
  },
  {
    Proj_ID: 'p2',
    Proj_Name: 'Medical Convention Expo',
    Proj_UserID: 'u1',
    Proj_VenueTypeID: 'vt2',
    Proj_VenueName: 'PICC — Exhibit Hall A',
    Proj_EventDate: '2026-10-20',
    Proj_Status: 'active',
    Proj_ComplianceScore: 65,
    Proj_OptimizationScore: 58,
    Proj_Occupancy: 500,
    Proj_Stability: 'warning',
    Proj_CreatedAt: '2026-08-05T09:00:00Z',
    Proj_UpdatedAt: '2026-08-09T14:00:00Z',
    Proj_Thumbnail: null,
    Proj_Version: 5,
  },
  {
    Proj_ID: 'p3',
    Proj_Name: 'Startup Pitch Night',
    Proj_UserID: 'u1',
    Proj_VenueTypeID: 'vt3',
    Proj_VenueName: 'AIM Conference Center — Rm 3B',
    Proj_EventDate: '2026-08-25',
    Proj_Status: 'completed',
    Proj_ComplianceScore: 95,
    Proj_OptimizationScore: 88,
    Proj_Occupancy: 80,
    Proj_Stability: 'stable',
    Proj_CreatedAt: '2026-07-15T08:00:00Z',
    Proj_UpdatedAt: '2026-08-02T12:00:00Z',
    Proj_Thumbnail: null,
    Proj_Version: 8,
  },
  {
    Proj_ID: 'p4',
    Proj_Name: 'Barangay Fiesta Planning',
    Proj_UserID: 'u2',
    Proj_VenueTypeID: 'vt3',
    Proj_VenueName: 'Barangay Hall Multipurpose',
    Proj_EventDate: '2026-09-30',
    Proj_Status: 'active',
    Proj_ComplianceScore: 72,
    Proj_OptimizationScore: 60,
    Proj_Occupancy: 120,
    Proj_Stability: 'stable',
    Proj_CreatedAt: '2026-08-03T11:00:00Z',
    Proj_UpdatedAt: '2026-08-08T09:00:00Z',
    Proj_Thumbnail: null,
    Proj_Version: 2,
  },
  {
    Proj_ID: 'p5',
    Proj_Name: 'Community Youth Forum',
    Proj_UserID: 'u2',
    Proj_VenueTypeID: 'vt3',
    Proj_VenueName: 'Covered Court — Brgy. San Roque',
    Proj_EventDate: '2026-08-20',
    Proj_Status: 'active',
    Proj_ComplianceScore: 78,
    Proj_OptimizationScore: 65,
    Proj_Occupancy: 100,
    Proj_Stability: 'stable',
    Proj_CreatedAt: '2026-08-04T13:00:00Z',
    Proj_UpdatedAt: '2026-08-07T15:00:00Z',
    Proj_Thumbnail: null,
    Proj_Version: 1,
  },
];

// Mock Asset Placements (for p1 - Tech Summit)
export const mockPlacements_p1 = [
  { AsstP_ID: 'ap1', AsstP_ProjID: 'p1', AsstP_AssetID: 'a6', AsstP_X: 10, AsstP_Y: 2, AsstP_Rotation: 0, AsstP_Width: 4.0, AsstP_Height: 3.0, AsstP_Label: 'Main Stage' },
  { AsstP_ID: 'ap2', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 3, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 1' },
  { AsstP_ID: 'ap3', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 5, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 2' },
  { AsstP_ID: 'ap4', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 7, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 3' },
  { AsstP_ID: 'ap5', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 9, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 4' },
  { AsstP_ID: 'ap6', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 11, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 5' },
  { AsstP_ID: 'ap7', AsstP_ProjID: 'p1', AsstP_AssetID: 'a1', AsstP_X: 13, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table 6' },
  { AsstP_ID: 'ap8', AsstP_ProjID: 'p1', AsstP_AssetID: 'a9', AsstP_X: 1, AsstP_Y: 1, AsstP_Rotation: 0, AsstP_Width: 2.0, AsstP_Height: 0.6, AsstP_Label: 'Registration' },
  { AsstP_ID: 'ap9', AsstP_ProjID: 'p1', AsstP_AssetID: 'a10', AsstP_X: 17, AsstP_Y: 12, AsstP_Rotation: 0, AsstP_Width: 3.0, AsstP_Height: 0.8, AsstP_Label: 'Buffet' },
  { AsstP_ID: 'ap10', AsstP_ProjID: 'p1', AsstP_AssetID: 'a12', AsstP_X: 0.5, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 0.4, AsstP_Height: 0.3, AsstP_Label: 'Fire Ext. 1' },
  { AsstP_ID: 'ap11', AsstP_ProjID: 'p1', AsstP_AssetID: 'a12', AsstP_X: 19.5, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 0.4, AsstP_Height: 0.3, AsstP_Label: 'Fire Ext. 2' },
];

// Mock Fire Code Rules (RA 9514 RIRR 2019 verified)
export const mockFireCodeRules = [
  {
    Frcode_ID: 'fr1',
    Frcode_Category: 'Building Design',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.5.3 para E',
    Frcode_Title: 'Minimum Exit Width',
    Frcode_Metric: 'Exit_Width_Min',
    Frcode_CurrentValue: 0.91,
    Frcode_Unit: 'meters',
    Frcode_Operator: '>=',
    Frcode_Description: 'Door openings in means of egress shall not be less than 710 mm (0.71 m) in clear width measured at 90 degrees open, and no single leaf shall exceed 1.22 m (RA 9514 RIRR 2019 §10.2.5.3 para E.1–E.2). General minimum egress width is 915 mm (§10.2.5.2 para F).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 3,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr2',
    Frcode_Category: 'Building Design',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.8.2 para D',
    Frcode_Title: 'Minimum Aisle Width',
    Frcode_Metric: 'Aisle_Width_Min',
    Frcode_CurrentValue: 1.12,
    Frcode_Unit: 'meters',
    Frcode_Operator: '>=',
    Frcode_Description: 'Exit access corridor serving 50 or more persons in a place of assembly shall not be less than 1.12 meters (1,120 mm) (RA 9514 RIRR 2019 §10.2.8.2 para D; general minimum 915 mm under §10.2.5.2 para F).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 4,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr3',
    Frcode_Category: 'Egress',
    Frcode_Section: 'RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.3 para E.1, E.3',
    Frcode_Title: 'Exit Doorway & Landing Clearance',
    Frcode_Metric: 'Exit_Clearance_Min',
    Frcode_CurrentValue: 0.71,
    Frcode_Unit: 'meters',
    Frcode_Operator: '>=',
    Frcode_Description: 'Every exit shall provide free and unobstructed egress at all times (Div. 2 para 4 & §10.2.5.2 para H.1), with at least 0.71 m clear door opening (§10.2.5.3 para E.1) and level landing clearance equal to the widest door leaf (§10.2.5.3 para E.3).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 4,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr4',
    Frcode_Category: 'Occupancy',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.8.1 para 1',
    Frcode_Title: 'Occupant Load Factor — Assembly, Concentrated',
    Frcode_Metric: 'Occupant_Load_Factor',
    Frcode_CurrentValue: 0.65,
    Frcode_Unit: 'sqm/person',
    Frcode_Operator: '>=',
    Frcode_Description: 'Occupant load factors on net floor area (RA 9514 RIRR 2019 §10.2.8.1): concentrated use without fixed seats 0.65 sqm/person (para 1); less concentrated use 1.40 sqm/person (para 2); standing/waiting 0.28 sqm/person (para 3).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 3,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr5',
    Frcode_Category: 'Egress',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.8.2 para E',
    Frcode_Title: 'Maximum Travel Distance to Exit',
    Frcode_Metric: 'Travel_Dist_Max',
    Frcode_CurrentValue: 46,
    Frcode_Unit: 'meters',
    Frcode_Operator: '<=',
    Frcode_Description: 'Travel distance to the nearest exit in a place of assembly shall not exceed 46 meters unsprinklered or 61 meters with an approved, supervised automatic sprinkler system (RA 9514 RIRR 2019 §10.2.8.2 para E).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 3,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr6',
    Frcode_Category: 'Fire Systems',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)',
    Frcode_Title: 'Fire Extinguisher Placement',
    Frcode_Metric: 'Extinguisher_Spacing_Max',
    Frcode_CurrentValue: 15.0,
    Frcode_Unit: 'meters',
    Frcode_Operator: '<=',
    Frcode_Description: 'Portable fire extinguisher distribution shall not exceed 15.0 meters travel distance outer ceiling (Class A 15/12/10 m per Table 7; Class B 10 m per Table 8, higher-rated up to 15 m; Class D 15 m). Hazard classes and ratings require on-site BFP verification.',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 3,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
  {
    Frcode_ID: 'fr7',
    Frcode_Category: 'Building Design',
    Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.5.2 para I',
    Frcode_Title: 'Dead-End Corridor Limit',
    Frcode_Metric: 'DeadEnd_Corridor_Max',
    Frcode_CurrentValue: 6.0,
    Frcode_Unit: 'meters',
    Frcode_Operator: '<=',
    Frcode_Description: 'Dead-end corridors/pockets shall not exceed 6.0 meters in depth (RA 9514 RIRR 2019 §10.2.5.2 para I; assembly dead-end aisles max 6.1 m under §10.2.8.2 para H.2.d).',
    Frcode_ComplianceLevel: 'mandatory',
    Frcode_Version: 3,
    Frcode_LastUpdated: '2026-12-09T00:00:00Z',
  },
];

// Mock Compliance Violations (for p1 - Tech Summit)
export const mockViolations_p1 = [
  {
    CmpV_ID: 'cv1',
    CmpV_ProjID: 'p1',
    CmpV_FrcodeID: 'fr3',
    CmpV_X: 3,
    CmpV_Y: 1,
    CmpV_Severity: 'critical',
    CmpV_Message: 'Registration desk obstructs exit clearance zone. Exit door within 0.71m statutory clearance of desk corner.',
    CmpV_Resolved: false,
    CmpV_DetectedAt: '2026-08-09T15:30:00Z',
  },
  {
    CmpV_ID: 'cv2',
    CmpV_ProjID: 'p1',
    CmpV_FrcodeID: 'fr2',
    CmpV_X: 8,
    CmpV_Y: 10,
    CmpV_Severity: 'warning',
    CmpV_Message: 'Aisle between Table 3 and Table 4 is 1.05m — below the 1.12m minimum exit access corridor width.',
    CmpV_Resolved: false,
    CmpV_DetectedAt: '2026-08-09T15:32:00Z',
  },
  {
    CmpV_ID: 'cv3',
    CmpV_ProjID: 'p1',
    CmpV_FrcodeID: 'fr6',
    CmpV_X: 10,
    CmpV_Y: 14,
    CmpV_Severity: 'warning',
    CmpV_Message: 'Fire extinguisher coverage gap: rear-right corner is 18m from nearest extinguisher (RIRR outer ceiling: 15m).',
    CmpV_Resolved: false,
    CmpV_DetectedAt: '2026-08-09T15:35:00Z',
  },
];

// Mock Notifications
export const mockNotifications = [
  {
    Notif_ID: 'n1',
    Notif_UserID: 'u1',
    Notif_Type: 'critical',
    Notif_Title: 'Blocked Emergency Exit',
    Notif_Message: 'Tech Summit 2026: Registration desk is blocking exit clearance zone. Immediate action required.',
    Notif_Action: 'View on Map',
    Notif_ActionLink: '/planner/projects/p1/compliance',
    Notif_IsRead: false,
    Notif_CreatedAt: '2026-08-09T15:30:00Z',
  },
  {
    Notif_ID: 'n2',
    Notif_UserID: 'u1',
    Notif_Type: 'warning',
    Notif_Title: 'Aisle Width Violation',
    Notif_Message: 'Tech Summit 2026: Aisle width below 1.2m minimum between Tables 3 and 4.',
    Notif_Action: 'Apply Auto Fix',
    Notif_ActionLink: '/planner/projects/p1/compliance',
    Notif_IsRead: false,
    Notif_CreatedAt: '2026-08-09T15:32:00Z',
  },
  {
    Notif_ID: 'n3',
    Notif_UserID: 'u1',
    Notif_Type: 'info',
    Notif_Title: 'Fire Code Rule Updated',
    Notif_Message: 'RA 9514 § 10.2.1 (Minimum Exit Width) has been updated to v2. Your projects have been re-validated.',
    Notif_Action: 'See Regulation',
    Notif_ActionLink: '/planner/kb/fire-codes',
    Notif_IsRead: true,
    Notif_CreatedAt: '2026-08-08T10:00:00Z',
  },
  {
    Notif_ID: 'n4',
    Notif_UserID: 'u1',
    Notif_Type: 'info',
    Notif_Title: 'Simulation Completed',
    Notif_Message: 'Medical Convention Expo: Flow simulation complete. View heatmap and analytics.',
    Notif_Action: 'View Report',
    Notif_ActionLink: '/planner/projects/p2/heatmap',
    Notif_IsRead: true,
    Notif_CreatedAt: '2026-08-07T16:00:00Z',
  },
];

// Mock System Logs
export const mockSystemLogs = [
  { SysL_ID: 'sl1', SysL_UserID: 'u3', SysL_Severity: 'critical', SysL_Module: 'Auth Service', SysL_Event: 'Multiple failed login attempts detected', SysL_Detail: '15 failed attempts from IP 192.168.1.100 targeting accounts: planner@venflo.com, admin@venflo.com', SysL_IP: '192.168.1.100', SysL_CreatedAt: '2026-08-10T07:55:00Z' },
  { SysL_ID: 'sl2', SysL_UserID: 'u3', SysL_Severity: 'warning', SysL_Module: 'Fire Code Module', SysL_Event: 'Fire code rule version committed', SysL_Detail: 'Rule fr1 (Minimum Exit Width) updated from 0.81m to 0.91m. 4 projects re-validated.', SysL_IP: '10.0.0.45', SysL_CreatedAt: '2026-08-09T14:00:00Z' },
  { SysL_ID: 'sl3', SysL_UserID: 'u1', SysL_Severity: 'info', SysL_Module: 'Manage Accounts', SysL_Event: 'User password changed', SysL_Detail: 'User u1 (planner@venflo.com) changed password successfully.', SysL_IP: '192.168.1.50', SysL_CreatedAt: '2026-08-09T11:30:00Z' },
  { SysL_ID: 'sl4', SysL_UserID: 'u3', SysL_Severity: 'warning', SysL_Module: 'Auth Service', SysL_Event: 'Failed 2FA attempt', SysL_Detail: 'Admin user u3 failed 2FA verification. Code expired.', SysL_IP: '192.168.1.45', SysL_CreatedAt: '2026-08-09T09:15:00Z' },
  { SysL_ID: 'sl5', SysL_UserID: 'u3', SysL_Severity: 'info', SysL_Module: 'Display Management', SysL_Event: 'Asset created', SysL_Detail: 'New asset "Cocktail High Table" (a5) added to Pro library.', SysL_IP: '10.0.0.45', SysL_CreatedAt: '2026-08-08T16:30:00Z' },
  { SysL_ID: 'sl6', SysL_UserID: 'u1', SysL_Severity: 'info', SysL_Module: 'Auth Service', SysL_Event: 'User login', SysL_Detail: 'User u1 logged in successfully from Chrome/Windows.', SysL_IP: '192.168.1.50', SysL_CreatedAt: '2026-08-10T09:30:00Z' },
  { SysL_ID: 'sl7', SysL_UserID: 'u2', SysL_Severity: 'critical', SysL_Module: 'Auth Service', SysL_Event: 'Suspicious login location', SysL_Detail: 'User u2 logged in from unrecognized location (Davao). Previous login: Cebu.', SysL_IP: '203.177.45.100', SysL_CreatedAt: '2026-08-09T20:00:00Z' },
  { SysL_ID: 'sl8', SysL_UserID: 'u3', SysL_Severity: 'info', SysL_Module: 'Fire Code Module', SysL_Event: 'Fire code rollback executed', SysL_Detail: 'Rule fr1 rolled back from v2 to v1. Reverted to 0.81m exit width.', SysL_IP: '10.0.0.45', SysL_CreatedAt: '2026-08-08T11:00:00Z' },
];

// Mock Compliance Checklist
export const mockComplianceChecklist = [
  { stage: 'Pre-Event Planning', completed: true, description: 'Determine event type, expected occupancy, and venue classification.' },
  { stage: 'Floor Plan Submission', completed: true, description: 'Submit scaled floor plan with all assets, exits, and pathways marked.' },
  { stage: 'Fire Safety Systems Review', completed: false, description: 'Verify fire extinguisher coverage, alarm system zones, and sprinkler placement.' },
  { stage: 'Emergency Evacuation Plan', completed: false, description: 'Submit egress routes, assembly points, and evacuation timeline (RSET vs ASET).' },
  { stage: 'Final Sign-Off & Filing', completed: false, description: 'Obtain BFP inspector sign-off. File stamped plans with local fire marshal.' },
];

// Mock KB: Fire Code References (searchable articles)
export const mockFireCodeArticles = [
  { id: 'kb1', chapter: 'Building Design', section: 'RA 9514 RIRR 2019 § 10.2.5.3 para E', title: 'Minimum Exit Width', plainText: 'Door openings in means of egress shall not be less than 710 mm (0.71 m) in clear width measured at 90 degrees open between the face of the door and the stop, and no single leaf shall exceed 1.22 m. General minimum egress width is 915 mm (§10.2.5.2 para F).', compliance: 'mandatory', ruleTag: '710 mm Min / 915 mm Std', isPinned: false },
  { id: 'kb2', chapter: 'Building Design', section: 'RA 9514 RIRR 2019 § 10.2.8.2 para D', title: 'Minimum Aisle Width', plainText: 'Exit access corridors serving 50 or more persons in places of assembly shall not be less than 1.12 meters (1,120 mm) in width (§10.2.8.2 para D). Assembly seating aisles follow §10.2.8.2 para H.2 (760 mm / 915 mm / 1,220 mm).', compliance: 'mandatory', ruleTag: '1.12 m Minimum', isPinned: true },
  { id: 'kb3', chapter: 'Egress', section: 'RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.3 para E.1, E.3', title: 'Exit Doorway & Landing Clearance', plainText: 'Every exit shall provide free and unobstructed egress at all times (Div. 2 para 4 & §10.2.5.2 para H.1), with at least 0.71 m clear width (§10.2.5.3 para E.1) and level doorway landing equal to the widest door leaf (§10.2.5.3 para E.3).', compliance: 'mandatory', ruleTag: '710 mm / Leaf Width', isPinned: false },
  { id: 'kb4', chapter: 'Occupancy', section: 'RA 9514 RIRR 2019 § 10.2.8.1', title: 'Occupant Load Factor — Assembly', plainText: 'For assembly occupancy without fixed seats (concentrated use): net floor area per person is 0.65 sq m (para 1); less concentrated use is 1.40 sq m (para 2); standing/waiting space is 0.28 sq m (para 3).', compliance: 'mandatory', ruleTag: '0.65 sqm/person', isPinned: false },
  { id: 'kb5', chapter: 'Egress', section: 'RA 9514 RIRR 2019 § 10.2.8.2 para E', title: 'Maximum Travel Distance', plainText: 'Total travel distance from any point to reach an exit in a place of assembly shall not exceed 46 meters without an approved, supervised sprinkler system, or 61 meters in areas so protected.', compliance: 'mandatory', ruleTag: '46 m / 61 m Max', isPinned: false },
  { id: 'kb6', chapter: 'Fire Systems', section: 'RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)', title: 'Fire Extinguisher Placement', plainText: 'Portable fire extinguishers in assembly occupancies follow Tables 7–8 (Class A 15/12/10 m; Class B 10 m, higher-rated up to 15 m; Class D 15 m). Ratings and hazard classes require on-site BFP verification.', compliance: 'mandatory', ruleTag: '10–15 m (Tables 7–8)', isPinned: true },
  { id: 'kb7', chapter: 'Building Design', section: 'RA 9514 RIRR 2019 § 10.2.5.2 para I', title: 'Dead-End Corridor Limit', plainText: 'Dead-end pockets, hallways, corridors, passageways, or courts shall not exceed 6.0 meters in depth (§10.2.5.2 para I). Dead-end aisles in places of assembly shall not exceed 6.1 meters (§10.2.8.2 para H.2.d).', compliance: 'mandatory', ruleTag: '6.0 m Max Limit', isPinned: false },
  { id: 'kb8', chapter: 'Egress', section: 'RA 9514 RIRR 2019 § 10.2.8.2 para B & § 10.2.5.2 para G', title: 'Number of Exits', plainText: 'Places of assembly (50+ persons) require at least 2 exits up to 500 occupants, at least 3 exits for 501–1,000 occupants, and at least 4 exits for more than 1,000 occupants.', compliance: 'mandatory', ruleTag: '2 / 3 / 4 Exits', isPinned: false },
  { id: 'kb9', chapter: 'Fire Systems', section: 'RA 9514 RIRR 2019 § 10.2.5.11', title: 'Emergency Lighting', plainText: 'Floors of means of egress shall be illuminated to not less than 10.7 lux (§10.2.5.11 para A.3), maintained for at least 1.5 hours upon failure of normal lighting (para C.2).', compliance: 'mandatory', ruleTag: '10.7 lux · 1.5 hrs', isPinned: false },
  { id: 'kb10', chapter: 'Building Design', section: 'RA 9514 RIRR 2019 § 10.2.5.3 para B', title: 'Exit Door Swing Direction', plainText: 'Doors serving 50 or more persons shall swing in the direction of egress travel (para B.1), leave at least 1/2 required width clear during swing, and project no more than 178 mm when fully open (para B.2).', compliance: 'mandatory', ruleTag: 'Egress Direction', isPinned: false },
];

// Mock Occupancy Load Factors (Quick Reference Table)
export const mockOccupancyFactors = [
  { type: 'Concentrated Assembly (No Fixed Seats)', areaPerPerson: 0.65, exitWidth: 1120, status: 'mandatory' },
  { type: 'Less Concentrated (Conference / Banquet / Exhibit)', areaPerPerson: 1.40, exitWidth: 1120, status: 'mandatory' },
  { type: 'Standing Room / Waiting Space', areaPerPerson: 0.28, exitWidth: 1120, status: 'recommended' },
];

// Mock Compliance Check Detail Items
export const mockComplianceChecks = [
  { id: 'occ-load', label: 'Occupant Load', detail: 'Within RA 9514 limits', status: 'ok' },
  { id: 'egress', label: 'Egress Width', detail: 'Meets minimum clearance', status: 'ok' },
  { id: 'ext-spacing', label: 'Fire Extinguisher Spacing', detail: '1 zone exceeds 15m RIRR ceiling', status: 'warn' },
  { id: 'signage', label: 'Signage & Lighting', detail: 'Awaiting review', status: 'pending' },
];

// Mock Compliance Guideline Stages
export const mockGuidelineStages = [
  {
    id: 's1', stage: 'Pre-Event Planning', description: 'Venue selection, capacity assessment, permit scoping',
    status: 'complete',
    items: [
      { text: 'Confirm venue occupancy classification with local fire marshal', done: true },
      { text: 'Calculate maximum occupant load for each zone', done: true },
    ],
  },
  {
    id: 's2', stage: 'Floor Plan Submission', description: 'Layout drafting, egress mapping, seating arrangement',
    status: 'complete',
    items: [
      { text: 'Map all egress paths and confirm dead-end limits', done: true },
      { text: 'Submit layout with dimensioned seating chart', done: true },
    ],
  },
  {
    id: 's3', stage: 'Fire Safety Systems Review', description: 'Extinguisher placement, alarm coverage, signage',
    status: 'progress',
    items: [
      { text: 'Verify extinguisher travel distance less than or equal to 23m', done: true },
      { text: 'Confirm illuminated exit signage at all doorways', done: false },
      { text: 'Coordinate fire alarm zoning with venue engineer', done: false },
    ],
  },
  {
    id: 's4', stage: 'Emergency Evacuation Plan', description: 'Staff briefing, assembly points, crowd flow simulation',
    status: 'todo',
    items: [
      { text: 'Run crowd flow simulation for peak occupancy', done: false },
      { text: 'Designate and mark outdoor assembly points', done: false },
    ],
  },
  {
    id: 's5', stage: 'Final Sign-Off & Filing', description: 'Fire marshal inspection and permit issuance',
    status: 'todo',
    items: [
      { text: 'Schedule on-site inspection with local fire marshal', done: false },
      { text: 'File signed compliance certificate with permit office', done: false },
    ],
  },
];

// Mock Sessions (devices)
export const mockSessions = [
  { id: 's1', device: 'Chrome on Windows', location: 'Mandaue City, PH', lastActive: 'Active now', isCurrent: true, icon: 'monitor' },
  { id: 's2', device: 'VenFlo Mobile — iOS', location: 'Cebu City, PH', lastActive: 'Last active 2 days ago', isCurrent: false, icon: 'smartphone' },
  { id: 's3', device: 'Safari on macOS', location: 'Manila, PH', lastActive: 'Last active 5 days ago', isCurrent: false, icon: 'monitor' },
];

// Mock Simulation Data (for Premium users, offline fallback)
// Generates plausible deterministic shapes so Simulation + Flow Analytics render
// with real data structures when the backend is unreachable.

function mockHeatmapGrid(gx, gy, hotspots) {
  // Gaussian bumps around hotspot cells → normalized density grid
  const grid = new Array(gx * gy).fill(0);
  hotspots.forEach(({ x, y, strength }) => {
    for (let cy = 0; cy < gy; cy += 1) {
      for (let cx = 0; cx < gx; cx += 1) {
        const d2 = (cx - x) ** 2 + (cy - y) ** 2;
        grid[cy * gx + cx] += strength * Math.exp(-d2 / 8);
      }
    }
  });
  const max = Math.max(...grid);
  return {
    grid: grid.map((v) => Math.round((v / max) * 100) / 100),
    gx,
    gy,
    cell: 1.0,
    max: Math.round(max * 100) / 100,
  };
}

function mockTimesteps(nAgents, frames, gx, gy) {
  // Dots drifting rightward across the room, then thinning out (exit)
  const out = [];
  for (let f = 0; f < frames; f += 1) {
    const frame = [];
    const remaining = Math.max(2, Math.round(nAgents * (1 - f / frames)));
    for (let i = 0; i < remaining; i += 1) {
      const x = Math.min(gx - 1, ((i % 16) + f * 0.8) % gx);
      const y = Math.min(gy - 1, 1 + Math.floor(i / 16) + Math.sin(f * 0.6) * 0.4);
      frame.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    }
    out.push(frame);
  }
  return { frames: out, dt: 0.1, stride: 5 };
}

export const mockSimulationRuns_p1 = [
  { Sim_ID: 'sim1', Proj_ID: 'p1', Sim_EventPhase: 'Event Close', Sim_ZoneDistribution: { food: 10, comfort: 10, exit: 80 }, Sim_SpeedMultiplier: 1.0, Sim_SpawnPoints: [], Sim_RunAt: '2026-08-13T09:30:00Z' },
  { Sim_ID: 'sim2', Proj_ID: 'p1', Sim_EventPhase: 'Keynote Rush', Sim_ZoneDistribution: { food: 30, comfort: 20, exit: 50 }, Sim_SpeedMultiplier: 1.0, Sim_SpawnPoints: [], Sim_RunAt: '2026-08-13T09:12:00Z' },
  { Sim_ID: 'sim3', Proj_ID: 'p1', Sim_EventPhase: 'Lunch Break', Sim_ZoneDistribution: { food: 50, comfort: 30, exit: 20 }, Sim_SpeedMultiplier: 1.0, Sim_SpawnPoints: [], Sim_RunAt: '2026-08-13T08:45:00Z' },
  { Sim_ID: 'sim4', Proj_ID: 'p1', Sim_EventPhase: 'Registration', Sim_ZoneDistribution: { food: 20, comfort: 20, exit: 60 }, Sim_SpeedMultiplier: 1.0, Sim_SpawnPoints: [], Sim_RunAt: '2026-08-13T08:10:00Z' },
];

export const mockFlowAnalytics_p1 = {
  sim1: {
    phase: 'Event Close',
    agentCount: 250,
    report: {
      Far_ID: 'far1', Sim_ID: 'sim1',
      Far_AvgTimeToZone: 42.3, Far_MaxCrowdCount: 85, Far_NearestExitDist: 4.2,
      Far_Rset: 68.4, Far_Aset: 240.0, Far_CrowdReachPercent: 94,
      Far_Bottleneck: { cell: [15.5, 15.5], count: 22, zone: 'exit', step: 410 },
    },
    heatmap: mockHeatmapGrid(20, 15, [
      { x: 15, y: 14, strength: 2.4 },
      { x: 18, y: 7, strength: 1.6 },
      { x: 10, y: 12, strength: 1.1 },
    ]),
    perMinute: [
      { t: 5, active: 235, zones: { food: 66, comfort: 14, registration: 0, stage: 148, exit: 30 } },
      { t: 10, active: 203, zones: { food: 125, comfort: 0, registration: 0, stage: 74, exit: 111 } },
      { t: 15, active: 123, zones: { food: 94, comfort: 0, registration: 0, stage: 29, exit: 92 } },
      { t: 20, active: 54, zones: { food: 41, comfort: 0, registration: 0, stage: 13, exit: 39 } },
      { t: 25, active: 22, zones: { food: 14, comfort: 0, registration: 0, stage: 8, exit: 12 } },
      { t: 30, active: 11, zones: { food: 5, comfort: 0, registration: 0, stage: 6, exit: 4 } },
    ],
    zoneAnchors: {
      food: [5.0, 4.0], comfort: [4.0, 12.8], registration: [4.0, 11.0],
      stage: [15.0, 4.0], exits: [[15.0, 0.0], [20.0, 7.5]],
    },
    timesteps: mockTimesteps(250, 24, 20, 15),
  },
  sim2: {
    phase: 'Keynote Rush',
    agentCount: 250,
    report: {
      Far_ID: 'far2', Sim_ID: 'sim2',
      Far_AvgTimeToZone: 18.7, Far_MaxCrowdCount: 132, Far_NearestExitDist: 4.2,
      Far_Rset: null, Far_Aset: 240.0, Far_CrowdReachPercent: 100,
      Far_Bottleneck: { cell: [14.5, 4.5], count: 41, zone: 'stage', step: 240 },
    },
    heatmap: mockHeatmapGrid(20, 15, [
      { x: 15, y: 4, strength: 3.2 },
      { x: 8, y: 7, strength: 1.2 },
    ]),
    perMinute: [
      { t: 5, active: 250, zones: { food: 40, comfort: 30, registration: 0, stage: 120, exit: 0 } },
      { t: 10, active: 250, zones: { food: 20, comfort: 15, registration: 0, stage: 170, exit: 0 } },
      { t: 15, active: 248, zones: { food: 8, comfort: 6, registration: 0, stage: 190, exit: 0 } },
      { t: 20, active: 246, zones: { food: 2, comfort: 2, registration: 0, stage: 205, exit: 0 } },
    ],
    zoneAnchors: {
      food: [5.0, 4.0], comfort: [4.0, 12.8], registration: [4.0, 11.0],
      stage: [15.0, 4.0], exits: [[15.0, 0.0], [20.0, 7.5]],
    },
    timesteps: mockTimesteps(250, 16, 20, 15),
  },
  sim3: {
    phase: 'Lunch Break',
    agentCount: 250,
    report: {
      Far_ID: 'far3', Sim_ID: 'sim3',
      Far_AvgTimeToZone: 35.2, Far_MaxCrowdCount: 97, Far_NearestExitDist: 4.2,
      Far_Rset: null, Far_Aset: 240.0, Far_CrowdReachPercent: 88,
      Far_Bottleneck: { cell: [5.5, 4.5], count: 26, zone: 'food', step: 320 },
    },
    heatmap: mockHeatmapGrid(20, 15, [
      { x: 5, y: 4, strength: 2.8 },
      { x: 4, y: 12, strength: 1.4 },
    ]),
    perMinute: [
      { t: 5, active: 248, zones: { food: 110, comfort: 40, registration: 0, stage: 0, exit: 10 } },
      { t: 10, active: 240, zones: { food: 130, comfort: 55, registration: 0, stage: 0, exit: 8 } },
      { t: 15, active: 226, zones: { food: 120, comfort: 70, registration: 0, stage: 0, exit: 6 } },
      { t: 20, active: 210, zones: { food: 95, comfort: 85, registration: 0, stage: 0, exit: 4 } },
    ],
    zoneAnchors: {
      food: [5.0, 4.0], comfort: [4.0, 12.8], registration: [4.0, 11.0],
      stage: [15.0, 4.0], exits: [[15.0, 0.0], [20.0, 7.5]],
    },
    timesteps: mockTimesteps(250, 20, 20, 15),
  },
  sim4: {
    phase: 'Registration',
    agentCount: 250,
    report: {
      Far_ID: 'far4', Sim_ID: 'sim4',
      Far_AvgTimeToZone: 24.6, Far_MaxCrowdCount: 64, Far_NearestExitDist: 4.2,
      Far_Rset: null, Far_Aset: 240.0, Far_CrowdReachPercent: 96,
      Far_Bottleneck: { cell: [4.5, 11.5], count: 18, zone: 'registration', step: 200 },
    },
    heatmap: mockHeatmapGrid(20, 15, [
      { x: 4, y: 11, strength: 2.2 },
      { x: 10, y: 14, strength: 1.0 },
    ]),
    perMinute: [
      { t: 5, active: 60, zones: { food: 0, comfort: 0, registration: 45, stage: 0, exit: 0 } },
      { t: 10, active: 120, zones: { food: 0, comfort: 0, registration: 85, stage: 0, exit: 0 } },
      { t: 15, active: 180, zones: { food: 0, comfort: 0, registration: 110, stage: 0, exit: 0 } },
      { t: 20, active: 240, zones: { food: 0, comfort: 0, registration: 130, stage: 0, exit: 0 } },
    ],
    zoneAnchors: {
      food: [5.0, 4.0], comfort: [4.0, 12.8], registration: [4.0, 11.0],
      stage: [15.0, 4.0], exits: [[15.0, 0.0], [20.0, 7.5]],
    },
    timesteps: mockTimesteps(250, 18, 20, 15),
  },
};

// Mock Project Statistics (version history)
export const mockProjectStats_p1 = [
  { version: 1, date: '2026-08-01', layoutAccuracy: 65, safetyCompliance: 70, optimization: 55, changes: 'Initial layout from AI venue capture.' },
  { version: 2, date: '2026-08-05', layoutAccuracy: 72, safetyCompliance: 78, optimization: 62, changes: 'Widened main aisle, repositioned stage 1.5m from walls.' },
  { version: 3, date: '2026-08-09', layoutAccuracy: 78, safetyCompliance: 87, optimization: 72, changes: 'Added fire extinguisher near rear-right, adjusted table spacing.' },
];
