---
title: "Program Workflow"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Planning/Conception-Initiation Phase — Program Workflow"
source_pages: "38-49"
tags: [venflo, chapter-3, planning-phase, program-workflow, user-flow, event-planner, admin]
summary: "Step-by-step navigation flow through VenFlo for Event Planners (project creation, layout canvas, compliance validation, egress analysis) and Administrators (fire code rule management, user/system administration)."
---

# Program Workflow - Event Planner

%% User & Notification Flow
graph TD
    Start([Start]) --> HasAccount{"Have an Account?"}
    HasAccount -- No --> Register[Register] --> InputInfo[Input Information] --> SignIn[Sign In]
    HasAccount -- Yes --> SignIn

    SignIn --> Dashboard[Dashboard]
    Dashboard --> SeeOverview{"See Overview?"}
    
    %% Overview Flow
    SeeOverview -- No --> DisplayOverview[Display Overview] --> ViewNotif
    SeeOverview -- Yes --> ViewNotif
    
    %% Notification Flow
    ViewNotif{"View Notifications?"} -- Yes --> DisplayNotif[Display Notifications] --> ViewDetailedNotif
    ViewNotif -- No --> ProjectFlowControl
    ViewDetailedNotif{"View Detailed Notification?"} -- Yes --> DisplayDetailedNotif[Display Detailed Notification] --> MarkRead[Mark as Read Messages] --> Reload[Reload] --> ViewNotif
    ViewDetailedNotif -- No --> ViewNotif

    %% Project & Main Trunk Flow Control
    ProjectFlowControl[Internal Logic Trunk] --> ProjectList
    ProjectFlowControl --> ViewFireCode
    ProjectFlowControl --> ProjectSelected
    
    %% Project Management Flow
    ProjectList{"See Project List?"} -- Yes --> DisplayProjList[Display Project List] --> CreateNewProject
    ProjectList -- No --> ViewNotif

    CreateNewProject{"Create New Project?"} -- Yes --> NewProject[New Project] --> InputDetails[Input Details]
    CreateNewProject -- No --> HaveExistingProject
    
    HaveExistingProject{"Have an Existing Project?"} -- Yes --> ProjectList
    HaveExistingProject -- No --> End

    InputDetails --> SnapPhoto[Snap Photo to Generate Layout] --> AutoGenerate[Auto Generate Layout] --> Calibrate[Calibrate Objects Size] --> ConfirmOutput[Confirm Output] --> ProjectSelected

    %% Selected Project Actions Flow
    ProjectSelected{"Project Selected"} -- Yes --> CustomLayoutFlow
    ProjectSelected -- No --> ProjectList

    CustomLayoutFlow{"Use Custom Layout?"} -- Yes --> UseAIGen
    CustomLayoutFlow -- No --> UseAIGen

    UseAIGen{"Use AI-Assisted Generation?"} -- Yes --> AutoSaveCanvas
    UseAIGen -- No --> EditCanvas[Edit Canvas] --> ValidatePath[Validate Path Clearances] --> TraceEgress[Trace Egress Travel Distance] --> AutoSaveCanvas

    AutoSaveCanvas[Auto Save Canvas] --> SimulationDropdown{"Simulation Run Dropdown"}

    %% Simulation Results Flow
    SimulationDropdown -- "Frozen Floor Plan Snapshot" --> ComplianceReadinessPanel
    SimulationDropdown -- "Heatmap Overlay" --> ToggleHeatmap[Toggle Heatmap Overlay] --> DisplayHeatmap[Display Heatmap] --> FlowMetrics
    
    ComplianceReadinessPanel[Z Compliance Readiness Panel] --> ViewStdDetail[View Standard Detail] --> AcknowledgeApply[Acknowledge & Apply]

    DisplayHeatmap --> FlowMetrics[Core Flow Metrics] --> CrowdFlowCharts[Crowd Flow Charts] --> ExportReport[Export Report]

    %% Right-side Regulations Flow
    ViewFireCode{"View Fire Code References?"} -- Yes --> DisplayFireCodeRefs[Display Fire Code References] --> RunCompliance
    ViewFireCode -- No --> ViewNotif

    RunCompliance[Run Compliance Check] --> CreateNewProject

    %% Action Endpoints
    Logout[Logout] --> End
    End([End])

# Program Workflow - System Administrator

