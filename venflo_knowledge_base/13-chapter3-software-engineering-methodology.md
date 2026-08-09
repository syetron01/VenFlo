---
title: "Software Engineering Methodology"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Software Engineering Methodology"
source_pages: "25-35"
tags: [venflo, chapter-3, methodology, agile, sdlc, sprint-plan]
summary: "VenFlo's Agile SDLC approach (Plan-Design-Develop-Test-Deploy-Review) and the full 10-sprint development plan with owners and phase deliverables."
---

# Software Engineering Methodology

The development process for the "VenFlo" application will be based on the Agile methodology due to its iterative and flexible approach, which ensures continuous improvement and frequent delivery of valuable features. In the case of "VenFlo," where event organizers, venue managers, and fire safety inspectors are expected to provide ongoing input, Agile supports a development cycle that adapts quickly to user needs. Agile's emphasis on collaboration, stakeholder feedback, and incremental progress provides a dynamic roadmap for the development process, minimizing the risk of scope creep and ensuring that all stakeholder requirements are addressed systematically. Figure 2: Agile Methodology

The team will utilize the iterative nature of Agile, which will allow for easy tracking of progress and adherence to the project timeline. This method is appropriate for "VenFlo" because the application integrates multiple components, including the heuristic-based spatial optimization engine, the regulatory (RA 9514) compliance logic layer, and the 2D crowd-density heatmap and analytics dashboard. The flexibility of the Agile methodology ensures that each sprint delivers a potentially shippable product increment that can be tested and improved based on feedback from users such as event organizers, venue managers, and fire safety inspectors. This reduces the risk of major revisions at later stages of development and ensures alignment with real-world venue safety and logistics needs.

Planning Phase. The team will gather and document stakeholder input for the "VenFlo" application through surveys, interviews, and consultations with event planners and fire safety inspectors. This process involves identifying the needs and challenges faced in manual event floor planning and fire-code compliance checking to ensure the application is aligned with real-world MICE industry conditions. The team will develop detailed requirement specifications and user stories, which will serve as the foundation for the design and development process.

Design Phase. The team will focus on architecting the overall structure of the "VenFlo" system based on the gathered requirements. This phase includes designing the heuristic constraint engine for automated asset placement, the regulatory logic layer for RA 9514 compliance validation, the 2D density heatmap visualization, and the analytics dashboard. Special attention will be given to designing a user interface that is intuitive and accessible for event planners without requiring specialized fire-safety engineering expertise. The team will produce thorough design documentation to guide implementation.

Development Phase. The team will translate the detailed design documents into actual code, bringing the "VenFlo" application into a working system. This phase involves coding the heuristic-based spatial optimization algorithm, integrating the regulatory compliance logic, implementing the density heatmap and analytics engine, and developing the venue/asset input modules. Rigorous unit testing will ensure that each component functions seamlessly and meets the specified requirements.

Testing Phase. During this phase, all developed components will be integrated, and comprehensive testing procedures will be conducted to verify that the "VenFlo" system operates as intended. This phase encompasses functional testing, performance testing, and usability testing, aimed at identifying and addressing any defects or inconsistencies, including the accuracy of compliance validation and layout optimization. Feedback from initial users, such as event planners and fire safety inspectors, will be collected to identify and address any issues before deployment.

Deployment Phase. The team will proceed to the Deployment Phase, where the completed "VenFlo" application will be deployed to the production environment. This includes configuring server infrastructure, publishing the web-based platform, and conducting initial validation of its core features. Training guides or user instructions may be provided to help event organizers and venue managers understand how to use the application effectively.

Review Phase. The team will enter the review phase to evaluate the performance and gather user feedback regarding the "VenFlo" application. This phase includes actively soliciting user feedback, analyzing usage metrics, and identifying areas for potential enhancement or refinement. Based on this feedback, the team will plan improvements for future versions. All updates and modifications will be recorded as part of the project's documentation and ongoing iteration cycle.

