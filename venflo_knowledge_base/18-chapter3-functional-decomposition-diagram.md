---
title: "Functional Decomposition Diagram"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Planning/Conception-Initiation Phase — Functional Decomposition Diagram"
source_pages: "58-60"
tags: [venflo, chapter-3, planning-phase, functional-decomposition, system-architecture, modules]
summary: "Breakdown of VenFlo's system into its major functional modules: platform administration/workspace organization, and spatial intelligence/simulation/compliance capabilities."
---

graph TD
    VENFLO["VENFLO: AI-Powered Spatial Optimization System"]

    %% 1.0 Account & System Settings
    VENFLO --> M1["1.0 Account & System Settings Management"]
    M1 --> M1_EP["1.1 Event Planner"]
    M1_EP --> M1_EP1["Register"]
    M1_EP --> M1_EP2["Login"]
    M1_EP --> M1_EP3["View Profile Details"]
    M1_EP --> M1_EP4["Update Profile Details"]
    M1_EP --> M1_EP5["Manage Preferences"]
    M1_EP --> M1_EP6["Manage Notifications"]

    M1 --> M1_SA["1.2 System Admin"]
    M1_SA --> M1_SA1["Login"]
    M1_SA --> M1_SA2["Verify Two-Factor Authentication"]
    M1_SA --> M1_SA3["View Admin Profile"]
    M1_SA --> M1_SA4["Update Admin Profile"]
    M1_SA --> M1_SA5["Change Admin Password"]
    M1_SA --> M1_SA6["Manage User Accounts"]
    M1_SA --> M1_SA7["Configure Simulation & Compliance Engine Defaults"]
    M1_SA --> M1_SA8["View Account Audit Trails"]
    M1_SA --> M1_SA9["Monitor Rule Engine Health & Status"]
    M1_SA --> M1_SA10["Revoke Active Sessions"]
    M1_SA --> M1_SA11["Flush System Logs"]
    M1_SA --> M1_SA12["Logout"]

    %% 2.0 Project & Layout Lifecycle
    VENFLO --> M2["2.0 Project & Layout Lifecycle Management"]
    M2 --> M2_EP["2.1 Event Planner"]
    M2_EP --> M2_EP1["View Dashboard Overview"]
    M2_EP --> M2_EP2["Create New Project (Manual, AI-Assisted, Snap-a-Photo)"]
    M2_EP --> M2_EP3["View, Filter, and Search Project List"]
    M2_EP --> M2_EP4["View Project Statistics & Version History"]
    M2_EP --> M2_EP5["Share Project Link & Passcode"]
    M2_EP --> M2_EP6["Generate & Export Project Reports"]

    M2 --> M2_SA["2.2 System Admin"]
    M2_SA --> M2_SA1["View & Filter System Activity Logs"]
    M2_SA --> M2_SA2["Monitor Platform Health"]
    M2_SA --> M2_SA3["Export Raw System Log Data"]

    %% 3.0 Generative Layout Design Canvas
    VENFLO --> M3["3.0 Generative Layout Design Canvas"]
    M3 --> M3_EP["3.1 Event Planner"]
    M3_EP --> M3_EP1["Select Venue Type & Asset Library"]
    M3_EP --> M3_EP2["Drag-and-Drop Asset"]
    M3_EP --> M3_EP3["AI Chat Assistant for Asset Placement"]
    M3_EP --> M3_EP4["Auto-Arrange"]
    M3_EP --> M3_EP5["View Asset Properties"]
    M3_EP --> M3_EP6["Edit Asset Properties"]
    M3_EP --> M3_EP7["Interactive Canvas Controls"]
    M3_EP --> M3_EP8["View Floor Plan"]
    M3_EP --> M3_EP9["Flag On-Site Issue"]

    M3 --> M3_SA["3.2 System Admin"]
    M3_SA --> M3_SA1["Manage Asset Library"]
    M3_SA --> M3_SA2["Manage Venue Type"]

    %% 4.0 Constraint Analysis
    VENFLO --> M4["4.0 Constraint Analysis"]
    M4 --> M4_EP["4.1 Event Planner"]
    M4_EP --> M4_EP1["Run Real-Time Compliance Auditing"]
    M4_EP --> M4_EP2["AI Chatbot for Fire Code Compliance"]
    M4_EP --> M4_EP3["View Violation Markers & Explanations"]
    M4_EP --> M4_EP4["Validate Path Clearances"]
    M4_EP --> M4_EP5["Trace Egress Travel Distances"]
    M4_EP --> M4_EP6["Execute AI 'Auto-Fix' Layout Solver"]
    M4_EP --> M4_EP7["Export Certified BFP-Compliant Audit Report"]

    %% 5.0 Flow Analytics & Simulation
    VENFLO --> M5["5.0 Flow Analytics & Simulation"]
    M5 --> M5_EP["5.1 Event Planner"]
    M5_EP --> M5_EP1["Configure Simulation"]
    M5_EP --> M5_EP2["Crowd Density Heatmap"]
    M5_EP --> M5_EP3["Run Live Simulation"]
    M5_EP --> M5_EP4["Evaluate Core Flow Metrics"]
    M5_EP --> M5_EP5["Generate Crowd Flow Charts"]
    M5_EP --> M5_EP6["Export Flow Analytics Simulation Report"]

    %% 6.0 Regulatory Knowledge Base
    VENFLO --> M6["6.0 Regulatory Knowledge Base"]
    M6 --> M6_EP["6.1 Event Planner"]
    M6_EP --> M6_EP1["Search & Filter Fire Code References"]
    M6_EP --> M6_EP2["Acknowledge and Apply Regulatory Updates"]
    M6_EP --> M6_EP3["View Compliance Guidelines"]

    M6 --> M6_SA["6.2 System Admin"]
    M6_SA --> M6_SA1["Manage Fire Code Rules"]
    M6_SA --> M6_SA2["Execute Database Rule Version Rollback"]
    M6_SA --> M6_SA3["Review Rule Changes & Commit/Propagate Globally"]
    M6_SA --> M6_SA4["Sync Offline Blueprint & Data"]

