# VenFlo ERD revision

[Open the editable diagram](VenFlo-ERD.drawio) in diagrams.net. **Full ERD** ([SVG](VenFlo-ERD-full.svg)) is the revision of the supplied drawing. It shows all 22 application tables, 238 columns, and 29 foreign keys. **Relationship overview** ([PNG](VenFlo-ERD-overview.png)) keeps all 22 tables and 29 relationships while showing only the primary and foreign key rows.

The revision follows the supplied drawing’s monochrome table blocks, bold headings, underlined primary keys, separate key column, orthogonal connectors, and short relationship verbs. The layout retains its main groups: capture and assets on the left, the User and Project hub in the middle, compliance on the right, and simulation and reporting below. Hover over a field in diagrams.net to see its exact SQL name, type, nullability, default, and foreign-key details where applicable.

## What changed

| Area | Revision |
|---|---|
| Accounts and notifications | `User_FirebaseUID` and `User_Email` are individually unique. Firebase handles credentials; the application database has no `User_Password` column. `Notification.User_ID` is the required recipient FK. Project and run context can appear in `Notif_ActionLink` and `Notif_Meta`. `SystemLog` has two separate nullable user references: actor (`SysLog_Source`) and subject (`SysLog_Subject`). |
| Projects and venues | Removed the proposed `Venue` table and its connectors. `Project` stores `Proj_VenueName` and may reference a reusable `VenueType`. Its `Proj_CustomDimensions` can override the template. `Proj_DeletedAt` records application soft deletion; FK delete actions refer to physical deletion. |
| Capture and assets | `VenueCapture` belongs directly to `Project` and stores the input kind, blueprint draft, and photo calibration details. A capture may have zero photos, including for blueprint input. `AssetPlacement` references both `Project` and `Asset`; both IDs are required. |
| Planning state and version history | Added `ProjectVersion`, `AssistantPlanningSession`, and `UserProjectMute`. `AssistantPlanningSession.Proj_ID` is unique, so each project has zero or one session. A user can mute a given project once. |
| Compliance | Added `FireCodeRuleVersion`, `FireCodeArticle`, `ComplianceGuideline`, and `GuidelineItem`. A violation and an article may reference a rule. A guideline item belongs to a guideline and may reference an article. Rule updates and rule-version updates reference their respective user records. |
| Simulation, reports, and sharing | `FlowAnalyticsReport.Sim_ID` replaces `Sim_Run`. Because `Sim_ID` is not unique, a run can have zero or many analytics reports. `SharedLink` requires a project and can pin one analytics report. `Report.Rprt_SourceRun` is an optional FK to `SimulationRun`; `Rprt_SourceVersion` stores a version number without an FK. The full diagram retains the legacy `SimulationRun.Sim_Hazard` database column. |

`PK` means primary key, `FK` means foreign key, `UQ` means individually unique, `UQ*` marks a component of a composite unique key, and `?` marks a nullable field. The composite unique pairs are `(Proj_ID, ProjV_Version)`, `(Frcode_ID, FrcV_Version)`, and `(User_ID, Proj_ID)` in their respective tables. `FireCodeRule` also has a partial unique index on `(Frcode_Metric, Frcode_OccupancyClass)` for active rows. PostgreSQL treats nulls as distinct for that index.

## Foreign-key reference

Read each row from the referencing record to its parent. The two count columns describe how many records may appear on each side of that specific foreign key. They reflect database constraints; application flows can enforce additional limits.

| Referencing field | Referenced key | Parents per child | Children per parent | On parent delete |
|---|---|---|---|---|
| `Asset.Asset_CreatedBy` | `User.User_ID` | 1 | 0..many | No action |
| `AssetPlacement.Asset_ID` | `Asset.Asset_ID` | 1 | 0..many | Restrict |
| `AssetPlacement.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `AssistantPlanningSession.Proj_ID` | `Project.Proj_ID` | 1 | 0..1 | Cascade |
| `CapturedPhoto.Capture_ID` | `VenueCapture.Capture_ID` | 1 | 0..many | Cascade |
| `ComplianceViolation.Frcode_ID` | `FireCodeRule.Frcode_ID` | 0..1 | 0..many | Set null |
| `ComplianceViolation.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `FireCodeArticle.Frcode_ID` | `FireCodeRule.Frcode_ID` | 0..1 | 0..many | Set null |
| `FireCodeRule.Frcode_UpdatedBy` | `User.User_ID` | 1 | 0..many | No action |
| `FireCodeRuleVersion.Frcode_ID` | `FireCodeRule.Frcode_ID` | 1 | 0..many | Cascade |
| `FireCodeRuleVersion.FrcV_UpdatedBy` | `User.User_ID` | 1 | 0..many | No action |
| `FlowAnalyticsReport.Sim_ID` | `SimulationRun.Sim_ID` | 1 | 0..many | Cascade |
| `GuidelineItem.CmpG_ID` | `ComplianceGuideline.CmpG_ID` | 1 | 0..many | Cascade |
| `GuidelineItem.FrcA_ID` | `FireCodeArticle.FrcA_ID` | 0..1 | 0..many | Set null |
| `Notification.User_ID` | `User.User_ID` | 1 | 0..many | Cascade |
| `Project.Owner_ID` | `User.User_ID` | 1 | 0..many | No action |
| `Project.Vntyp_ID` | `VenueType.Vntyp_ID` | 0..1 | 0..many | Set null |
| `ProjectVersion.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `Report.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `Report.Rprt_SourceRun` | `SimulationRun.Sim_ID` | 0..1 | 0..many | Set null |
| `SharedLink.Far_ID` | `FlowAnalyticsReport.Far_ID` | 0..1 | 0..many | Set null |
| `SharedLink.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `SimulationRun.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `SystemLog.SysLog_Source` | `User.User_ID` | 0..1 | 0..many | Set null |
| `SystemLog.SysLog_Subject` | `User.User_ID` | 0..1 | 0..many | Set null |
| `UserProjectMute.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `UserProjectMute.User_ID` | `User.User_ID` | 1 | 0..many | Cascade |
| `VenueCapture.Proj_ID` | `Project.Proj_ID` | 1 | 0..many | Cascade |
| `VenueType.Vntyp_CreatedBy` | `User.User_ID` | 1 | 0..many | No action |

## Verification and scope

The diagram uses the PostgreSQL catalog from a clean local replay of [migrations 001–030](../../backend/migrations). Application column types, nullability, defaults, foreign keys, uniqueness, and index definitions matched the saved November 4 database catalog. Display names follow the [backend models](../../backend/app/models.py); tooltips give the PostgreSQL identifiers. Migration tracking (`schema_migrations`) and the PostGIS reference table (`spatial_ref_sys`) are outside the application ERD. PostGIS fields on application tables remain visible.