graph TD
    Start([Start]) --> Credentials[Input Admin Credentials]
    Credentials --> 2FA[Input 2FA Code]
    2FA --> Login[Login]
    Login --> Dashboard[Admin Dashboard - System Command Center]

    %% 1. Audit & System Logs
    Dashboard --> ViewLogs{"View System Logs?"}
    ViewLogs -- Yes --> DisplayLogs[Display Filterable Audit Trail & Monitor]
    DisplayLogs --> ApplyPreset{"Apply Preset / Set Alert?"}
    
    ApplyPreset -- Yes --> SavePreset[Save Filter Preset & Set Alert Threshold] --> ViewDetails
    ApplyPreset -- No --> ViewDetails{"View Details?"}
    
    ViewDetails -- Yes --> LogModal[Display Log Detail Modal] --> ExportCSV
    ViewDetails -- No --> ExportCSV{"Export CSV?"}
    
    ExportCSV -- Yes --> DoExport[Export CSV File] --> LoopDashboard[Return to Dashboard - Node Z]
    ExportCSV -- No --> LoopDashboard

    %% 2. Account Management
    ViewLogs -- No --> ManageAccounts{"Manage Accounts?"}
    ManageAccounts -- Yes --> DisplayUsers[Display User Directory & Metrics]
    DisplayUsers --> ModifyAccount{"Modify Account?"}
    
    ModifyAccount -- Yes --> BlockUpdate[Block/Unblock Update Database] --> ViewAuditTrail
    ModifyAccount -- No --> ViewAuditTrail{"View Audit Trail?"}
    
    ViewAuditTrail -- Yes --> DisplayAccountAudit[Display Account Audit] --> LoopDashboard
    ViewAuditTrail -- No --> LoopDashboard

    %% 3. Fire Code Rules Management
    ManageAccounts -- No --> ManageFireCode{"Manage Fire Code Rules?"}
    ManageFireCode -- Yes --> DisplayFireCode[Display Fire Code Rules & Safety Metrics]
    DisplayFireCode --> EditParams{"Edit Parameters?"}
    
    EditParams -- Yes --> InputParams[Input New Parameters] --> DiffCommit[Review Changes Diff & Commit Panel]
    DiffCommit --> CommitPropagate{"Commit & Propagate?"}
    
    CommitPropagate -- Yes --> PropagateRules[Propagate Rules] --> LoopDashboard
    CommitPropagate -- No --> Rollback{"Rollback to Previous?"}
    
    Rollback -- Yes --> RevertDB[(Revert Database to Previous Version)] --> LoopDashboard
    Rollback -- No --> LoopDashboard
    
    EditParams -- No --> LoopDashboard

    %% 4. Asset & Venue Management
    ManageFireCode -- No --> ManageAssets{"Manage Display / Assets?"}
    ManageAssets -- Yes --> DisplayAssetMgmt[Display Asset & Venue Management]
    DisplayAssetMgmt --> CreateEditAsset{"Create/Edit Asset?"}
    
    CreateEditAsset -- Yes --> InputAsset[Input Asset Details] --> SaveAsset[(Save Asset)] --> LoopDashboard
    CreateEditAsset -- No --> CreateEditVenue{"Create/Edit Venue?"}
    
    CreateEditVenue -- Yes --> InputVenue[Input Venue Type Details] --> SaveVenue[(Save Venue Type)] --> LoopDashboard
    CreateEditVenue -- No --> LoopDashboard

    %% 5. Admin Settings & System Suite
    ManageAssets -- No --> AdminSettings{"Admin Settings?"}
    AdminSettings -- Yes --> SystemPrefs[Manage System Prefs & Maintenance Suite]
    SystemPrefs --> RunDiagnostics{"Run Diagnostics?"}
    
    RunDiagnostics -- Yes --> EngineHealth[View Engine Health] --> FlushLogs
    RunDiagnostics -- No --> FlushLogs{"Flush System Logs?"}
    
    FlushLogs -- Yes --> TypedConfirm[Input Typed Confirmation] --> ClearLogs[(Clear Logs Database)] --> AdminProfile
    FlushLogs -- No --> AdminProfile{"Admin Profile?"}
    
    AdminSettings -- No --> AdminProfile
    
    AdminProfile -- Yes --> DisplayAdminProfile[Display Admin Profile] --> Logout[Logout]
    AdminProfile -- No --> Logout
    
    LoopDashboard --> Dashboard
    Logout --> End([End])


# Program Workflow