# Functional Decomposition Diagram

This section presents the functional decomposition diagram, which illustrates the breakdown of various application processes into their respective components for a comprehensive understanding of the application. Figure 5: Functional Decomposition Diagram

Figure 5 illustrates the high-level Functional Decomposition Diagram of the "VenFlo" platform, establishing the overarching architectural blueprint of the application. The system is structurally divided into six primary functional modules: Account & System Settings, Project & Layout Lifecycle, Generative Design Canvas, Constraint Analysis, Flow & Egress Analytics, and the Regulatory Knowledge Base. This top-level decomposition highlights how the platform seamlessly integrates foundational administrative and project management operations with advanced spatial intelligence capabilities. By breaking the system down into these distinct core domains, the diagram provides a comprehensive overview of how user data, AI-driven asset placement, real-time fire safety validation, and dynamic crowd simulations interact within a unified digital environment. This modular approach ensures an organized software development phase, clear role-based access, and the efficient execution of the platform’s safety-compliant event planning objectives. Figure 5.1: Functional Decomposition Diagram cont’d

Figure 5.1 illustrates the first half of the Functional Decomposition Diagram for the "VenFlo" application, focusing primarily on foundational platform administration and workspace organization. This segment is divided into two core modules: Account & System Settings and Project & Layout Lifecycle. The Account & System Settings module governs platform security and user personalization, encompassing sub-features for authentication and access control—including role routing for planners and administrators—alongside profile management, system preferences, and dedicated configurations for the AI heuristic solver. Parallel to this, the Project & Layout Lifecycle module serves as the operational hub for the user. It manages the primary dashboard and reporting metrics, the notification center for tracking active system alerts, and core project operations such as creating, querying, and filtering floor plan files. Together, these modules ensure a secure, structured, and efficiently organized environment before the user engages with the platform's advanced spatial design tools. Figure 5.2: Functional Decomposition Diagram cont’d

Figure 5.2 details the second half of the Functional Decomposition Diagram, mapping the advanced spatial intelligence, simulation, and compliance capabilities of the "VenFlo" platform. This section comprises four major modules: the Generative Design Canvas, Constraint Analysis, Flow & Egress Analytics, and the Regulatory Knowledge Base. The Generative Design Canvas facilitates the physical layout process by managing the venue and asset libraries, defining asset geometric parameters, and utilizing interactive controls to execute generative placements and detect localized bounding collisions. Seamlessly integrated with the canvas is the Constraint Analysis module, which enforces strict adherence to the Philippine Fire Code (RA 9514). It provides real-time code auditing, calculates occupant load factors, validates aisle pathway clearances, and traces exit travel distances, ultimately allowing planners to export certified, compliant blueprints. Furthermore, the Flow & Egress Analytics module enables spatio-temporal evaluations through crowd density heatmapping and agent-based evacuation simulations to calculate RSET versus ASET thresholds. Finally, the Regulatory Knowledge Base provides a centralized, interactive database for querying specific fire code clauses and compliance guidelines, ensuring that all automated rules are grounded in easily accessible legal documentation.