### Agile Sprint Plan

The VenFlo development plan was organized into ten two-week Agile sprints, each broken down by SDLC phase (Plan, Design, Develop, Test, Deploy, Review):

#### Sprint 1 — Project Framing: Chapter I: Introduction (2 weeks)

- **Plan:** Define project idea, rationale, objectives, scope/limitations, flow of the study, and terminology.
- **Design:** Draft the initial system overview and platform direction.
- **Develop:** No development.
- **Test:** No testing.
- **Deploy:** No deployment.
- **Review:** Assess objective clarity, scope boundaries, and alignment with the.

#### Sprint 2 — Project Framing: Chapter II + Software Engineering Methodology through FDD (2 weeks)

- **Plan:** Identify theoretical frameworks, related literature, and related studies to support the study; define the Software Engineering Methodology (Agile) and its phase breakdown.
- **Design:** Structure the comparative matrix against existing tools; draft the Business Model Canvas, Program Workflow, Validation Board, Gantt Chart, and Functional Decomposition Diagram.
- **Develop:** No development.
- **Test:** No testing.
- **Deploy:** No deployment.
- **Review:** Evaluate literature support and competitive differentiation; review completeness of the BMC, validation board findings, Gantt Chart structure, and FDD module breakdown.

#### Sprint 3 — Project Framing: Chapter III: Analysis-Design Phase + Development/ Construction Phase (2 weeks)

- **Plan:** Define system architecture requirements: use case diagram/DFD , UI design, storyboard, ERD, data dictionary, network model/topolo gy.
- **Design:** Finalize the Technology Stack Diagram, Software/Har dware Specifications , Program Specification, and List of Modules.
- **Develop:** No development.
- **Test:** No testing.
- **Deploy:** No deployment.
- **Review:** Confirm technical design is complete and ready to move into actual development. .

#### Sprint 4 — Account and System Settings Management + Admin Foundations (2 weeks)

- **Plan:** Define authenticati on flow, account/pro file settings, preferences, AI solver configuratio n, and the Admin login/rolecheck/panel -load flow.
- **Design:** Design Register/Sign In screens, role-routing logic, Planner account settings, AI Configuration panel, and the Admin side.
- **Develop:** Build Authentication and Access Control for both Planner and Admin, AI Engine & Solver Configuration. Set up shared Firebase Authentication for mobile.
- **Test:** Test registration/ login for both roles, role-routing accuracy, and session handling on web and mobile.
- **Deploy:** Deploy authenticati on, account settings, AI config, and Admin Panel shell to staging.
- **Review:** Review login reliability, role-routing correctness, and Admin Panel access control.

#### Sprint 5 — Project and Layout Lifecycle Management + Admin Account Management (2 weeks)

- **Plan:** Define Dashboard, Notification Center, and Project Operations; define Admin’s View System Logs and Manage Accounts flow.
- **Design:** Design Dashboard overview/statisti cs, notification center, project creation/list/filte r screens; design Admin’s logfetching/filtering screen and user account list with Block/Unblock actions.
- **Develop:** Build Dashboard Overview and Reporting, Notification Center, and Project Operation for Planner; build Admin’s System Activity & Transaction Log fetch/filter, and Manage Accounts. Build shared mobile dashboard/ project list views.
- **Test:** Test dashboard data accuracy, project filter/search, log filtering accuracy, and block/unblock status updates persisting correctly.
- **Deploy:** Deploy dashboard data accuracy, project management, and Admin log/ account modules to staging
- **Review:** Review dashboard usability, project list accuracy, and Admin account management reliability.
#### Sprint 6 — Generative Layout Design Canvas + Admin Asset and Event Type Management (2 weeks)