This section highlights the program workflow for the "VenFlo" application. It presents the structured sequence of logical steps and computational transitions that define the process flow within the platform. This serves as a detailed narrative and visual mapping of how spatial configurations, automated asset placements, regulatory compliance checks, and crowd simulations are executed from start to finish. By establishing this logical progression of activities, the workflow clearly identifies task dependencies, database transactions, and error-handling loops. Such detailed system mapping is essential for validating the software architecture, managing 2D coordinate transformations, and ensuring safe, efficient, and compliance-driven floor planning operations within high-density venues. Figure 3.1: Program Workflow(Planners Figure 3.2: Program Workflow(Planners) cont’d Figure 3.3: Program Workflow(Planners) cont Figure 3.4: Program Workflow(Planners) cont’d Figure 3.5: Program Workflow(Planners) cont’ Figure 3.6: Program Workflow(Planners) cont’d

Figures 3.1 to 3.6 illustrate the program workflow for event planners navigating the "VenFlo" platform, which begins with the system verifying whether the user has an existing account. New users are required to register and input their information before proceeding to sign in. Upon authentication, the system checks the user's role, directing administrators to the Admin Dashboard and event planners to the main Dashboard. From this central hub, the user's actions are evaluated sequentially. The planner may opt to see the overview, which triggers the display of overview metrics and prompts the user to either create a new project, view all projects, or display a recent project. If the overview is bypassed, the user may view notifications—displaying detailed messages, marking them as read, and reloading the display notification panel. Alternatively, the user can navigate to the project list to view existing projects, create a new custom layout, or utilize the AI-generated layout tool. Once a new project is created or an existing project is successfully selected, the workflow transitions to the core design workspace. Within the workspace, the system presents a sequence of operational decisions, beginning with the option to edit the layout. If the planner chooses to edit the layout, they are routed to the layout editor. Here, they can configure assets and define specific properties such as asset identity, spatial geometry, behavior rules, and safety-related constraints. After setting these parameters, the user can interact directly with the edit canvas, which features an auto-save function that continuously updates and saves the canvas layout to the database. If the user opts not to edit the layout, they proceed to check constraints. Enabling the real-time auditor within the constraints analysis module triggers a comprehensive safety check. This sequence begins with setting the occupancy classification, computing a safety compliance score, and performing an AI rule lookup.

The system then validates path clearances and traces egress travel distances, compiling these summary findings to export a BFP-compliant audit. Conversely, if the user decides to check the venue flow, they enter the flow analytics module. Planners can toggle the heatmap overlay, evaluate core flow metrics, and generate crowd flow charts before exporting a final simulation report. The final segment of the workflow governs regulations and system configurations. Planners can view Fire Code references and run a compliance check or access compliance guidelines through a readiness panel, acknowledging and applying standard details to their design. The workflow then routes to the settings module, where users can manage their accounts. This includes inputting and updating account details, revoking active login sessions, or changing user passwords. Under the preferences branch, planners can input and update localization and time settings or enable monitoring alerts such as push notifications, email summaries, and compliance criticality warnings. Finally, the user may enter the AI configuration block to adjust the AI engine and system parameters. Saving these updates finalizes the configuration, guiding the execution path to its end. Figure 4.1: Program Workflow(Admin) Figure 4.2: Program Workflow(Admin) Figure 4.3: Program Workflow(Admin) cont’d Figures 4.1 to 4.3 illustrate the detailed program workflow for system administrators navigating the "VenFlo" platform. The execution path begins at the login interface, where the administrator inputs their credentials. To ensure platform security, the system evaluates whether Two-Factor Authentication (2FA) is required. If enabled, the user must input and verify a 2FA code before access is granted. Upon successful authentication, the administrator is routed directly to the Admin Dashboard, which serves as the primary system command center. From this central hub, the administrator's actions are evaluated sequentially through various management and maintenance branches, with completed operations continuously looping back to the dashboard for further actions. The first operational branch evaluates whether the administrator chooses to view system logs. If selected, the system displays a filterable audit trail and monitor. Here, the administrator can apply presets to set alert thresholds, open a detail modal to view specific log entries, or export the raw log data as a CSV file. If the administrator bypasses the logs, the workflow evaluates whether they wish to manage accounts. Accessing this module displays the user directory and metrics, granting the administrator the authority to modify accounts by blocking, unblocking, or reassigning roles, which instantly updates the database. The administrator may also view specific account audit trails to trace user activity before returning to the dashboard.

If the administrator proceeds to manage Fire Code rules, the system displays the active safety metrics and regulations. If the admin chooses to edit these parameters, they input the new values and enter a review panel to observe the changes (diff) before committing. The system then asks to commit and propagate; an affirmative choice propagates the new regulatory rules to the global database, ensuring future layouts are audited against the updated metrics. If an error is detected during review, the admin can opt to execute a database rollback to revert to the previous rule version. Alternatively, the administrator can navigate to the display and assets management branch. In this module, the admin can create or edit specific asset dimensions and venue types, saving these physical templates directly to the global database for planners to use.

The final segments of the workflow govern system maintenance, profile settings, and session termination. If the administrator accesses the admin settings, they are presented with a system preferences and maintenance suite. Within this suite, they can run diagnostics to view engine health, execute a full database backup, or flush the system logs—the latter requiring a typed confirmation to securely clear the logs database before terminating that specific process path. Bypassing system settings allows the admin to view and update their personal admin profile, saving new credentials or details to the database. Finally, if the administrator chooses to log out, the system securely terminates the active session, concluding the execution path at the end node.