- **Plan:** Define asset library, asset parameter structure, and canvas interactions; define Admin’s Edit Display flow for managing Assets and Event Types.
- **Design:** Design venue template selection, asset selection screens, dragand-drop canvas with grid alignment; design Admin’s CRUD screens for Assets and Event Types.
- **Develop:** Build Venueand Asset Library, Asset Parameter Definition, Interactive Canvas Controls, and the Heuristic Constraint Solver; build Admin’s CRUD Assetsand Event Types, build mobile heatmap, viewe.r
- **Test:** Test asset placement accuracy, drag-and-drop responsivenes s, and confirm Admincreated/edited assets and event types correctly appear in the Planner's canvas library on both web and mobile.
- **Deploy:** Deploy layout design canvas and Admin asset type management to staging
- **Review:** Screens for Assets and Event Types. Screens for Assets and Event Types.

#### Sprint 7 — Constraint Analysis and Safety Verification + Admin Fire Code Rule Management (2 weeks)

- **Plan:** Define realtime code auditing, RA 9514 validation ruleset, and reporting; define Admin’s Modify Fire Code Rules.
- **Design:** Design compliance engine toggle, violation highlighting, occupant load/egress calculators, compliance log export; design Admin Select Safety Metric.
- **Develop:** Build RealTime Code Auditing, RA 9514 Validation Ruleset, and Reporting Preparation; build Admin’s fire code rule editing; trigger Global Rule Update Across Compliance Engine. Builda mobile compliance report viewer.
- **Test:** Validate compliance calculations against known layouts; test that an Admin’s rule change correctly propagates and updates live validation on web and mobile.
- **Deploy:** Deploy compliance module, reporting export, and Admin rule management to staging.
- **Review:** Review rule accuracy, export quality, and confirm the admin validation pipeline works.

#### Sprint 8 — Flow Analytics and Evacuation Simulation (2 weeks)

- **Plan:** Define crowd density mapping and evacuation modeling requirements.
- **Design:** Design 2D density heatmap overlay, event-profile flow logic, and evacuation visualization; design mobile push notifications and offline blueprint sync.
- **Develop:** Build Crowd Density Mapping and Evacuation Modelingand Bottleneck Analysis; build mobile push notifications and offline blueprint viewing.
- **Test:** Validate heatmap accuracy and evacuation simulation; test offline sync and notification on mobile.
- **Deploy:** Deploy flow analytics, simulation, and mobile offline features to staging.
- **Review:** Review simulation accuracy, bottleneck detection reliability, and mobile notification.

#### Sprint 9 — Regulatory Knowledge Base, Final Integration and Deployment (2 weeks)

- **Plan:** Define Fire Code Library Databaseand Interactive Compliance Guideline; plan full system integration and UAT/defense readiness.
- **Design:** Design a fire code search interface and a compliance guideline catalog with contextual filters; finalize UI consistency across web, mobile, and admin.
- **Develop:** Build the Regulatory Reference Knowledge Base; integrate all modules across web and mobile, including Admin's full action set; debug and refactor based on integration testing.
- **Test:** Conduct full system integration testing across all roles and both platforms; execute User Acceptance Testing (UAT).
- **Deploy:** Launch production version on web and mobile; monitor performanc e.
- **Review:** Conduct final review, approve release, and prepare for defense

#### Sprint 10 — Final System Integration, UAT & Deployment (2 weeks)

- **Plan:** Plan final deployment, defense preparation, and post-release monitoring, including verification that blueprint sharing links function correctly across all shared projects.
- **Design:** Finalize UI consistency across web, mobile, Admin, and the public view-only shared blueprint viewer.
- **Develop:** Integrate all modules across web, mobile, and Admin, including blueprint sharing; debug and refactor based on integration test findings; finalize configuration.
- **Test:** Conduct full system integration testing across all roles and platforms; test blueprint sharing end-toend (link/QR access from an external, nonlogged-in device, passcode enforcement, view-only restriction); execute User Acceptance Testing (UAT).
- **Deploy:** Launch production version on web and mobile; monitor performance, including shared-link access load.
- **Review:** Confirm system-wide stability, approve release, and prepare for defense.

