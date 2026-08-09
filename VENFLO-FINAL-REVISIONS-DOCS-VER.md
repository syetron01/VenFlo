1 

#### **VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING AND LOGISTICS ANALYTICS** 

A Capstone Proposal Presented to the Faculty of the College of Computer Studies, University of Cebu 

In Partial Fulfillment of the Requirements for the degree of Bachelor of Science in Information Technology 

By 

Dariel V. Flores Marc Louise L. Goco Han Song Carl C. Malalay Bryce P. Mendez 

Engr. Joel A. Lasola Adviser 

July 2026 

i 

###### **ACKNOWLEDGEMENT** 

The completion of this research study would not have been possible without the support, guidance, and encouragement of the individuals who contributed to its success. The researchers of VenFlo would like to offer their sincere thanks to all who contributed to this journey. 

First of all, we are deeply thankful to God for giving us wisdom, strength, perseverance, and guidance throughout this study. We are also very thankful to our parents and families for their continuous support, understanding, and encouragement, which urged us on in the face of the difficulties we encountered. 

We express our sincere gratitude to our research adviser, Engr.  Joel A. Lasola, for his valuable guidance, expertise, patience, and constructive feedback throughout the development of this study. His insights and recommendations made a great contribution to the completion and betterment of this research. 

Our professors and instructors also deserve our thanks for giving us the knowledge and guidance to build the academic foundation needed for this undertaking. Their teaching and support have been an important part of our growth as students and researchers. 

We sincerely appreciate all respondents' and participants' time, cooperation, and willingness to share valuable information that is essential to the successful completion of this research study. 

Last but not least, we would like to sincerely thank our classmates, friends, and everyone who encouraged and supported us throughout this journey. Every contribution, big or small, has been meaningful to this study and is greatly appreciated. 

ii 

###### **DEDICATION** 

This study is dedicated to all event organizers, venue managers, safety officers, and planners who continuously strive to create safe, efficient, and well-organized environments for every event. May this research contribute to improving event-planning practices by leveraging intelligent technologies that promote safety, compliance, and operational excellence. 

This work is also dedicated to our parents and families for their continued support, encouragement, and sacrifices for believing in us throughout our academic journey. We are very grateful for their guidance and encouragement, which have been an unfailing source of strength in the face of the challenges we encountered in completing this study. 

Above all, we dedicate this work to God Almighty for granting us wisdom, perseverance, strength, and guidance throughout every stage of this endeavor. His blessings have enabled us to pursue our goals and complete this research. 

Furthermore, this study is dedicated to our professors, instructors, and adviser, Engr. Joel A. Lasola, whose knowledge, guidance, and constructive insights greatly contributed to this project's development. Their dedication to education has inspired us to continue learning and improving as future professionals in the field of technology. 

This research is also dedicated to the respondents and to the people who devoted their time, experiences, and valuable insights to make this research possible. The PIs' participation was important for giving direction and contributing to the success of this work. 

Lastly, this research is dedicated to future researchers, developers, and innovators who seek to explore the potential of artificial intelligence and spatial optimization technologies. May this study serve as a foundation for further advancements and inspire the development of innovative solutions that enhance safety, efficiency, and decision-making in various industries. 

To everyone who believes in the power of technology, research, and innovation to create meaningful change, this work is dedicated. 

iii 

||**TABLE OF**<br>**CONTENTS**||
|---|---|---|
|**ACKNOWLEDG**|**EMENT**|i|
|**DEDICATION**||i|
|||i|
|**TABLE OF CON**|**TENTS**|i<br>i|
|**LIST OF TABLE**|**S**|i<br>v|
|**LIST OF FIGUR**|**ES**|v|
|||i|
|**CHAPTER I**|**INTRODUCTION**|1|
||Rationale of the Study|2|
||Objectives of the Study|4|
||Scope and Limitations of the Study|5|
||Significance of the Study|7|
||Flow of the Study|8|
||Definition of Terms|9|
|**CHAPTER II**|**REVIEW OF RELATED LITERATURE**|1|
|||1|
||Theoretical Background|1|
|||1|
||Related Literature|1|
|||3|
||Related Studies|1|
|||5|
||Comparative Matrix|1|
|||9|
|**CHAPTER III**|**RESEARCH METHODOLOGY**||
|||2|
|||4|
||Software Engineering Methodology|2|



iv 

||4|
|---|---|
|Planning/Conception-Initiation Phase|2|
||6|
|Business Model Canvas|3|
||5|
|Program Workflow|3|
||8|
|Validation Board|5|
||0|
|Gantt Chart/PERT Chart|5|
||1|
|Functional Decomposition Diagram|5|
||8|
|Analysis and Design Phase|6|
||2|
|Use Case Diagram/DFD|6|
||2|
|User Interface Design|6|
||7|
|Storyboard|1|
||1|
||1|
|Database Design|1|
||1|
||8|
|Entity Relationship Diagram|1|
||1|
||9|
|Data Dictionary|1|
||2|
||1|
|Network Design|135|
|Network Model|135|
|Network Topology|136|



v 

|Deployment/Construction/Build Phase|138|
|---|---|
|Technology Stack Diagram|138|
|Software Specification|140|
|Hardware Specification|141|
|Program Specification|142|
|List of Modules|143|
|**REFERENCE**|146|
|**S**||
|**APPENDICES**|150|
|APPENDIX A – Transmittal Letter – Event Planner|150|
|APPENDIX B – Transmittal Letter - Event Attendees|151|
|APPENDIX C – Transmittal Letter – Cebu City Fire Office|152|
|APPENDIX D – Transmittal Letter - Fire Safety Officials|153|
|APPENDIX E – Transmittal Letter - Dean|154|
|APPENDIX F – Research Instrument - Event Planners|155|
|APPENDIX G – Research Instrument - Fire Safety Officials|158|
|APPENDIX H – Research Instrument - Event Attendees|161|
|APPENDIX I – Results & Findings - Event Planners|165|
|APPENDIX J – Results & Findings - Event Attendees|170|
|APPENDIX K – Results & Findings - Fire Safety Officials|177|
|APPENDIX L – Consultation Logs - Adviser|182|
|APPENDIX M – Consultation Logs - Censor|183|
|APPENDIX N – Censor’s Certificate|184|
|APPENDIX O – Grammarly Results - Chapter I and II|185|
|APPENDIX P - Grammarly Results - Chapter III|186|
|**TEAM COMPOSITION**|187|



**LIST OF TABLES** 

vi 

|**Table No.**|**Table Name**|**Page No.**|
|---|---|---|
|1|Comparative Matrix|19|
|2|Comparative Matrix Summary|22|
|3|Agile Sprint Plan|26|
|4|Business Model Canvas|36|
|5|Validation Board|50|
|6|Gantt Chart|52|
|7|User|121|
|8|Project|122|
|9|SharedLink|123|
|10|Asset|124|
|11|AssetPlacement|125|
|12|VenueType|126|
|13|VenueCapture|127|
|14|CapturedPhoto|128|
|15|FireCodeRule|129|
|16|ComplianceViolation|130|
|17|SimulationRun|131|
|18|FlowAnalyticsReport|132|
|19|Notification|133|
|20|SystemLog|134|
|21|Report|135|
|22|Technology Stack|138|
|23|Software Specification|140|
|24|Hardware Specification|141|
|25|List of Modules|142|



#### **LIST OF FIGURES** 

**Figure** 

**Figure Name** 

**Page No.** 

vii 

###### **No.** 

|1|Flow of the Study|8|
|---|---|---|
|2|Agile Methodology|24|
|3|Program Workflow - Event Planners|39|
|4|Program Workflow - System Admin|46|
|5|Functional Decomposition Diagram|58|
|6|Use Case Diagram|63|
|7|User Interface Design - Landing Screen|67|
|8|User Interface Design - Login Screen|68|
|9|User Interface Design - Register Screen|69|
|10|User Interface Design - Overview / Dashboard Screen|70|
|11|User Interface Design - Dashboard - Start New Project Modal<br>Screen|71|
|12|User Interface Design - Upload Venue Images Screen|72|
|13|User Interface Design - Generate Layout Canvas with Chat<br>Assistant Screen|73|
|14|User Interface Design - Review & Confirm Screen|74|
|15|User Interface Design - Project List Screen|75|
|16|User Interface Design - Notifications Screen|76|
|17|User Interface Design - Layout Editor / Canvas Screen|77|
|18|User Interface Design - Constraint Analysis Screen|78|
|19|User Interface Design - Simulation Screen|79|
|20|User Interface Design - Flow Analytics Screen|80|
|21|User Interface Design - Fire Code References Screen|81|
|22|User Interface Design - Compliance Guidelines Screen|82|
|23|User Interface Design - Account Settings Screen|83|
|24|User Interface Design - Preferences Screen|84|
|25|User Interface Design - Simulation & Compliance Engine<br>Configuration Screen|85|
|26|User Interface Design - Project Statistics & Reports Screen|86|
|27|User Interface Design - Admin Dashboard / System Command<br>Center Screen|87|
|28|User Interface Design - System Logs Screen|88|



viii 

|29|User Interface Design - Manage Accounts Screen|89|
|---|---|---|
|30|User Interface Design - Fire Code Rules Management Screen|90|
|31|User Interface Design - Display Management Screen|91|
|32|User Interface Design - Admin Settings / Configuration Suite<br>Screen|92|
|33|User Interface Design - Admin Profile Screen|93|
|34|User Interface Design - Landing Screen (Mobile)|94|
|35|User Interface Design - Login Screen (Mobile)|95|
|36|User Interface Design - Register Screen (Mobile)|96|
|37|User Interface Design - Forget Password Screen (Mobile)|97|
|38|User Interface Design - Dashboard / Project List Screen<br>(Mobile)|98|
|39|User Interface Design - New Project - AI Capture / Manual<br>Setup Modal Screen (Mobile)|99|
|40|User Interface Design - Camera / Upload Venue Corner Images<br>Screen (Mobile)|100|
|41|User Interface Design - Camera Capture Screen (Mobile)|101|
|42|User Interface Design - Generating Layout - Processing State<br>Screen (Mobile)|102|
|43|User Interface Design - Generated Venue Canvas Screen<br>(Mobile)|103|
|44|User Interface Design - Review & Confirm - Project Summary<br>Screen (Mobile)|104|
|45|User Interface Design - Mobile Floor Plan Viewer<br>Screen(Mobile)|105|
|46|User Interface Design - Compliance Report Viewing Screen<br>(Mobile)|106|
|47|User Interface Design - Notifications Screen (Mobile)|107|
|48|User Interface Design - Offline Blueprint Sync Screen(Mobile)|108|
|49|User Interface Design - Regulations Screen (Mobile)|109|



ix 

|50|User Interface Design - Account Settings Screen (Mobile)|110|
|---|---|---|
|51|User Interface Design - Event Planner Storyboard (Web - Free<br>Tier)|111|
|52|User Interface Design - Event Planner Storyboard (Web -<br>Premium Tier)|112|
|53|User Interface Design - Event Planner Storyboard (Mobile -<br>Free Tier)|114|
|54|User Interface Design - Event Planner Storyboard (Mobile -<br>Premium Tier)|115|
|55|User Interface Design - System Admin Storyboard (Web)|117|
|56|Entity Relationship Diagram|119|
|57|VenFlo Network Model|136|
|58|VenFlo Network Topology|137|



1 

#### **CHAPTER I** 

###### **INTRODUCTION** 

Event planning is the foundation of safe public gatherings, but the systems created to support them often miss the realities on the ground. Event planners learn from experience to create complex spatial arrangements in many large-scale venues, often without the help of predictive tools or real-time layout guidance (Sum, 2025). Dynamic conditions are difficult to predict in architecture, often resulting in static designs, slow responses, and spatial hazards left unaddressed (Al-Sadoon et al., 2025). Disjointed planning misallocates resources and makes scaling up event operations increasingly difficult. Conventional floor-planning methods are becoming increasingly unsuitable for the real-time needs of high-density event management. 

This gap becomes particularly apparent when planners ignore spatial issues until an event is already underway. Timely detection of bottlenecks, blocked exits, and non-compliant layouts is rarely achieved by visual inspection alone. Planners can only detect these problems after the opportunity for safe intervention has passed (Al-Sadoon et al., 2025). Many planners still use manual drafting and static floor plan reviews, tools that were not intended to identify the dynamic spatial conflicts that arise in high-density environments. Poor space design that fails to account for actual crowd flow can significantly elevate the risk of physical injuries and hinder evacuations (Liao et al., 2025). If a planning process does not anticipate these problems early, it will always be behind the curve. 

Other fields have already developed tools that could address this problem, but event planning has not yet fully adopted them. Liao et al. (2025) demonstrated that artificial intelligencedriven layout optimization and generative design can automate spatial configurations and support compliance verification in complex environments. In the Philippine context specifically, cost, technical barriers, and a lack of locally adapted solutions remain obstacles to event planners' access to these tools (Sum, 2025). Technological advancements have occurred, but developers have not yet translated these into practical tools for event planners to use on the ground (Al-Sadoon et al., 2025). 

The current planning methods were not designed to meet the demands, and this mismatch is the source of the ongoing gap. Manual floor planning is time-consuming and offers little flexibility once a layout is set, while static architectural models fail to represent how spatial conditions change during an event (Al-Sadoon et al., 2025). Planners have a hard time keeping up with safety standards, such as aisle widths and egress clearances, without automated checking tools. Researchers have demonstrated that a combination of heuristic optimization and Density-aware 

2 

visualization can fill this gap, enabling planners to design and test layouts against real spatial constraints rather than crude approximations (Liao et al., 2025). 

This study introduces VenFlo, a comprehensive venue layout planning system that integrates heuristic optimization, compliance validation, and 2D density heatmap visualization within a single, unified platform. The system streamlines the design process by using camera-based venue scanning to convert physical images into digital floor plans, which can then be automatically populated by an AI-driven chatbot or manually customized via an intuitive drag-and-drop asset interface. By automating asset placement based on specific venue geometry and performing rigorous constraint analysis, the system ensures that every layout adheres to fire safety and spatial compliance standards. Furthermore, VenFlo transcends static design by simulating crowd movement to proactively identify bottlenecks and provide real-time visual density feedback across the floor plan. By combining these advanced functions, VenFlo offers event planners a highly practical tool for making decisions that are both operationally efficient and safety-compliant, contributing a locally relevant solution to the growing field of applied spatial intelligence in event management. 

###### **Rationale of the Study** 

Large-scale event venues pose a global public safety problem due to crowd disasters and evacuation failures. Mass gatherings are, by nature, characterized by high densities of people in closed or semi-enclosed spaces, which make them prone to structural bottlenecks and sudden increases in crowd congestion (Üsten et al., 2023; Helbing & Mukerji, 2012). Research on crowd dynamics and layout design suggests that suboptimal spatial arrangements, such as narrow walkways, complex exit designs, or blocked emergency exits, increase the likelihood of crushing, physical injury, and psychological panic in an emergency (Lügering et al., 2022; Sieben & Postmes, 2025). In addition, static architectural safety assessments and traditional planning metrics often fail to account for changes in egress routes due to temporary furniture, booths, and staging in real-world operations (Toprakli & Satır, 2025; Haghani & Ronchi, 2024). Therefore, venue owners and event managers find it challenging to balance the best use of available space and proactive risk mitigation. In return, traditional design approaches are proven ineffective in high-risk and high-density settings (Üsten et al., 2023; Helbing & Mukerji, 2012). Therefore, it is necessary to study the active role of spatial configurations in crowd behavior and safety to shift from reactive crowd management to proactive prevention at the design stage. 

In the Philippines, safety during large public events is governed by Republic Act No. 9514, the Fire Code of the Philippines, and its Revised Implementing Rules and Regulations (RIRR) 

3 

(Cipriano et al., 2026). The legal framework stipulates strict requirements for assembly spaces, including occupant load limits, minimum aisle and corridor widths, door clearances, and the maximum travel distance to reach emergency exits (Bureau of Fire Protection [BFP], 2008). Layout compliance verification, however, remains largely a manual, reactive process. Inspectors and coordinators use standard drafting tools to check plans sequentially; this is a slow, error-prone process that cannot simulate real-time crowd behavior or complex asset placement (Zhang, 2022; Toprakli & Satır, 2025). Manual asset placement alone cannot guarantee regulatory compliance; thus, optimal layout configuration and safety validation must be incorporated into a single design process (Adrian et al., 2020). It is important to research this area to know how to verify these strict regulatory boundaries programmatically and to make compliance inspections easier. 

The operational pressure is particularly acute in Cebu, a major regional hub for business exhibitions, conventions, and MICE (Meetings, Incentives, Conferences, and Exhibitions) events in the Philippines. Capacity at local venues is growing rapidly, forcing coordinators to constantly redesign multi-purpose layouts to accommodate different event profiles, from high-movement conventions to structured-density gala ceremonies (SunStar Cebu, 2023; Philippine Information Agency [PIA], 2026). The planners are often under high stress, as they must manually compute coordinates to optimize space while meeting required safety clearances, all under tight setup deadlines and rapid event turnovers (PIA, 2026; SunStar Cebu, 2023). According to SunStar Cebu (2023), the regional event industry is very punctual. Plans are reviewed but remain static, lacking dynamic safety verification. This puts the event at risk for regulatory issues and physical modifications in the later stages. It is crucial to investigate these localized, high-turnover venue challenges to develop spatial planning methods that reconcile Cebu's rapid commercial growth with rigorous public safety. 

Although there is existing research on generative floor plan modeling (Wang & Pajarola, 2026) and retrospective evacuation modeling (Toprakli & Satır, 2025), a major research gap remains in combining automated asset placement with real-time, regulatory-compliant validation. Existing event planning tools are primarily focused on aesthetic rendering or manual drag-and-drop operations, which force planners to use trial-and-error design methods and prevent them from programmatically verifying safety parameters. There is also no lightweight, web-accessible solution for validating temporary floor plan layouts against the statutory requirements of the Philippine Fire Code (RA 9514). So, there is an open gap in translating localized legal-compliance boundaries into active computational constraints that prevent hazards before the physical setup starts. This research is required to address this gap and identify the exact requirements for a unified 

4 

digital workflow that integrates automated spatial optimization with real-time compliance validation. 

As an information technology research team, we are uniquely positioned to tackle this interdisciplinary problem. The fire safety inspectors and event managers have domain expertise but lack the computational frameworks needed to automate and evaluate complex layouts dynamically. We are experts in software engineering, database design, and algorithmic optimization, which allows us to transform static regulatory texts into active computational boundaries. This will allow us to build an efficient, interactive solution that reduces manual coordinate planning and mathematically proves the layout's structural integrity through logic and automated rule-checking. This technical expertise enables the research team to effectively bridge the gap between statutory code compliance and practical event operations. 

Ultimately, the practical benefits of this study to all stakeholders in the event management ecosystem are substantial. This research provides a proactive approach for event organizers and venue managers to avoid delays in layout rejection, reduce the mental burden of manual planning, and ensure smooth venue transitions. The study will serve as a basis for regulatory agencies, such as the Bureau of Fire Protection, to digitize and streamline the safety verification process for Fire Safety Inspection Certificate (FSIC) audits, thereby reducing administrative backlogs. This research mitigates the risks of overcrowding, bottlenecks, and physical injury to the general public, providing peace of mind during mass gatherings. This work transforms conventional floor planning into a proactive, predictive, and safe digital workflow (Madhumitha et al., 2026; Weber et al., 2022), with the algorithmic approach framed as a first-stage assistive support tool for layout ideation (Shneiderman, 2022; Chang et al., 2021). 

###### **Objectives of the Study** 

This study aims to develop VenFlo, a spatial optimization and regulatory compliance platform designed to assist event planners and venue managers with AI-powered asset placement, real-time fire safety validation, 2D density heatmaps, and proactive logistical analytics. 

To achieve this study, the specific objectives are the following: 

1. To gather and analyze data from fire safety inspectors, event planners, and attendees to establish standardized spatial constraints and human movement parameters; 

2. To develop an image-processing module capable of scanning venue photos to generate digital floor plan geometries automatically; 

5 

3. To design and develop an AI chatbot to automatically place furniture and equipment into the digital floor plan and an interactive drag-and-drop workspace; 

4. To implement a safety engine that performs constraint analysis, flow analytics, and crowd simulations on the layouts to visualize movement bottlenecks and identify fire code (RA 9514) violations; 

5. To evaluate the system’s performance in terms of layout accuracy and safety compliance through technical testing and user usability assessments. 

###### **Scope and Limitations** 

The study centers on the design, construction, and testing of the “VenFlo” platform, a tool used for event space planning. VenFlo uses AI to help create venue layouts, working with geometric data and a set of rules to find the best arrangements. It shows users simple 2D maps and heatmaps to spot busy areas and help keep things safe. By considering the number of people and the required equipment, the research intends to develop layouts that work well, especially when many people are present (Sum, 2025) This study is scoped specifically to MICE (Meetings, Incentives, Conferences, and Exhibitions) events, such as conferences and trade exhibition **s** , given their highdensity, high-movement crowd patterns and the layout complexity of booth/table configurations. Other event types, including weddings, banquets, concerts, and large-scale public assemblies, fall outside the scope of this study, as they involve different occupancy dynamics and are not addressed by VenFlo's current layout and simulation models. 

In addition to automatically generating layouts, this study examines the addition of rules to check compliance with fire safety standards. This part makes sure that aisles are wide enough and emergency exits are clear during planning. The platform will be tested using measures such as safety checks, accuracy, layout realism, and speed in computer tests (Al-Sadoon et al., 2025). 

The study is limited to how this system works in real life. The biggest one is that it needs good, up-to-date building data, which might not show sudden changes in a building during an emergency. Furthermore, while artificial intelligence can quickly produce many design variations, it lacks the implicit knowledge and intuitive skills of experienced practitioners. As a result, VenFlo functions best as a decision-support system for initial planning rather than as a substitute for human expertise (Adeleye, 2024). 

The study also used general crowd data, which does not always match how real people act or what different groups need when moving around. Additionally, because computer models drove the primary research, it is hard to say for sure how VenFlo would perform in a real event or over many months (Jain et al., 2025). 

6 

VenFlo is designed and evaluated only for enclosed indoor environments. Its layout generation, crowd simulations, and fire safety rule validation are therefore limited to venues such as halls, conference rooms, and covered arenas. The platform does not account for outdoor conditions, including weather, variable lighting, open airflow, or irregular terrain, all of which can influence crowd distribution, evacuation behavior, and the effectiveness of safety measures. Consequently, the findings and layouts generated by VenFlo should not be directly applied to outdoor or semi-open venues without additional environmental modeling and field validation (Nguyen, 2026). 

Because this study is scoped to MICE conferences and trade exhibitions, VenFlo's layout generation, compliance validation, and the crowd simulation's movement parameters are specifically calibrated using localized behavioral data gathered from the study's Event Attendees Survey, limiting the simulation's baseline behaviors to the demographics and dynamics captured within the local MICE event context. The platform's applicability to other event formats, such as weddings, banquets, concerts, or large-scale public assemblies, has not been evaluated in this study, as these events involve different occupancy classifications, seating arrangements, and crowd behaviors that fall outside VenFlo's current scope. Extending the platform to these event types would require additional model calibration and validation in future work. 

VenFlo's mobile application is limited to viewing and light annotation of event layouts, compliance reports, and Flow Analytics visualizations. Full layout editing, asset placement, and live crowd simulation are only available on the web platform. This design choice reflects the greater precision and screen real estate required for spatial layout work, but it means mobile users cannot generate or modify layouts directly from their devices. 

VenFlo's four-corner venue capture feature is further scoped to simple, single-room, rectangular or near-rectangular venue layouts. This feature is intended for smaller function rooms and similar enclosed spaces where a planner can reasonably photograph all four corners from within the room. Larger or more complex MICE venues, such as full-scale convention halls or exhibition centers with irregular shapes, movable partitions, or structural columns, fall outside the reliable operating range of this capture method, as camera-based estimation cannot maintain sufficient measurement accuracy at that scale. For such venues, VenFlo instead relies on admin-managed venue type templates. In this venue, structural data is entered once by venue staff or system admin, based on existing architectural floor plans, and reused across multiple projects rather than reestimated from photographs for every event. 

VenFlo represents a major improvement in event safety through data-driven spatial planning. The way it combines automated suggestions with careful safety rules means event 

7 

Organizers have another tool to help set up spaces that work well and keep people safe. The goal of this research is to ensure that simulated design principles work well in real-world event management practices. 

###### **Significance of the Study** 

The study brings multiple benefits to various stakeholders involved in or affected by the development and implementation of VenFlo. 

**Event Planners.** Professional coordinators benefit from reduced operational workload and increased efficiency. By automating routine actions such as checking sizes, inspecting layouts, and calculating the coordinates of safe assets, the system reduces the mental stress planners endure. As a result, they will be able to concentrate more on creative aspects rather than technical ones before setup begins. 

**Regulatory Authorities.** Government officials, the Bureau of Fire Protection, and safety inspectors will benefit from a unified, data-driven platform for fast safety verification. The system automatically validates layouts against fire code requirements in real time, removing the need for manual, line-by-line compliance review. Enforcement staff are also provided with two-dimensional visualization tools that operate with user-friendly interfaces and compliance validation modules to help them assess crowd behavior and emergency exit accessibility. 

**Event Attendees** . Attendees are the primary beneficiaries of this research and will benefit from improved physical safety and a more finely tuned environment. By integrating predictive crowd flow modeling and optimized exit configurations into the layout design, the system minimizes travel distance and time during emergencies. This effectively decreases the risk of serious injury, psychological panic, or casualties during high-density mass gatherings. 

**The researchers.** The researchers involved in the development of VenFlo will acquire essential skills to integrate generative design with heuristic engines and agent-based modeling systems into a single operational system. The research demonstrates that architects can achieve equilibrium between their intricate design elements and the unyielding building codes through this method. 

**The future researchers.** Researchers and developers in the fields of architectural safety and automated spatial computing will benefit from the methodologies and insights developed in this study. It will encourage further innovation in the design of integrated tools for automated asset layout generation, regulatory fire safety validation, and real-time crowd density monitoring. 

8 

###### **Flow of the Study** 

The diagram below illustrates the study's functional framework through an input-processoutput (IPO) model. The procedure involves capturing venue imagery and regulatory safety data, which are then processed using computer vision and heuristic optimization algorithms to ensure compliance with fire codes and efficient crowd flow, ultimately resulting in a safety-optimized event floor plan. 

|**INPUT**|**PROCESS**|**OUTPUT**|
|---|---|---|
|• Information on fire<br>safety regulations and<br>egress standards<br>• Operational data<br>from event planners.<br>• Attendee movement<br>patterns and<br>behavioral data.<br>• Venue imagery and<br>physical dimensions<br>for digital scanning.|• Computer Vision &<br>Image-to-Geometry<br>Mapping<br>• Heuristic Asset<br>Coordination<br>• Regulatory Rule<br>Mapping (RA 9514<br>Logic)<br>• Agent-Based Crowd<br>Simulation (ABM)<br>• Spatio-temporal Data<br>Visualization (Heat<br>Mapping)|VenFlo: An AI-<br>Powered Spatial<br>Optimization and<br>Regulatory<br>Compliance Engine<br>for Event Floor<br>Planning and<br>Logistics<br>Analytics**.**|



###### Figure 1: **<u>Flow of the Study</u>** 

Figure 1 illustrates the conceptual framework of the VenFlo study, employing an Agile methodology within an Input-Process-Output (IPO) model. This structure ensures that the system's architecture is grounded in empirical data and refined through iterative development cycles. 

The input phase gathers the essential data required to build the venue environment. This includes fire safety and egress standards, operational insights from event planners, and attendee movement patterns collected through surveys. Furthermore, physical venue imagery and spatial dimensions are captured to provide the raw material for the platform's digital scanning and digitization capabilities. 

The Process block defines the system's computational engine, where raw data is transformed into actionable spatial intelligence. This begins with computer vision and image-togeometry mapping to digitize physical venue scans into a 2D workspace. Within this environment, 

9 

Heuristic Asset Coordination mathematically calculates the optimal coordinates for equipment placement, while Regulatory Rule Mapping performs real-time validation against the Fire Code of the Philippines. To assess the safety and efficiency of the layout, the system employs Agent-Based Crowd Simulation (ABM) to model pedestrian flow, which is then rendered via spatio-temporal data visualization to produce predictive heatmaps of crowd density. 

The output of this study is VenFlo, an AI-powered spatial optimization and regulatory compliance engine for event floor planning and logistics analytics. The resulting platform provides event organizers with an intelligent workspace that automates layout generation, ensures strict adherence to safety protocols, and offers predictive insights into crowd safety and movement. 

###### **Definition of Terms** 

This section contains the specific meaning of the following terms concerning the context used to clarify the study. 

**Agent-Based Modeling (ABM)** . It refers to the simulation paradigm used in the system to model individual attendee movements and predict evacuation flows and congestion points within a virtual venue layout. 

**Aisle Width Standards** . It refers to the minimum spacing criteria that the system's logic layer programmatically enforces to comply with national fire safety codes and ensure unobstructed pedestrian movement. 

**Artificial Intelligence (AI)** . It refers to the machine learning algorithms built into the system's backend that automatically generate first drafts of floor plans and analyze attendee volume using past data. 

**Asset Coordinates.** It refers to the exact two-dimensional coordinates calculated by the system's optimization engine to automatically position furniture, booths, and stages within a venue's geometric bounds. 

**Available Safe Egress Time (ASET)** . It refers to the time from fire detection to the calculated point at which the environment becomes untenable and is a safety threshold used in the platform's simulation validation. 

**Density Heatmaps** . It refers to the 2D visual overlays generated by the system to project localized crowd concentrations and high-risk congestion zones directly onto the digital floor plan. 

**Emergency Exit Clearance** . It refers to the spatial clearance around egress doors that the system's regulatory logic layer programmatically maintains to ensure unobstructed pathways for emergency evacuations. 

10 

**Generative Design (GD)** . It refers to the algorithmic approach implemented in the system for rapidly prototyping and evaluating multiple spatial configurations based on user-defined constraints and safety parameters. 

**Heuristic Constraint Engine** . It refers to the backend computational solver that evaluates spatial rules and constraints to automate asset placement while maximizing space utilization. 

**Logistical Hotspots** . It refers to the areas within the event floor plan that the system identifies as highly prone to congestion, bottlenecking, or pedestrian friction during peak hours. 

**Occupant Load Factor** . It refers to the regulatory ratio used by the system to compute the maximum allowable capacity of a venue based on its net floor area and classification under Republic Act No. 9514. 

**Regulatory Logic Layer** . It refers to the rule-checking module in the application that programmatically checks floor plans against local fire safety regulations (RA 9514) to identify spatial violations. 

**Required Safe Egress Time (RSET)** . It refers to the total time required for all occupants to safely evacuate a venue, calculated during simulation trials to assess the safety rating of a given floor layout. 

**Space Syntax** . It refers to the topological network analysis method used by the system to calculate the degree of integration of spatial nodes and predict natural pedestrian flows. 

**Spatial Optimization** . It refers to the programmatic process of arranging assets to maximize usable space while strictly adhering to safety, structural, and regulatory constraints. 

**Structured-Density Requirements** . It refers to the layout rules the system applies to formal events with static seating configurations (such as banquets or gala balls) to maintain safety clearances. 

**Unlimited-Flow Dynamics** . It refers to the layout patterns generated by the system for high-movement events (such as exhibitions or trade shows) to minimize pedestrian friction and prevent bottlenecks. 

**VenFlo** . It refers to the web-based, AI-powered spatial optimization and regulatory compliance platform designed in this study for automated floor planning and egress analytics. 

11 

#### **CHAPTER II** 

###### **REVIEW OF RELATED LITERATURE AND STUDIES** 

This chapter delves into the related literature and studies, drawing on the researchers' careful, in-depth research. The study's framework comprises the main focus of the research described in the thesis. This review establishes a foundation for our research on how our approach contributes to the existing methodologies of previous studies. 

###### **Theoretical Background** 

This study is anchored in Rule-Based System Theory, formulated by Allen Newell and Herbert Simon in 1972 to explain how complex problem-solving and automated decision-making can be structured through logical "if-then" constraints. The theory posits that two primary mechanisms—explicit logical rule evaluation and constraint satisfaction—directly influence how domain knowledge is programmatically audited. Explicit logical rule evaluation refers to the degree to which a system can evaluate data against structured parameters to ensure deterministic, explainable outcomes. At the same time, constraint satisfaction pertains to the degree to which a system can resolve variables within predefined spatial or mathematical boundaries. In the context of "VenFlo", this model provides insight into how the platform evaluates digital venue layouts by assessing their ability to support crucial safety tasks such as aisle-clearance width auditing, occupant load calculation, and travel-distance validation. Newell and Simon (1972) assert that technologies designed around structured, deterministic rules are more likely to deliver repeatable, legally defensible solutions than those based on unstructured models. For "VenFlo", these programmatic regulations shape how event planners integrate safety parameters into their earlystage layout workflows, particularly those operating under tight setup deadlines and rapid event turnovers. 

Supporting Rule-Based System Theory, Space Syntax Theory, developed by Bill Hillier and Julienne Hanson in 1984, explains how the structural configuration of built environments naturally shapes human navigation and spatial integration. Space Syntax posits that an individual's movement pattern through a built environment is influenced by three primary topological attributes: integration, choice, and connectivity. In relation to "VenFlo", the system's ability to predict passive crowd distribution is positively influenced by a space's ease of architectural access (integration), the likelihood that a specific walkway will be selected (choice), and the immediate visibility of safety features such as emergency exits (connectivity). Space Syntax adds an architectural and structural layer to Rule-Based System Theory by considering how the collective arrangement of walls and partitions, rather than just isolated safety clearances, influences crowd movement. 

12 

Particularly in complex indoor layouts where partition walls can create spatial blind spots, Space Syntax helps explain how "VenFlo" can identify bottleneck vulnerabilities when key furniture and booth configurations are modeled and analyzed programmatically. 

Another theory that supports Rule-Based System Theory and Space Syntax Theory is the Social Force Model (SFM) of pedestrian dynamics, formulated by Dirk Helbing and Péter Molnár in 1995, which explains how individual pedestrian trajectories are guided and resolved across a physical space. SFM identifies five key driving forces that influence the velocity and rate of pedestrian movement: motive force, obstacle repulsion, pedestrian repulsion, boundary friction, and target direction. For "VenFlo", motive force is demonstrated through simulated attendees navigating towards target egress points during evacuations. Obstacle repulsion is achieved by maintaining clear-width margins around static physical boundaries such as tables, stages, and booths. Pedestrian repulsion allows agent-based models to simulate realistic social distances between individuals, and boundary friction reduces walking speeds when traversing narrow, crowded corridors. As planners observe simulated attendees gaining smooth transit or encountering high-friction structural bottlenecks, their ability to proactively redesign safer pathways increases. Thus, the Social Force Model complements Rule-Based System Theory and Space Syntax Theory by explaining how crowd flow behaves dynamically through physical simulation and behavioral modeling. 

These theories underpin the foundational principles of "VenFlo", shaping the development of its features and its intended impact. Rule-Based System Theory (Newell & Simon, 1972) ensures that the platform prioritizes deterministic code auditing and clear parameter validation, maximizing safety, reliability, and user trust in legal compliance. Space Syntax Theory (Hillier & Hanson, 1984) strengthens this foundation by addressing spatial networks and topological properties that influence passive crowd routing. Finally, the Social Force Model (Helbing & Molnár, 1995) provides guidance for how "VenFlo" can successfully simulate, analyze, and optimize dynamic pedestrian evacuations within a high-density venue. By integrating these theories into its framework, "VenFlo" aims to become a planner-centered digital solution that is not only computationally optimized and accessible but also highly safety-compliant within high-density, high-turnover event management contexts. 

###### **Review of Related Literature** 

The management of large-scale mass gatherings presents complex logistical and safety challenges that conventional manual planning methods cannot address effectively. Sum (2025) observes that as music festivals and sporting events increase in both frequency and scale, enhanced 

13 

emergency preparedness is essential to prevent incidents such as crowd crushes. Li et al. (2019) argue that traditional architectural approaches, which emphasize aesthetics and prescriptive compliance, often lead to inefficient traffic flow and conflicting movement paths in complex building environments. Reliance on static blueprints perpetuates a gap between idealized safety designs and the dynamic, unpredictable realities of human movement during crises. Consequently, recent research advocates a shift toward spatial intelligence systems that proactively mitigate risks through data-driven optimization. 

Given these challenges, the industry requires dynamic building models that can adapt to evolving environmental hazards. Al-Sadoon et al. (2025) highlight that most current Building Information Modeling (BIM) tools are static, representing facilities in an idealized, unchanging state. This absence of temporal awareness prevents simulations from accounting for real-time status transitions, such as fire door activation or the collapse of temporary structures. As a result, stakeholders are often unable to assess the immediate impact of structural changes on the efficiency of crowd evacuation. Ontological multi-model frameworks, which enable real-time interoperability between building data and simulation modules, offer a promising solution. 

Addressing these structural requirements, architectural design is increasingly altered by the uptake of generative artificial intelligence (GenAI). Jain et al. (2025) report that traditional manual floor planning is labor-intensive and error-prone, with issues such as incorrect utility pathway placement or improper door swing angles. Such inefficiencies impede architects' ability to deliver real-time customization that meets both user-specific needs and safety requirements. The utilization of Generative Adversarial Networks (GANs) and Vision Transformers facilitates automated layout generation while preserving structural integrity. Nevertheless, Li et al. (2023) identify a persistent challenge in multi-objective optimization, as current models often struggle to balance functional efficiency with compliance with legal safety standards. 

Furthermore, the complexity of modern architectural projects requires AI tools that move beyond rigid, multi-step design pipelines. As demonstrated by Wang and Pajarola (2026), existing methods often limit model flexibility by imposing predefined solution paths that lead to unreasonable design outputs. This lack of versatility makes it difficult for AI to match the adaptive workflows of human designers who must consider diverse topological and geometric constraints. The introduction of controllable end-to-end diffusion models allows for layouts to be learned directly from data, capturing a wider range of solution paths. By removing restrictions on the generative process, designers can produce high-quality floor plans that are both diverse and topologically consistent. 

14 

Ensuring attendee safety within generated layouts relies on the precise calculation of crowd movement using advanced simulation techniques. Sum (2025) emphasizes that determining the Required Safe Egress Time (RSET) is crucial for evaluating whether an environment permits safe evacuation before conditions deteriorate. Traditional flow-based fire engineering methodologies often neglect individual behaviors and interactions, leading to an underestimation of evacuation times in high-density contexts. Agent-based modeling tools, such as Pathfinder, offer a more accurate representation by enabling each agent to make decisions based on its immediate environment. This detailed approach reveals potential bottlenecks and congestion zones that simpler models may overlook. 

Complementing these findings, the physical configuration of exits has been identified as a critical determinant of evacuation performance. Sum (2025) established that while widening exits generally improves flow, the relationship between exit width and egress time is non-linear and subject to diminishing returns. The consequence of improper exit placement is the formation of dangerous bottlenecks that can escalate into mass casualty events during a panic. Research indicates that an optimal gap length of approximately 1.4 meters for clustered exits allows them to function collectively like a single large opening. This specific configuration maximizes flow efficiency without creating the singular points of failure common in standard 2-meter to 10-meter clustering ranges. 

In addition to physical design, integrating quantitative analysis of pedestrian flow during the layout phase is essential for enhancing operational efficiency. Li et al. (2019) show that combining space syntax theory with pathfinding algorithms can reduce total weighted path lengths by approximately 22% compared to traditional schemes. Poor circulation in buildings such as courtrooms or transport hubs results in spatial inefficiency and reduced transportation capacity. By maximizing total spatial integration and minimizing total entropy, designers can arrange functional groups to optimize common reachability. This data-driven optimization approach supersedes reliance on human intuition, thereby improving building management. 

Beyond this, real-time situational awareness is bolstered by advanced computer vision and monitoring techniques. Madhumitha et al. (2026) point out that existing safety systems often rely on 2D dashboards that suffer from poor scalability and slow congestion detection. This dependency limits event managers' ability to intervene proactively before a crowd buildup becomes hazardous. The proposed framework, Divya Drishti, utilizes agentic AI and 3D spatial interfaces to enable immersive visualization and proactive forecasting. By bridging predictive behavior analytics with location-specific interventions, organizers can manage logistical hotspots seconds before they escalate into emergencies. 

15 

Similarly, deep learning models have achieved high accuracy in interpreting complex feature patterns for density monitoring. According to Mansouri et al. (2025), integrating Deep Convolutional Neural Networks (DCNN) with Convolutional Long Short-Term Memory (ConvLSTM) enables precise recognition of varying crowd densities in smart cities. Many existing monitoring approaches struggle with occlusions and varying environmental conditions, resulting in inaccurate real-time predictions. The DCNNCDM-IUP technique addresses these challenges by achieving a superior classification accuracy of 98.40% through enhanced feature extraction. Such precision is vital for resource allocation and ensuring that emergency response teams have accurate data during mass gatherings. 

In contrast to these sophisticated monitoring and design tools, the industry still lacks a unified platform that integrates these fragmented components. While Paudel et al. (2024) show that graph neural networks can accurately classify room categories by capturing relational spatial biases, these semantic insights are rarely linked to real-time safety validation engines. The absence of a consolidated system means that event planners must rely on separate tools for layout creation, flow simulation, and regulatory check-ins. VenFlo addresses this significant gap by integrating heuristicdriven optimization with a regulatory logic layer grounded in international fire safety standards. This integration ensures that every floor plan is pre-validated for safety and logistical compliance before the first attendee enters the venue. 

Building on this, the collective literature underscores that operational efficiency and attendee well-being can only be prioritized simultaneously through an integrated design approach. Jain et al. (2025) and Wang and Pajarola (2026) both acknowledge that automated asset placement alone does not ensure safety without a single, unified design process. By consolidating heuristic engines, real-time 3D density mapping, and dynamic building data, the VenFlo system provides the necessary infrastructure for proactive event management. This synthesis of generative AI and quantitative crowd simulation allows event planners to transition from reactive hazard detection to inherently secure planning. Ultimately, the existing body of research provides a robust theoretical foundation for developing VenFlo as a transformative tool for the event management industry. 

###### **Review of Related Studies** 

Recent research in spatial computing and safety engineering has examined the application of advanced technologies to enhance public assembly design, crowd management, and regulatory compliance. Digital systems have emerged as practical tools for automated venue layout generation, real-time fire safety checks, and agent-based crowd evacuation simulations. These platforms often combine mathematical heuristic solvers, rule-based reasoning engines, and 

16 

interactive visual analytics to assist designers in making safe and efficient spatial decisions. Studies on and applications of systems such as Cvent Event Diagramming (Cvent, 2025), SIMULEX (Thompson & Marchant, 1995a), Pathfinder (Thunderhead Engineering, 2022), Planner 5D (Planner 5D, 2026), and OrthoGraph (OrthoGraph, 2024) demonstrate how digital tools can streamline spatial coordination and enhance safety verification. 

Cvent (2025, 2026) created Cvent Event Diagramming, a commercial, cloud-based platform that supports visual collaboration and layout planning between event organizers and venue managers. The software lets people create 2D floor plans, customize seating charts, and create interactive 3D virtual walkthroughs of event halls. One key feature is bidirectional integration with event registration databases, so organizers can import attendee lists and drag-and-drop guests directly onto specific table configurations, automatically syncing meal preferences and seating assignments. This automated synchronization is important because it reduces administrative errors, optimizes table-capacity allocations, and reduces the operational and mental overhead associated with manual design changes in the latter stages of event planning. 

Thompson and Marchant (1995a, 1995b) developed and tested the SIMULEX evacuation model, which has since been used by researchers, including Bae (2025), to simulate individual egress paths in complex building geometries. This computer-based dynamic evacuation simulation program supports performance-based fire safety analysis in complex multi-story facilities. The software customizes the motion of large crowds by giving each pedestrian agent different physical and socio-psychological attributes. Simulex employs continuous-space algorithms to determine individual walking speeds and ratios of distance-to-exit and bottleneck flows through corridors, stairs, and doors. This computer-based dynamic evacuation simulation program compares spectator egress patterns with international performance standards, such as the NFPA 101 Life Safety Code and SFPE guidelines. This simulation capability is very important for the quantitative determination of the Required Safe Egress Time (RSET) and structural choke points. 

The Pathfinder agent-based simulator was developed by Thunderhead Engineering (2022) and later evaluated by Snohová and Kučera (2024). It is an advanced pedestrian movement and evacuation simulator for evaluating egress safety and route optimization in complex built environments. The software provides a steering mode that includes inverse steering behaviors, collision handling, and velocity-dependent path planning to simulate realistic human movement, as well as an SFPE mode for hydraulic flow calculations consistent with fire protection engineering standards. Pathfinder integrates directly with 3D CAD and Building Information Modeling (BIM) files to construct triangulated navigation meshes, allowing planners to track localized crowd densities, visualize bottlenecks, and calculate RSET for various exit configurations. This provides 

17 

safety engineers with a highly realistic visual and mathematical tool to verify the efficiency of escape routes across different crowd profiles. 

Consumer-oriented cloud-based space planning is presented by Planner 5D (2025, 2026), and more advanced generative models, such as the DiffPlanner framework, are introduced by Wang and Pajarola (2025) to automate architectural volumetric design and interior furniture placement using artificial intelligence. Planner 5D includes an AI-powered plan converter that instantly converts your 2D blueprints into editable 3D projects. It also includes an automated “AI Designer” that will fill your rooms with furniture selections tailored to your preferences. In a similar vein, the DiffPlanner framework by Wang and Pajarola (2025) employs Transformer-based conditional diffusion models to generate controllable vector floor plans directly from raw data, without rasterization. This approach shows how generative models can bypass manual grid-based placement to generate spatial layouts that are both structurally consistent and visually pleasing in the early stage of design ideation. 

OrthoGraph (2024) built its mobile and web-based facility management system to allow on-site professional spatial surveys and as-built documentation. Freehand sketching of floor plans on mobile touch screens is now possible for surveyors, with measurements then entered directly via Bluetooth-connected laser distance meters. This real-time synchronization constructs digital twins in 2D and 3D with high accuracy, allowing facility managers to calculate leasable areas and surfaces to paint and clean, and to maintain real-time inventories of on-site assets, with exports in industry-standard formats such as IFC, DXF, and PDF. This workflow is very useful for the digitalization of building surveys, the establishment of a reliable geometric baseline, and the maintenance of up-to-date physical asset inventories. 

This integration aims to facilitate spatial planning and safety checks by combining automated layout design, dynamic evacuation simulation, BIM modeling, and automated rule validation. Studies on systems such as Cvent Event Diagramming, SIMULEX, Pathfinder, Planner 5D, and OrthoGraph show that digital tools can provide timely and practical support in managing occupant safety and spatial efficiency. These tools show how computational systems can be used to perform complex tasks more efficiently — such as planning egress routes, identifying bottlenecks, placing furniture, and accurately measuring venues. Further work could enhance these platforms to improve their accessibility, legal compliance, and ease of use across a wide range of rapid event-planning scenarios. 

Altogether, the studies show advances and voids in spatial optimization and safety technology. Existing systems are primarily oriented toward different functions, such as manual layout design, retrospective evacuation simulation, detailed BIM documentation, and automatic 

18 

interior styling. However, most platforms work in silos, one task at a time, with no real-time crossfunctional feedback. We have advanced simulation tools to model crowd behaviors and generative design tools to automate layouts. However, the critical gap is in integrating generative asset coordinates with real-time safety validation. In particular, none of the surveyed systems has the heuristic-based spatial optimization with real-time compliance verification against local statutory standards such as the Philippine Fire Code (RA 9514). Future research should examine how to combine these separate features into unified, lightweight web systems that comply with local fire safety laws and are appropriate for high-turnover event industries. 

Overall, VenFlo is unique among spatial planning and simulation applications for combining heuristic spatial optimization, automated event asset placement, real-time RA 9514 compliance validation, and crowd density heatmap visualization. It supports the daily operations of event organizers and safety inspectors with a lightweight, web-based workflow that runs directly on 2D coordinates, without requiring high-performance hardware or specialized engineering expertise. This integration ensures that layouts are not only mathematically optimized for space usage but also programmatically checked against local exit clear-widths, travel distances, and deadend limits before physical installation begins. It shows the value of integrated spatial intelligence in tackling common, high-stakes safety and logistical challenges within the events industry by emphasizing accessible tools and localized, regulatory-specific guidance. 

###### **Comparative Matrix** 

This section presents a comparative matrix for the arrangement and evaluation of relevant studies and applications related to the “VenFlo” platform. It covers both generic and systemspecific aspects like automated layout generation, safety compliance validation, crowd density mapping, and regulatory rule-checking. The matrix supports an evaluation of strengths and limitations, types of platforms, support mechanisms, and monetization models. This comparison places "VenFlo" as an all-in-one spatial intelligence solution to the urgent need for safety-compliant event planning. 

19 

Table 1.1 

COMPARATIVE MATRIX 

|**Related**<br>**Studies/Systems**|**Features**|**Limitations**|**Platform**<br>**Detail**|**Support**|**Monetizatio**<br>**n Scheme**|
|---|---|---|---|---|---|
|Name: “Cvent<br>Event<br>Diagramming”<br>URL:<br>https://www.cvent<br>.com<br>Year: 2025<br>Proponents:<br>1. Cvent Inc.|1. Collaborative<br>2D/3D floor<br>planning.<br>2. Automated<br>seating and<br>table<br>numbering.<br>3. Integrated<br>guest list<br>registration.|1. Lacks<br>automated<br>fire code<br>(RA 9514)<br>validation.<br>2. Does not<br>simulate<br>dynamic<br>crowd<br>density.|Cloud-based<br>Web<br>Application|24/7<br>Phone &<br>Email<br>support,<br>knowled<br>ge base|Subscription-<br>based (SaaS)|
|Name:<br>“Pathfinder”<br>URL:<br>https://www.thund<br>erheadeng.com<br>Year: 2022<br>Proponents:<br>1. Thunderhead<br>Engineering|1. Agent-based<br>evacuation<br>simulation.<br>2. High-fidelity<br>flow analysis.<br>3. Calculates<br>RSET<br>(Required Safe<br>Egress Time).|1. Steep<br>learning<br>curve;<br>requires<br>engineering<br>expertise.<br>2. Not<br>designed for<br>initial layout<br>creation/desi<br>gn.|Desktop<br>Software<br>(Windows)|Technica<br>l support,<br>User<br>manuals|Per-license<br>fee|



20 

Table 1.2 

COMPARATIVE MATRIX cont’d 

|Name: “Planner|1. AI-powered|1. Focused|Mobile App|Commun|Freemium|
|---|---|---|---|---|---|
|5D”<br>URL:|2D to 3D plan<br>conversion.|on aesthetics<br>rather than|(iOS,<br>Android),|ity<br>forum,|model, In-<br>app|
|https://planner5d.c<br>om|2. Large library<br>of furniture and|safety/logist<br>ics.|Web|Email<br>support|purchases|
|Year: 2026<br>Proponents:|equipment<br>assets.|2. No<br>capability||||
|1. Planner 5D|3. Automated|for||||
|Team|"AI Designer"<br>for aesthetics.|regulatory<br>compliance<br>checking.||||
|Name:<br>“OrthoGraph”<br>URL:|1. Mobile BIM<br>surveying.<br>2. Real-time|1. Lacks<br>generative<br>AI for asset|Mobile &<br>Web-based|Professio<br>nal<br>training,|Enterprise<br>Licensing|
|https://orthograph.|synchronization|placement.||Help||
|net|of digital twins.|2. Does not||desk||
|Year: 2024|3. Accurate|offer||||
|Proponents:|measurement of|predictive||||
|1. OrthoGraph<br>Ltd.|leasable areas.|crowd flow<br>logic.||||



Tables 1.1 to 1.2 provide a comparative analysis framework to assess and compare five relevant research studies and systems with the "VenFlo" application. This matrix enables informed decision-making and provides a comprehensive analysis by giving a structured overview of each application's features, limitations, platform requirements, support mechanisms, and revenue models. 

"VenFlo", similar to established platforms such as "Cvent," "Pathfinder," "Planner 5D," and "OrthoGraph," offers distinct and practical features for supporting event professionals. For example, "VenFlo" and "Cvent" both provide robust 2D floor planning and asset management capabilities for large-scale venues. Additionally, both "VenFlo" and "Pathfinder" deliver safety- 

21 

critical insights by enabling the evaluation of evacuation efficiency, identifying structural bottlenecks, and optimizing exit configurations. 

Therefore, there are clear distinctions between existing applications and “VenFlo”. Although Cvent is good for logistical coordination and guest registration, it is not integrated into one system that offers automated regulatory compliance (RA 9514) and real-time safety notifications. "Pathfinder" does have high-fidelity simulations, but it is mainly built for fire safety engineers, which creates a technical barrier that makes it less accessible for event managers in the early design stage. VenFlo, on the other hand, is geared towards planners, with a lightweight and user-friendly web interface. Planner 5D also concentrates on interior design and 3D rendering, but it is not built for the strict safety and compliance needs of crowded public events. Finally, although OrthoGraph provides professional digital surveying, it does not have the generative AI-powered layout suggestions and spatial optimization that VenFlo offers. 

Ultimately, "VenFlo" distinguishes itself from these related applications by offering an allin-one platform that integrates heuristic-driven asset placement, real-time RA 9514 compliance validation, 2D density heatmap visualizations, and proactive logistical analytics. Unlike the specialized tools discussed, "VenFlo" takes a unified and accessible approach by providing a webbased solution tailored specifically for the high-turnover event industry in the Philippines. It provides essential user assistance features such as automated spatial violation alerts and localized regulatory guidance. It offers a flexible monetization model with tiered subscriptions and fees for professional certification. VenFlo incorporates critical safety elements and layout optimization into one system, making decision-making and day-to-day operations easier. It is a real-world tool for venue managers worldwide and across event types. 

22 

Table 2 

###### COMPARATIVE MATRIX SUMMARY 

|**Features**|**VenFlo**|**Cvent**|**Pathfinder**|**Planner**<br>**5D**|**OrthoGraph**|
|---|---|---|---|---|---|
|Venue Capture|✓|✗|✗|✗|✓|
|AI-Powered<br>Asset Placement|✓|✓|✗|✓|✗|
|RA 9514 (Fire<br>Code)<br>Compliance|✓|✗|✗|✗|✗|
|Crowd Density<br>Heatmaps|✓|✗|✓|✗|✗|
|Automated<br>Safety Violation<br>Alerts|✓|✗|✗|✗|✗|
|AI "Auto-Fix"<br>Layout Solver|✓|✗|✗|✗|✗|
|Predictive Egress|✓|✗|✓|✗|✗|
|Offline Field<br>Synchronization|✓|✗|✗|✗|✓|
|Web Application|✓|✓|✗|✓|✓|
|Mobile<br>Application|✓|✓|✗|✓|✓|



Table 2 provides a comparative review of VenFlo against the existing spatial planning and simulation tools Cvent, Pathfinder, Planner 5D, and OrthoGraph. While each tool maintains a specific focus—such as aesthetic design, evacuation simulation, or digital surveying—VenFlo distinguishes itself by offering a comprehensive suite of all ten identified functionalities on a single platform. Specifically, VenFlo is the only solution that integrates localized RA 9514 (Fire Code) compliance, automated safety violation alerts, and a generative AI "Auto-Fix" layout solver, which proactively corrects design hazards. 

In comparison, tools like Cvent and Planner 5D excel at AI-powered asset placement and offer web and mobile accessibility, yet they lack the regulatory logic and real-time crowd density visualizations necessary for high-stakes safety planning. Pathfinder provides sophisticated crowd 

23 

density heatmaps and predictive egress analytics, but it lacks a venue capture interface and requires high-performance hardware rather than a lightweight, web-based environment. Similarly, while OrthoGraph supports venue capture and offline field synchronization, it is not integrated with generative design features or predictive safety analytics. Ultimately, VenFlo uniquely merges fieldready tools like venue capture and offline synchronization with a heuristic-driven optimization engine, making it a robust, planner-centered platform that streamlines the complex process of safety-compliant floor planning into one cohesive, web-accessible solution. 



<!-- Start of picture text -->
5<br>Deployment<br>3<br>AG | LE Development<br>6<br>Review<br>2<br>Design<br>1<br>Requirements<br><!-- End of picture text -->

25 

The team will utilize the iterative nature of Agile, which will allow for easy tracking of progress and adherence to the project timeline. This method is appropriate for "VenFlo" because the application integrates multiple components, including the heuristic-based spatial optimization engine, the regulatory (RA 9514) compliance logic layer, and the 2D crowd-density heatmap and analytics dashboard. The flexibility of the Agile methodology ensures that each sprint delivers a potentially shippable product increment that can be tested and improved based on feedback from users such as event organizers, venue managers, and fire safety inspectors. This reduces the risk of major revisions at later stages of development and ensures alignment with real-world venue safety and logistics needs. 

**Planning Phase.** The team will gather and document stakeholder input for the "VenFlo" application through surveys, interviews, and consultations with event planners and fire safety inspectors. This process involves identifying the needs and challenges faced in manual event floor planning and fire-code compliance checking to ensure the application is aligned with real-world MICE industry conditions. The team will develop detailed requirement specifications and user stories, which will serve as the foundation for the design and development process. 

**Design Phase.** The team will focus on architecting the overall structure of the "VenFlo" system based on the gathered requirements. This phase includes designing the heuristic constraint engine for automated asset placement, the regulatory logic layer for RA 9514 compliance validation, the 2D density heatmap visualization, and the analytics dashboard. Special attention will be given to designing a user interface that is intuitive and accessible for event planners without requiring specialized fire-safety engineering expertise. The team will produce thorough design documentation to guide implementation. 

**Development Phase.** The team will translate the detailed design documents into actual code, bringing the "VenFlo" application into a working system. This phase involves coding the heuristic-based spatial optimization algorithm, integrating the regulatory compliance logic, implementing the density heatmap and analytics engine, and developing the venue/asset input modules. Rigorous unit testing will ensure that each component functions seamlessly and meets the specified requirements. 

**Testing Phase.** During this phase, all developed components will be integrated, and comprehensive testing procedures will be conducted to verify that the "VenFlo" system operates as intended. This phase encompasses functional testing, performance testing, and usability testing, aimed at identifying and addressing any defects or inconsistencies, including the accuracy of compliance validation and layout optimization. Feedback from initial users, such as event planners and fire safety inspectors, will be collected to identify and address any issues before deployment. 

26 

**Deployment Phase.** The team will proceed to the Deployment Phase, where the completed "VenFlo" application will be deployed to the production environment. This includes configuring server infrastructure, publishing the web-based platform, and conducting initial validation of its core features. Training guides or user instructions may be provided to help event organizers and venue managers understand how to use the application effectively. 

**Review Phase.** The team will enter the review phase to evaluate the performance and gather user feedback regarding the "VenFlo" application. This phase includes actively soliciting user feedback, analyzing usage metrics, and identifying areas for potential enhancement or refinement. Based on this feedback, the team will plan improvements for future versions. All updates and modifications will be recorded as part of the project's documentation and ongoing iteration cycle. 

Table 3.1 

AGILE SPRINT PLAN 

|**SDLC**|**1st Sprint**|**2nd Sprint**|**3rd Sprint**|**4th Sprint**|**5th Sprint**|
|---|---|---|---|---|---|
|**Phases**||||||
||Project<br>Framing:<br>Chapter I:<br>Introduction|Project<br>Framing:<br>Chapter II +<br>Software<br>Engineering<br>Methodology|Project<br>Framing:<br>Chapter III:<br>Analysis-<br>Design Phase<br>+|Account and<br>System<br>Settings<br>Management<br>+ Admin<br>Foundations|Project and<br>Layout<br>Lifecycle<br>Management +<br>Admin<br>Account|
|||through FDD|Development/<br>Construction||Management|
||||Phase|||
||Time Frame:|Time Frame:|Time Frame:|Time Frame:|Time Frame:|
||2 week|2 week|2 week|2 week|2 weeks|



27 

Table 3.2 

AGILE SPRINT PLAN cont’d 

|**Plan**|Define<br>project idea,<br>rationale,<br>objectives,<br>scope/limitati<br>ons, flow of<br>the study,<br>and<br>terminology.|Identify<br>theoretical<br>frameworks,<br>related<br>literature, and<br>related studies<br>to support the<br>study; define<br>the Software<br>Engineering<br>Methodology<br>(Agile) and its<br>phase<br>breakdown.|Define<br>system<br>architecture<br>requirements:<br>use case<br>diagram/DFD<br>, UI design,<br>storyboard,<br>ERD, data<br>dictionary,<br>network<br>model/topolo<br>gy.|Define<br>authenticati<br>on flow,<br>account/pro<br>file settings,<br>preferences,<br>AI solver<br>configuratio<br>n, and the<br>Admin<br>login/role-<br>check/panel<br>-load flow.|Define<br>Dashboard,<br>Notification<br>Center, and<br>Project<br>Operations;<br>define Admin’s<br>View System<br>Logs and<br>Manage<br>Accounts flow.|
|---|---|---|---|---|---|
|**Design**|Draft the<br>initial system<br>overview and<br>platform<br>direction.|Structure the<br>comparative<br>matrix against<br>existing tools;<br>draft the<br>Business<br>Model Canvas,<br>Program<br>Workflow,<br>Validation<br>Board, Gantt<br>Chart, and<br>Functional<br>Decomposition<br>Diagram.|Finalize the<br>Technology<br>Stack<br>Diagram,<br>Software/Har<br>dware<br>Specifications<br>, Program<br>Specification,<br>and List of<br>Modules.|Design<br>Register/Sig<br>n In<br>screens,<br>role-routing<br>logic,<br>Planner<br>account<br>settings, AI<br>Configurati<br>on panel,<br>and the<br>Admin side.|Design<br>Dashboard<br>overview/statisti<br>cs, notification<br>center, project<br>creation/list/filte<br>r screens; design<br>Admin’s log-<br>fetching/filtering<br>screen and user<br>account list with<br>Block/Unblock<br>actions.|



28 

Table 3.3 

AGILE SPRINT PLAN cont’d 

|**Develop**|No<br>development.|No<br>development.|No<br>development.|Build<br>responsive<br>templates<br>for the<br>Landing,<br>Login, and<br>Registration<br>pages, as<br>well as the<br>UI<br>components<br>for the AI<br>Engine &<br>Solver<br>configuratio<br>n panel.<br>Implement<br>shared<br>Firebase<br>Authenticati<br>on, secure<br>role-based<br>access<br>control for<br>Planners<br>and Admins|Build Dashboard<br>Overview and<br>Reporting,<br>Notification<br>Center, and<br>Project<br>Operation for<br>Planner; build<br>Admin’s System<br>Activity &<br>Transaction Log<br>fetch/filter, and<br>Manage<br>Accounts. Build<br>shared mobile<br>dashboard/<br>project list<br>views.|
|---|---|---|---|---|---|



29 

###### Table 3.4 

AGILE SPRINT PLAN cont’d 

|**Test**|No testing.|No testing.|No testing.|Test<br>registration/lo<br>gin for both<br>roles, role-<br>routing<br>accuracy, and<br>session<br>handling on<br>web and<br>mobile.|Test dashboard<br>data accuracy,<br>project<br>filter/search,<br>log filtering<br>accuracy, and<br>block/unblock<br>status updates<br>persisting<br>correctly.|
|---|---|---|---|---|---|
|**Deploy**|No<br>deployment.|No<br>deployment.|No<br>deployment.|Deploy<br>authentication<br>, account<br>settings, AI<br>config, and<br>Admin Panel<br>shell to<br>staging.|Deploy<br>dashboard data<br>accuracy,<br>project<br>management,<br>and Admin<br>log/ account<br>modules to<br>staging|



30 

Table 3.5 

AGILE SPRINT PLAN cont’d 

|**Review**|Assess<br>objective<br>clarity, scope<br>boundaries,<br>and<br>alignment<br>with the.|Evaluate<br>literature<br>support and<br>competitive<br>differentiation;<br>review<br>completeness<br>of the BMC,<br>validation<br>board findings,<br>Gantt Chart<br>structure, and<br>FDD module<br>breakdown.|Confirm<br>technical<br>design is<br>complete and<br>ready to<br>move into<br>actual<br>development.<br>.|Review<br>login<br>reliability,<br>role-routing<br>correctness,<br>and Admin<br>Panel<br>access<br>control.|Review<br>dashboard<br>usability, project<br>list accuracy,<br>and Admin<br>account<br>management<br>reliability.|
|---|---|---|---|---|---|



31 

Table 3.6 

AGILE SPRINT PLAN cont’d 

|**SDLC**<br>**Phases**|**6th Sprint**<br>Generative<br>Layout<br>Design<br>Canvas +<br>Admin Asset<br>and Event<br>Type<br>Management|**7th Sprint**<br>Constraint<br>Analysis and<br>Safety<br>Verification +<br>Admin Fire<br>Code Rule<br>Management|**8th Sprint**<br>Flow<br>Analytics and<br>Evacuation<br>Simulation|**9th Spring**<br>Regulatory<br>Knowledge<br>Base, Final<br>Integration<br>and<br>Deployment|**10th Sprint**<br>Final System<br>Integration,<br>UAT &<br>Deployment|
|---|---|---|---|---|---|
||Time Frame:<br>2 week|Time Frame:<br>2 week|Time Frame:<br>2 week|Time<br>Frame:<br>2 week|Time Frame:<br>2 weeks|
|**Plan**|Define asset<br>library, asset<br>parameter<br>structure, and<br>canvas<br>interactions;<br>define<br>Admin’s Edit<br>Display flow<br>for managing<br>Assets and<br>Event Types.|Define real-<br>time code<br>auditing, RA<br>9514<br>validation<br>ruleset, and<br>reporting;<br>define<br>Admin’s<br>Modify Fire<br>Code Rules.|Define crowd<br>density<br>mapping and<br>evacuation<br>modeling<br>requirements.|Define Fire<br>Code<br>Library<br>Database<br>and<br>Interactive<br>Compliance<br>Guideline;<br>plan full<br>system<br>integration<br>and<br>UAT/defens<br>e readiness.|Plan final<br>deployment,<br>defense<br>preparation, and<br>post-release<br>monitoring,<br>including<br>verification that<br>blueprint sharing<br>links function<br>correctly across<br>all shared<br>projects.|



32 

Table 3.7 

AGILE SPRINT PLAN cont’d 

|**Design**|Design venue<br>template<br>selection, asset<br>selection<br>screens, drag-<br>and-drop canvas<br>with grid<br>alignment;<br>design Admin’s<br>CRUD screens<br>for Assets and<br>Event Types.|Design<br>compliance<br>engine<br>toggle,<br>violation<br>highlighting,<br>occupant<br>load/egress<br>calculators,<br>compliance<br>log export;<br>design<br>Admin Select<br>Safety<br>Metric.|Design 2D<br>density<br>heatmap<br>overlay,<br>event-profile<br>flow logic,<br>and<br>evacuation<br>visualization;<br>design<br>mobile push<br>notifications<br>and offline<br>blueprint<br>sync.|Design a fire<br>code search<br>interface and<br>a compliance<br>guideline<br>catalog with<br>contextual<br>filters;<br>finalize UI<br>consistency<br>across web,<br>mobile, and<br>admin.|Finalize UI<br>consistency<br>across web,<br>mobile,<br>Admin, and<br>the public<br>view-only<br>shared<br>blueprint<br>viewer.|
|---|---|---|---|---|---|



33 

Table 3.8 

AGILE SPRINT PLAN cont’d 

|**Develop**|Build Venue<br>and Asset<br>Library, Asset<br>Parameter<br>Definition,<br>Interactive<br>Canvas<br>Controls, and<br>the Heuristic<br>Constraint<br>Solver; build<br>Admin’s<br>CRUD Assets<br>and Event<br>Types, build<br>mobile<br>heatmap,<br>viewe.r|Build Real-<br>Time Code<br>Auditing, RA<br>9514<br>Validation<br>Ruleset, and<br>Reporting<br>Preparation;<br>build<br>Admin’s fire<br>code rule<br>editing;<br>trigger<br>Global Rule<br>Update<br>Across<br>Compliance<br>Engine. Build<br>a mobile<br>compliance<br>report viewer.|Build Crowd<br>Density<br>Mapping and<br>Evacuation<br>Modeling and<br>Bottleneck<br>Analysis;<br>build mobile<br>push<br>notifications<br>and offline<br>blueprint<br>viewing.|Build the<br>Regulatory<br>Reference<br>Knowledge<br>Base;<br>integrate all<br>modules<br>across web<br>and mobile,<br>including<br>Admin's full<br>action set;<br>debug and<br>refactor based<br>on integration<br>testing.|Integrate all<br>modules<br>across web,<br>mobile, and<br>Admin,<br>including<br>blueprint<br>sharing; debug<br>and refactor<br>based on<br>integration test<br>findings;<br>finalize<br>configuration.|
|---|---|---|---|---|---|



Table 3.9 

34 

AGILE SPRINT PLAN cont’d 

|**Test**|Test asset<br>placement<br>accuracy,<br>drag-and-drop<br>responsiveness<br>, and confirm<br>Admin-<br>created/edited<br>assets and<br>event types<br>correctly<br>appear in the<br>Planner's<br>canvas library<br>on both web<br>and mobile.|Validate<br>compliance<br>calculations<br>against<br>known<br>layouts; test<br>that an<br>Admin’s rule<br>change<br>correctly<br>propagates<br>and updates<br>live<br>validation on<br>web and<br>mobile.|Validate<br>heatmap<br>accuracy and<br>evacuation<br>simulation;<br>test offline<br>sync and<br>notification<br>on mobile.|Conduct<br>full system<br>integration<br>testing<br>across all<br>roles and<br>both<br>platforms;<br>execute<br>User<br>Acceptance<br>Testing<br>(UAT).|Conduct full<br>system<br>integration<br>testing across all<br>roles and<br>platforms; test<br>blueprint<br>sharing end-to-<br>end (link/QR<br>access from an<br>external, non-<br>logged-in<br>device, passcode<br>enforcement,<br>view-only<br>restriction);<br>execute User<br>Acceptance<br>Testing (UAT).|
|---|---|---|---|---|---|
|**Deploy**|Deploy layout<br>design canvas<br>and Admin<br>asset type<br>management<br>to staging|Deploy<br>compliance<br>module,<br>reporting<br>export, and<br>Admin rule<br>management<br>to staging.|Deploy flow<br>analytics,<br>simulation,<br>and mobile<br>offline<br>features to<br>staging.|Launch<br>production<br>version on<br>web and<br>mobile;<br>monitor<br>performanc<br>e.|Launch<br>production<br>version on web<br>and mobile;<br>monitor<br>performance,<br>including<br>shared-link<br>access load.|



Table 3.10 

AGILE SPRINT PLAN cont’d 

35 

|**Review**|Screens for<br>Assets and<br>Event Types.<br>Screens for<br>Assets and<br>Event Types.|Review rule<br>accuracy,<br>export<br>quality, and<br>confirm the<br>admin<br>validation<br>pipeline<br>works.|Review<br>simulation<br>accuracy,<br>bottleneck<br>detection<br>reliability,<br>and mobile<br>notification.|Conduct<br>final<br>review,<br>approve<br>release, and<br>prepare for<br>defense|Confirm system-<br>wide stability,<br>approve release,<br>and prepare for<br>defense.|
|---|---|---|---|---|---|



###### **Planning-Initiation Phase** 

During this phase, the project's goals, scope, and requirements will be defined and clarified. This involves creating a business model canvas to evaluate the business concept, a program workflow to illustrate user interactions with the VenFlo application, and a validation board to identify the core problem and define a solution that addresses target consumers' needs. Additionally, a Gantt chart will be used to outline tasks and their associated timeframes, and a functional decomposition diagram will break down complex processes into more minor, more manageable activities. 

###### **Business Model Canvas** 

The Business Model Canvas allows the researchers to visualize and adequately assess the business concept of the study. By diving into the Key Partners, Key Activities, Value Proposition, Customer Relationships, Customer Segments, Key Resources, Channels, Revenue Streams, and Cost Structure, the researchers will be able to gain comprehensive insights into the study's potential, uncovering the factors that contribute to its success and areas that need improvement, making room for more informed decisions. 

BUSINESS MODEL CANVAS 

Table 4.1 

36 

|**Key**|**Partners**|**Key Activities**|**Value Proposition**|**Customer**<br>**Relationships**|**Customer**<br>**Segments**|
|---|---|---|---|---|---|
|●|Bureau|●<br>Gather spatial|●<br>AI/photo-based|●<br>Automated|●<br>Event|
||of Fire|data and|venue capture|Self-|Planners|
||Protectio|program|●<br>Chatbot-assisted|Service||
||n (BFP) /|smart layout|layout generation|●<br>Dedicated||
||local fire|algorithms.|●<br>Manual drag-and-|Technical||
||safety|●<br>Integrate Fire|drop canvas|Support||
||inspector|Code|●<br>Constraint|●<br>Co-||
||s|compliance|Analytics &|Creation /||
|●|Event|rules.|Safety|Collaborati||
||Planners|●<br>Design a|Verification|on||
|●|Event|drag-and-drop|●<br>2D crowd density|●<br>Automated||
||Attendee|interface.|heatmaps|Notificatio||
||s|●<br>Provide user<br>support and|●<br>Agent-based<br>evacuation|ns &<br>System||
|||training.|simulation|Alerts||
|||●<br>Manage|●<br>Flow analytics &|||
|||marketing and|logistical hotspot|||
|||venue|detection|||
|||partnerships.|●<br>Exportable, BFP-|||
|||●<br>Run crowd|compliant audit|||
|||simulations|PDFs|||
|||for safety|●<br>View-only|||
|||alerts.|blueprint sharing|||
||||●<br>Using consistent<br>data analytics to<br>verify compliance<br>for FSIC audits.|||



Table 4.2 

BUSINESS MODEL CANVAS cont’d 

37 

|**Key Resources**|**Channels**|
|---|---|
|●<br>Generative AI|●<br>Web-based|
|& Multimodal|platform|
|Vision APIs|●<br>Direct venue|
|●<br>Cloud &|outreach and|
|Database|pilot|
|Infrastructure|programs|
|●<br>Custom|●<br>Google Play|
|Computational|Store|
|Solvers|(Android)|
|●<br>Regulatory|●<br>BFP|
|Knowledge|engagement|
|Base Datasets|●<br>MICE|
|(RA 9514 &|association|
|NFPA 101|partnerships|
|Fire Code||
|Rulesets)||
|●<br>Empirical||
|Stakeholder||
|Datasets||
|**Cost Structure**|**Revenue Streams**|
|●<br>Cloud hosting & infrastructure maintenance|●<br>Premium subscription|
|●<br>Algorithm development & regulatory-<br>update maintenance||
|●<br>Platform development & deployment||
|●<br>Marketing, support & training||
|●<br>Association/trade show fees||
|●<br>BFP engagement costs||
|●<br>Data-anonymization infrastructure||



Table 4 visualizes the Business Model Canvas for the "VenFlo" application, which serves 

two main customer segments: event organizers/venue managers and regulatory authorities. For 

38 

organizers, 2D crowd-density heatmap visualization through a unified web-based platform. Regulatory authorities benefit from a standardized, data-driven tool for verifying safety compliance during Fire Safety Inspection Certificate audits. The app, accessible via web browser, is supported by partnerships with venue owners, the Bureau of Fire Protection, and MICE industry associations and generates revenue through tiered subscription plans. Key resources include the heuristic constraint engine, the regulatory logic layer, and venue floor plan datasets, with core activities involving algorithm development, compliance rule maintenance, and direct venue outreach. These are sustained by a cost structure that enables continuous platform updates and scalable service delivery. 

###### **Program Workflow** 

This section highlights the program workflow for the "VenFlo" application. It presents the structured sequence of logical steps and computational transitions that define the process flow within the platform. This serves as a detailed narrative and visual mapping of how spatial configurations, automated asset placements, regulatory compliance checks, and crowd simulations are executed from start to finish. By establishing this logical progression of activities, the workflow clearly identifies task dependencies, database transactions, and error-handling loops. Such detailed system mapping is essential for validating the software architecture, managing 2D coordinate transformations, and ensuring safe, efficient, and compliance-driven floor planning operations within high-density venues. 



<!-- Start of picture text -->
. Have an<br>S<br>Yes<br>Input a<br>ce See Dashboard<br>Yes.<br>- - Create New View All Display Recent<br>Yes<br><!-- End of picture text -->



<!-- Start of picture text -->
Display View Generate Viiew Statisticsi<br>Notifications, Yes stifications? 9 Report<br>No Nar<br>Display Detailed x View Detailed<br>Notification Notification?<br>eeList?Proje Yes—W Display Project; List TealeProject?ne<br>No.<br>No “Ye<br>Mark as Read<br>Messages<br>- Use Al- Snap Photo to<br>oeSoM we Assisted >—"e Generate<br>-<br>Reload Display yout: Generation Layout<br>Notification<br>ig Calibrate Objects Size<br>Have an Input Details<br>New Project Confirm Ouput<br>projet ho ;<br>Yes.<br>Auto Generate<br>Yes Layout Auto Generate<br>Layout<br><!-- End of picture text -->



<!-- Start of picture text -->
S Check No Edit;  Layout? Project; Selected ce<br>Yes<br>oc)<br>ConstraintsAnalysis- Layout¥ EditorF ConfigureAsset? Properties?Configure Edit.  Canvas<br>Fhable Real Tinte Real-Time<br>Auditor? 7“= Compliance<br>Auto Save<br>Canvas<br>No<br>Occupancy Safety Save Canvas<br>Classification Compliancei Al Rule Lookup Layouty'<br>score<br>summary 1 Validate Path<br>Findings Clearances<br>Export BFP-<br>Compliant Audit<br><!-- End of picture text -->



<!-- Start of picture text -->
Regulations 0 neck Venue<br>“9 Flow?<br>Yes<br>Lo keNe ewGuidelines Compliance ‘e R ferences?i e w Fire Code Flow Analytics<br>‘Yes . .<br>Simulation Run<br>Compliance Dropdown<br>Readiness<br>Panel Display Fire Code<br>References<br>Frozen Floor Plan<br>View Standard Snapshot<br>Detail<br>Run<br>Compliance<br>Check<br>AcknowledgeApplppv  & Heatmap“onaloggle Yes ey-<br>Overlay? P<br>No<br>Crowd Flow Core Flow<br><!-- End of picture text -->



<!-- Start of picture text -->
Preferences a Password?hange Use. No RevokeSessions?Login N o hangeDetails? Accoun<br>Yes Wes Yes<br>Ne ehange Localization Logout<br>ves << ><br>Input new Localization & PasswordUpdate Updateetalls‘Account<br>Time<br>Updated<br>Localization &<br>Time<br><!-- End of picture text -->



<!-- Start of picture text -->
Enable<br>Al Configuration No Monitoring N<br>Alerts?<br>Yes<br>ange Al Engines<br>Yes System Push<br>Configuration? Notifications<br>No<br>fois4s alii Email<br>ystem Configuratio aie<br>Save<br>Configuration Compliance<br>Criticality<br>Update<br>Configuration<br><!-- End of picture text -->

45 

presents a sequence of operational decisions, beginning with the option to edit the layout. If the planner chooses to edit the layout, they are routed to the layout editor. Here, they can configure assets and define specific properties such as asset identity, spatial geometry, behavior rules, and safety-related constraints. After setting these parameters, the user can interact directly with the edit canvas, which features an auto-save function that continuously updates and saves the canvas layout to the database. If the user opts not to edit the layout, they proceed to check constraints. Enabling the real-time auditor within the constraints analysis module triggers a comprehensive safety check. This sequence begins with setting the occupancy classification, computing a safety compliance score, and performing an AI rule lookup. 

The system then validates path clearances and traces egress travel distances, compiling these summary findings to export a BFP-compliant audit. Conversely, if the user decides to check the venue flow, they enter the flow analytics module. Planners can toggle the heatmap overlay, evaluate core flow metrics, and generate crowd flow charts before exporting a final simulation report.  The final segment of the workflow governs regulations and system configurations. Planners can view Fire Code references and run a compliance check or access compliance guidelines through a readiness panel, acknowledging and applying standard details to their design. The workflow then routes to the settings module, where users can manage their accounts. This includes inputting and updating account details, revoking active login sessions, or changing user passwords. Under the preferences branch, planners can input and update localization and time settings or enable monitoring alerts such as push notifications, email summaries, and compliance criticality warnings. Finally, the user may enter the AI configuration block to adjust the AI engine and system parameters. Saving these updates finalizes the configuration, guiding the execution path to its end. 



<!-- Start of picture text -->
input Admin Credentials Input 2FA Code<br>Admin Dashboard ,<br>(System Command Center)<br>N 3 Display Filterable Apply Preset / Cc<br>Manage Accounts? 0 View System Logs? i Audit Trail & Monitor Set Alert? i, Save Filer Presel&<br>et Alert Threshold<br>No<br>Yes<br>aa triiiaal Modify Account? Yes Block/Unblock View Details? Ye Display Log Detail Modal<br>No<br>i C<br>Update Database<br>Ye Export CSV File<br>View Audit Trail?<br>Yes<br>No<br>Display Account Audit<br>No<br><!-- End of picture text -->



<!-- Start of picture text -->
Manage Fire Code Yes. Display Fire Code Rules<br>Rules? & Safety Metrics<br>No<br>Edit Parameters? Commit & Propagate?pag a* =>Propagate Rules<br>to Database<br>VenueDisplayManagement Asset & Yes —< Manage Display/Assets?; No<br>Yes<br>i Input New Parameters Review&" Commit Changes Panel (Diff) Rollback to Previous? Yes =>0RevertPreviousDatabase Version<br>CreatelEdit Asset? gy No<br>Input Asset Details<br>No SaveAsset Ly<br>Create/Edit Venue? ‘Yes—} Input Venue Type Details <=><br>Save Venue Type<br><!-- End of picture text -->



<!-- Start of picture text -->
. . ”) Manage System Prefs & Run<br>" View Engine<br>Health<br>No<br>Display Admin. “Admin Profile?<br>Profile<br>Flush Syste es Input Typed<br>Ae Logs? Confirmation<br>Database<br>No<br><!-- End of picture text -->

49 

If the system admin proceeds to manage Fire Code rules, the system displays the active safety metrics and regulations. If the admin chooses to edit these parameters, they input the new values and enter a review panel to observe the changes (diff) before committing. The system then asks to commit and propagate; an affirmative choice propagates the new regulatory rules to the global database, ensuring future layouts are audited against the updated metrics. If an error is detected during review, the admin can opt to execute a database rollback to revert to the previous rule version. Alternatively, the system admins can navigate to the display and assets management branch. In this module, the admin can create or edit specific asset dimensions and venue types, saving these physical templates directly to the global database for planners to use. 

The final segments of the workflow govern system maintenance, profile settings, and session termination. If the system admins access the admin settings, they are presented with a system preferences and maintenance suite. Within this suite, they can run diagnostics to view engine health or flush the system logs—the latter requiring a typed confirmation to securely clear the logs database before terminating that specific process path. Bypassing system settings allows the admin to view and update their personal admin profile, saving new credentials or details to the database. Finally, if the system admin chooses to log out, the system securely terminates the active session, concluding the execution path at the end node. 

50 

###### **Validation Board** 

This section presents the validation board, which is a strategic tool used in the development process to systematically test and validate assumptions about a product or service. It helps teams identify the riskiest assumptions, design experiments to test these assumptions, and gather data to inform decision-making. 

Table 5.1 

###### VALIDATION BOARD 

|**Experiment**|**1**|
|---|---|
|**User**|**Event Planners**|
|**Problem**|Planners face heavy workloads due to manual coordinate calculations (58%)<br>and suffer from time-consuming revisions (46%) when layouts fail to meet<br>client or safety needs during the design phase.|
|**Solution**|Develop "VenFlo" to offer a heuristic-driven engine that automates asset<br>placement, reducing the iterative design cycle and eliminating human error in<br>spatial math.|
|**Riskiest**<br>**Assumptions**|Planners will trust an AI engine to handle precise equipment positioning and<br>adopt the platform as part of their regular iterative design routine.|
|**Method &**<br>**Success**<br>**Criteria**|Conduct a survey with 50 industry participants to evaluate whether AI<br>acceleration is desired. Success is defined as at least 60% of participants<br>agreeing that AI reduces human error.|
|**Result &**<br>**Destination**|The survey achieved 62% of respondents indicating high agreement (Rating<br>4-5) that AI-powered engines can reduce human error and accelerate complex<br>design cycles.|
|**Learnings**|Planners prefer "Balanced Integration" (45%),  with AI to suggest layouts that<br>they can still refine, rather than a fully "black box" automated system.|



51 

Experiment 1. Manual coordinate calculations are very labor-intensive for event planners and also lead to time-consuming revisions if layouts do not meet client needs and safety during the design phase. Manual drafting and iterative changes are still common, leading to inefficiencies and spatial errors. The proposed solution is the development of “VenFlo”, an AI-powered spatial optimization system that uses a heuristic-driven engine to automate asset placement, thereby reducing the iterative design cycle and removing human error in spatial math. The evaluation program will include industry participants to assess whether AI acceleration is desired. Success is defined as participants agreeing that the AI engine helps them in their routine by reducing human error. The results will help fine-tune the engine towards a “Balanced Integration” model, where users can actively tweak and refine AI-suggested layouts, rather than interact with a fully automated “black box” system. 

###### **Gantt Chart/PERT Chart** 

This section presents the researchers' Gantt chart for the VenFlo project. It will visually represent the project timeline, showing the start-to-finish dates of various tasks and activities. It consists of horizontal bars, with each bar representing a task, positioned along a weekly timeline from June to November 2026. Tasks are organized sequentially by chapter and project phase, with dependencies clearly marked, making it easier to see which tasks must be completed before others can begin. The chart helps researchers track progress, allocate resources, and ensure the project's timely completion. 

52 

Table 6.1 

**GANTT CHART** 

|**Task**<br>**ID**|<br>**Task Name**|**Task**<br>**Lead**|**Start**<br>**Date**|**End**<br>**Date**|**JUN 2026**<br>**JUL 2026**<br>**AUG 2026**<br>**SEPT 2026**<br>**OCT 2026**|**N**|**O**|**V 202**|**6**|
|---|---|---|---|---|---|---|---|---|---|
||||||**W2**<br>**W**<br>**3**<br>**W**<br>**4**<br>**W**<br>**1**<br>**W**<br>**2**<br>**W**<br>**3**<br>**W**<br>**4**<br>**W**<br>**1**<br>**W**<br>**2**<br>**W**<br>**3**<br>**W**<br>**4**<br>**W**<br>**1**<br>**W**<br>**2**<br>**W**<br>**3**<br>**W**<br>**4**<br>**W**<br>**1**<br>**W**<br>**2**<br>**W**<br>**3**<br>**W**<br>**4**|**W**<br>**1**<br>|**W**<br>**2**|<br><br>**W**<br>**3**|**W**<br>**4**|
|**1**|**Planning Phas**<br>**Chapter I**|**e**||||||||
|1.1|Introduction|Bryce|June<br>8|June<br>21||||||
|1.2|Rationale of<br>the Study|Dariel|June<br>8|June<br>21||||||
|1.3|Objectives of<br>the Study|All|June<br>8|June<br>21||||||
|1.4|Scopes and<br>Limitations of<br>the Study|Marc|June<br>8|June<br>21||||||
|1.5|Significance<br>of the Study|Bryce|June<br>8|June<br>21||||||
|1.6|Flow of the<br>Study|Han|June<br>8|June<br>21||||||
|1.7|Definition of<br>Terms|Dar|June<br>8|June<br>21||||||
|**2**|**Chapter 2**|||||||||
|2.1|Theoretical<br>Background|Han|June<br>22|July 5||||||
|2.2|Review of<br>Related<br>Literature|Dariel|June<br>22|July 5||||||
|2.3|Review of<br>Related<br>Studies|Bryce|June<br>22|July 5||||||
|2.4|Comparative<br>Matrix|Marc|June<br>22|July 5||||||
|2.5|Data<br>Gathering|All|June<br>22|July 5||||||
||**Design Phase**|||||||||
|**3**|**Chapter 3**|||||||||
|3.1 <br>**3.2 **|Software<br>Engineering<br>Methodology<br> **Planning Initi**|Bryce <br>**ation P**|June<br>22<br>**hase**|July 5||||||



53 

Table 6.2 

**GANTT CHART cont’d** 

|3.2.<br>1|Business<br>Model Canvas|Han|June<br>22|July 5|
|---|---|---|---|---|
|3.2.<br>2|Program<br>Workflow|Dariel|June<br>22|July 5|
|3.2.<br>3|Validation<br>Board|Marc|June<br>22|July 5|
|3.2.<br>4|Gantt Chart|Bryce|June<br>22|July 5|
|3.2.<br>5|Functional<br>Decompositio|Han|June<br>22|July 5|
||n Diagram||||
|**3.3 **|**Analysis-Desig**|**n Pha**|**se**||
|3.3.<br>1|Use<br>Case<br>Diagram/DFD|<br>Dariel|July 6|July<br>15|
|3.3.<br>2|User Interface<br>Design|<br>Marc|July 6|July<br>15|
|3.3.<br>3|User<br>Storyboard|Bryce|July 6|July<br>15|
|3.3.<br>4|Entity<br>Relationship<br>Diagram|Han|July 6|July<br>15|
|3.3.<br>5|Data<br>Dictionary|Dariel|July 6|July<br>15|
|3.3.<br>6|Network<br>Model|Marc|July 6|July<br>15|
|3.3.|Network|Han|July 6|July|
|7|Topology|||15|
|**3.4 **|**Development/**|**Constr**|**uction/**|**Build Phase**|
|3.4.<br>1|Technology<br>Stack Diagram|Bryce|July 6|July<br>15|
|3.4.<br>2|Software<br>Specification|Marc|July 6|July<br>15|
|3.4.<br>3|Hardware<br>Specification|Dariel|July 6|July<br>15|
|3.4.<br>4|Program<br>Specification|Han|July 6|July<br>15|
|3.4.<br>5|List<br>of<br>Modules|<br>Bryce|July 6|July<br>15|





54 

||**Development Phase**|
|---|---|
|**4**|**Implementation/Development Phase**|



Table 6.3 

**GANTT CHART cont’d** 

|**4.1 **|**Web Applicati**|**on Dev**|**elopm**|**ent**|
|---|---|---|---|---|
|4.1.<br>1|User<br>Authentication<br>and Access<br>Control|<br> <br>Han|Aug<br>03|Aug<br>16|
|4.1.<br>2|Dashboard,<br>Notifications,<br>and Project<br>Management|<br>Bryce|Aug<br>17|Aug<br>30|
|4.1.<br>3|Generative<br>Layout Design<br>Canvas and<br>Admin Asset<br>Management|<br> <br> <br>Dariel|Aug<br>31|Sept<br>13|
|4.1.<br>4|Compliance<br>Validation and<br>Admin Fire<br>Code<br>Management|<br> <br>Marc|Sept<br>14|Sept<br>27|
|4.1.<br>5|Flow<br>Analytics and<br>Evacuation<br>Simulation|<br>Han|Sept<br>28|Oct<br>11|
|4.1.<br>6|Regulatory<br>Knowledge<br>Base, Final<br>Integration<br>and<br>Deployment<br>Readiness|<br>Bryce|Oct<br>12|Oct<br>25|
|4.1.<br>7|Final System<br>Integration,<br>UAT,<br>and<br>Deployment<br>Readiness|<br> <br>Dariel|Oct<br>26|Nov 8|
|**4.2 **|**Mobile Applic**|**ation D**|**evelop**|**ment**|
|4.2.<br>1|User<br>Authentication|<br>Han|Aug|Aug|





55 

|and Access<br>Control|03|16|
|---|---|---|





Table 6.4 

**GANTT CHART cont’d** 

|4.2.|Mobile|Marc|Aug|Aug|
|---|---|---|---|---|
|2|Dashboard<br>and Project<br>Access||17|30|
|4.2.<br>3|Mobile<br>Canvas and<br>Heatmap<br>Viewer|<br>Dariel|Aug<br>31|Sept<br>13|
|4.2.<br>4|Mobile<br>Compliance<br>Report<br>Viewing|Bryce|Sept<br>14|Sept<br>27|
|4.2.<br>5|Push<br>Notifications<br>and Offline<br>Blueprint<br>Sync|<br>Han|Sept<br>28|Oct<br>11|
|4.2.<br>6|Blueprint<br>Sharing<br>(Link/QR/Pass<br>code)|Marc|Oct<br>12|Oct<br>25|
|4.2.<br>7|Final<br>Integration<br>and<br>Deployment<br>Readiness|Dar|Oct<br>26|Nov 8|
|**4.3 **|**Testing**||||
|4.3.|Test|Dariel|Aug|Aug|
|1|Authentication<br>and Admin<br>Role Routing|<br>|03|16|
|4.3.<br>2|Test<br>Dashboard<br>and Admin<br>Account<br>Controls|<br>Han|Aug<br>17|Aug<br>30|
|4.3.|Test Layout|Marc|Aug|Sept|





56 



<!-- Start of picture text -->
3 Canvas and  31 13<br>Admin Asset<br>Sync<br><!-- End of picture text -->



Table 6.5 

**GANTT CHART cont’d** 

|4.3.<br>4|Test<br>Compliance<br>Engine and<br>Admin Rule<br>Updates|<br> <br>Bryce|Sept<br>14|Sept<br>27|
|---|---|---|---|---|
|4.3.<br>5|Test Heatmap,<br>Simulation,<br>and Mobile<br>Sync|<br> <br>Dariel|Sept<br>28|Oct<br>11|
|4.3.<br>6|Test<br>Regulatory<br>Search,<br>Mobile Sync,<br>and Blueprint<br>Sharing<br>(Link/QR/pass<br>code,<br>view<br>-only<br>enforcement)|<br> <br> <br>Han|Oct<br>12|Oct<br>25|
|4.3.<br>7|Conduct<br>System<br>Integration<br>and UAT|Dar|Oct<br>26|Nov 8|
|**4.4 **|**Deployment**<br>||||
|4.4.<br>1|Deploy<br>Authentication<br>and Admin<br>Panel|<br> <br>Han|Aug<br>03|Aug<br>16|
|4.4.<br>2|Deploy<br>Dashboard<br>and Admin<br>Account<br>Module|<br>Marc|Aug<br>17|Aug<br>30|
|4.4.|Deploy|Dar|Aug|Sept|





57 

|3|Layout<br>Canvas and<br>Admin Asset<br>Module||31|13|
|---|---|---|---|---|
|4.4.|Deploy|Han|Sept|Sept|
|4|Compliance||14|27|
||and Admin<br>Rule Module||||





Table 6.6 

**GANTT CHART cont’d** 

|4.4.<br>5|Deploy Flow<br>Analytics and<br>Mobile<br>Features|<br> <br>Bryce|Sept<br>28|Oct<br>11|
|---|---|---|---|---|
|4.4.<br>6|Deploy<br>Regulatory<br>Knowledge<br>Base, Mobile<br>Features, and<br>Blueprint<br>Sharing<br>Module|<br> <br>Marc|Oct<br>12|Oct<br>25|
|4.4.<br>7|Launch<br>Production<br>Version Web<br>and Mobile|<br>Dar|Oct<br>26|Nov 8|
|**4.5 **<br>|**Review**<br>||||
|4.5.<br>1|Review<br>Authentication<br>and Admin<br>Access<br>Control|<br> <br>Marc|Aug<br>03|Aug<br>16|
|4.5.<br>2|Review<br>Dashboard<br>and Admin<br>Account<br>Management|<br>Bryce|Aug<br>17|Aug<br>30|
|4.5.<br>3|Review<br>Canvas<br>Usability and<br>Admin Asset<br>Accuracy|<br> <br>Dar|Aug<br>31|Sept<br>13|





58 



<!-- Start of picture text -->
4.5. Review  Han Sept  Sept<br>4 Compliance  14 27<br>Pipeline and<br>Admin Rule<br>Propagation<br>4.5. Review  Han Sept  Oct<br>5 Simulation  28 11<br>Accuracy and<br>Mobile<br>Stability<br><!-- End of picture text -->

Table 6.7 

**GANTT CHART cont’d** 



<!-- Start of picture text -->
4.5. Review  Bryce Oct  Oct<br>6 Regulatory  12 25<br>Search,<br>Mobile<br>Stability, and<br>Blueprint<br>Sharing<br>Security<br>4.5. Final Review  Dar Oct  Nov 8<br>7 and Defense  26<br>Preparation<br>COMPLETE<br>LEGEND ONGOING<br>INCOMPLETE<br><!-- End of picture text -->

This section displays the tasks and their associated timeframes in a horizontal bar format, enabling the researchers to organize, track, and coordinate activities efficiently. It provides a thorough overview of the project's progress, improves communication among team members, and ensures that project requirements are completed on schedule. Using the Agile Methodology, a Gantt chart is helpful due to its linear, sequential nature, which allows each phase of the project to be clearly represented and tracked. 

###### **Functional Decomposition Diagram** 



<!-- Start of picture text -->
VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM<br>FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING<br>LOGISTIC ANALYTICS<br>Account & System Project & Layout Generative Layout Constraint Analysis Flow Analytics & Regulatory Knowledge<br>Settings Lifecycle Design Canvas Simulation Base<br><!-- End of picture text -->



<!-- Start of picture text -->
VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM<br>FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING<br>LOGISTIC ANALYTICS<br>Account & System Settings Project & Layout Lifecycle<br>Management Management<br>Login Verify Two-Factor View, Filter, and Search Monitor Platform Health<br>Authentication Project List<br>View . . Create New Project (Manual, Export Raw System Log<br>Profile Details View Admin Profile Al-Assisted, Snap-a-Photo Data<br>Update Profile Details Update Admin Profile ViewProject Statistics &<br>Manage Preferences Change Admin Password SharePasscodeProject Link &<br>;<br>Manage Notifications Manage User Accounts Generate &Reports Export Project<br>Configure Simulation & . a<br>Compliance Engine Defaults View Account Audit Trails<br>Revoke Active Sessions Monitor Rule Engine<br>Health & Status<br>9° Flush System Logs<br><!-- End of picture text -->



<!-- Start of picture text -->
VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM<br>FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING<br>LOGISTIC ANALYTICS<br>‘anvas<br>a: 08_ Flow Anaiyiics & Simulation<br>=<<br>Select VenueLitrary Type & Asset Manage Asset Library Run Real-TimeAuditingCompliance Configure Simulation<br>Drag-and-Drop Asset Manage Venue Type View Violation Markers & Run Live. Simulation. .<br>Al Chat AssistantPlacement for Asset Al Chalbotompliance for Fire Code Crowd Density Heatmap<br>Validate Path Clearances Evaluate Core Flow Metrics<br>View Asset Properties TraceDistancesEgress Travel enerate Crowd Flow Charts}<br>. . Execute Al "Auto-Fix" Layout Export Flow Analytics<br>Edit Asset Properties Solver Simulation Report<br>‘ Export Certified BFP- . .<br>Interactive Canvas Controls Compliant Audit Report Sync Offline Blueprint & Data<br>View Floor Plan Receive Real-TimeNotifications  Push<br>Flag On-Site Issue<br><!-- End of picture text -->

VENFLO: AN AL-POWERED SPATIAL OPTIMIZATION SYSTEM FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING LOGISTIC ANALYTICS 



<!-- Start of picture text -->
References<br>| ; a Review Rule Changes &<br>Regulatory Updates Version Rollback<br><!-- End of picture text -->

63 

needs, safety objectives, and technical constraints through surveys, interviews, and consultations with event planners and fire safety experts. This information helps determine essential features, such as heuristic-driven spatial optimization for asset placement, real-time regulatory compliance validation against the Philippine Fire Code (RA 9514), and dynamic crowd density heatmapping. After gathering these requirements, the team conducts a comprehensive system analysis to identify both functional and non-functional components, assess computational feasibility, and define the platform’s scope. This phase culminates in creating the Use Case Diagram, User Interface Design, Database Schema, and overall System Architecture to support advanced spatial algorithms, agentbased evacuation simulations, and seamless cross-platform responsiveness. 

###### **Use Case Diagram/DFD** 

This section presents the use case diagram, which offers a visual representation of the system’s functional requirements and user interactions. For "VenFlo," the diagram outlines various scenarios where users engage with the platform to perform intelligent spatial optimization tasks, validate floor plans against mandatory fire safety standards, and generate predictive crowd-density heatmaps. It illustrates the interactions between event designers, venue managers, and safety officials as they automate asset placement, monitor logistical hotspots, and oversee administrative configurations to ensure a secure and efficient high-density event environment. 



<!-- Start of picture text -->
Manage Profile<br>Verify Two Factor<br>Authentication<br>‘Ay Analyze Floor Plan .LC)J<br>f\—_ | Constraints :<br>Event Planner t,\ AskGuestionFire Code i Admin<br>Manage System Logs<br>Manage User Accounts<br>View Account Audit Trail<br>Simulate Floor Plan Peak.<br>Hour Dynamics<br>Manage Display of Assets |<br>Manage Preferences<br>{ Capture and Upload Venue<br>Images<br>Generate Venue Layout via<br>‘ChatBot<br><!-- End of picture text -->

65 

Figure 6.1. Illustrates the use case diagram for VenFlo, detailing the core interactions between the Event Planner and System Admins actors and the system's account, authentication, and floor-planning functions. Event Planners can register for a new account, log in, manage their profile, and log out, and once inside the system they can manage floor plans, analyze a floor plan's constraints, ask a fire code question in plain language, and simulate a floor plan's peak-hour dynamics to see how it performs under crowd load, event planners can also capture the venue or upload a file to generate auto layout. System Admin, meanwhile, logs in through the same authentication use case but must additionally verify a two-factor authentication code before gaining access, reflecting the stricter security requirements of the administrative environment. Once authenticated, system admins manage system logs, manage user accounts, view each account's audit trail, and manage the display of shared assets available to planners. Both actor types share the ability to manage their profile, log out, and manage preferences, since these are account-level functions common to any authenticated user of the system. This figure establishes the foundational authentication and core planning/administration capabilities that the rest of the use case diagram builds upon. 



<!-- Start of picture text -->
Change Password<br>View Fire Code References<br>View Compliance<br>Guidelines<br>Manage Venue Types<br>Configure Rule Engine<br>Settings<br>Monitor System Health RN<br>Generate Project<br>Event Planner }\ Reports Admin<br>View Project Statistics<br>Export BFP Compliant<br>Audit<br>Configure Simulation<br>Preferences<br>Sync Offline Blueprints<br>Backup System<br>Manage Subscription<br><!-- End of picture text -->

67 

Figure 6.2. Details further interactions between the Event Planner and System Admin actors and the system, continuing from Figure 6.1. Event Planners can view flow analytics from a completed simulation run, consult fire code references and compliance guidelines, generate project reports, and view project statistics tracking how a floor plan has improved across saved versions. They can also export a BFP-compliant audit for submission to a fire inspector, manage their notification preferences, and configure their simulation preferences to control how new runs behave by default. Additionally, event planners can sync offline blueprints captured while working without a connection, flag an on-site issue while walking a venue so it can be resolved later in the full editor, manage subscriptions both web and mobile, and share a link to their project with a passcode. System Admins, for their part, can manage venue types available to planners, configure rule engine settings that govern how strictly every project is checked, monitor overall system health, and back up the system to protect against data loss. Both actor types share the ability to change their password, a security action common to any account regardless of role. This figure expands on Figure 6.1 by detailing the event planner's reporting, compliance, and offline capabilities, while highlighting the system admin's role in configuring the platform's rule engine and safeguarding system-wide data. 



<!-- Start of picture text -->
A VENFLO Howitworks Compliance Simulation _Features Login<br>safe, effortless, and<br>stress-free.<br>VenFlo is a web-based spatial optimization platform built for<br>event planners and venue managers. A heuristic engine places<br>assets by venue geometry and attendee volume, then checks<br>the result against RA 9514 before setup ever begins.<br>Built around the high-turnover MICE venues of Cebu, where a layout<br>gets redrawn between events overnight and manual coordinate-<br>checking can't keep pace.<br>= SEE = = = = = = =<br>2,400+ 142 96%<br>Floor plans checked Active fire code rules Avg. compliancescore:<br>Built against RA 9514 Fire Code of the Philippines and NFPA 101 Life Safety Code Deterministic rule engine - no live ML in v1<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Welcome Back<br>Log in to your VenFlo account to continue.<br>The control panel behind Email Address<br>every safe event. you@company.com<br>c to plan, manage, and e event! vent ery Password<br>session is authenticated and logged for security<br>a Every Session Logged OU Re m ice Forgot password?<br>BS 1,284 Active Users OR Loo IN'wiTH<br>G Google © GitHub<br>iC) 24/7 Reliability Don't have ana \t? Create one<br>& For your security, all sign-in attempts are recorded, including IP<br><!-- End of picture text -->



<!-- Start of picture text -->
Planner Registration<br>© VENFLO<br>: * A Your role willbesetto Event Planner automatically.<br>The control panel behind First Name Last Name<br>every safe event. !<br>Sign tor v v ent: vent Email Address<br>a __ Every Session Logged Pi—‘d<br>Y ini m a1 r tte mu<br>si Confirm Password<br>(o) 24/7 Reliability 8 (7) tagree to the Terms of Service and Privacy Policy.<br>Create Account<br>ORSIGNUP WITH<br>G Google © Facebook<br>Already hi an > Backto Log In<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings ‘<br>MENU<br>© Overview Welcome to VenFlo — plan smarter, build. safer.<br>= Project List A r placer Jate fire-code compliance 1st RA 9514, and<br>Q Notifications<br>Create New Project ><br>OVERVIEW<br>ACTIVE PROJECTS i= SAFETY COMPLIANCE ie) AVG. OPTIMIZATION [c}<br>14 szitismontn 98.2%9  | sion 89%9<br>ACTIVE FLOOR PLANS = Filter View All Al INSIGHT FEED<br>[| 4 Optimization suggested for<br>OOOO ng<br>OOO noooo sre<br>A. Fire code violation detected<br>Wedding Event Floor Plan Global Tech and Innovation Expo Center ting RA 9514 clearance requirement<br>Immediate<br>Occupancy: 769 Stable Occupancy: 2,234 Violation ‘reekactionrequirec<br>ooo ———-_——__—_—_ Remediate Now<br>RECENT ACTIVITY Tip: you can export safety audit logs directly to<br>POF from Project Statistics & Reports.<br>@ Bryce Mendez generated a compliance report for Wedding Event Floor Plan. 10 min ag<br>© Constraint Analysis flagged an exit clearance violation in Global Tech Expo Center. fT<br>@ Bryce Mendez created a new project — Barangay Fiesta 2026. ra<br>© Simulation run completed for TechSummit — Hall B, Phase 2. vs ag<br>@ Bryce Mendez duplicated Wedding Event Floor Plan for a new date. y<br>@ Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
Start a New Projecte x<br>Choose how you'd like to set up your venue layout.<br>o Al — Capture Venue Photos Recommended<br>Photograph the 4 comers of your space. VenFlo estimates the room outline<br>and generates a starting layout you refine with a chatbot.<br>3 ManualStart from Setupa blank canvas and place walls, structures, and fumiture yourself.<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects Regulations Settings<br>New Project - Al Layout Setup<br>6 Project Details————— @ Capture & Generate Layout 3 Review& Confirm<br>Capture Your Venue Space<br>Standnear the entr and photograph each cornerof the enclosed area. VenFlo estimates the<br>room outline and dimensions from these four shots.<br>©_ Layout generation is an estimate. VenFlo infers wall boundaries and scale from your photos and known room area. You can adjust the shape manually before finalizing the project.<br>CornerTap each tilePhotos to capture o uploada photo. Al are required. CaptureFollowthis order Guidefor the most accura<br>Corner 1— Front-Left Corner 2— Front-Right H H<br>1 @ entrance, facing the f<br>6) 6) 2 Move clockw turing ¢<br>Corner ap 3—to  Back-Rightcapture Corner4— Back-Leftpture 3. Keepthe floor andceilingli le in<br>4 Avoid they distort<br>wall angh<br>VENUE TYPE APPROXIMATE FLOOR AREA (SQ. M)<br>Banquet Hall 216<br>€ Back Skip, start blank instead<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects Regulations ~—_Settings (<br>New Project - Ai Layout Setup<br>Cv) Project Details ————— e Capture& Generate Layout 3 Review & Confirm<br>® - 100% + © Layout generated from4 photos Regenerate<br>t Chat Assets<br>GENERATED ROOM OUTLINE — EST. 18.0m x 12.0<br>+ Back to Capture Adjust Manually Continue to Review ><br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects = Regulations _ Settings<br>New Project - Al Layout Setup<br>Cv) Project Details. —————— Cv) Capture & Generate Layout. ——— 3) Review & Confirm<br>Review & Confirm<br>Check the generated layout summary below. You can still go back and adjust before creating the<br>project.<br>Venue Summary<br>ESTIMATED DIMENSIONS ROOM SHAPE<br>18.0m x 12.0m (approx. 216 sq. m) Rectangular, single enclosure<br>Placed Assets<br>© This creates the project as a draft. You'll still be able to open it in the Layout Editor any time to fine-tune placement and re-run compliance checks.<br>— Back to Layout Continue to Layout Editor Confirm & Create Project<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings (<br>MENU ; 5<br>1m Omiew All projects across your organization, in one place<br>= Project List Q Se h projects by name lo on. > Filter _= a<br>Q Notifications<br>Status Project Name Location Event Date Safety Score Actions<br>© Safe Wedding Event Floor Plan Cebu Grand Ballroom Aug 14, 2026 — 6% B wl:<br>© Violation Global Tech and InnovationExpo Center SMX Convention Center Sep 2, 2026 —~~ 58% Bij m|/:<br>ew Barangay Fiesta 2026 Mandaue Sports Complex Oct 20, 2026 —- 79% Bom):<br>© Safe TechSummit — Hall B Ayala Center Cebu Nov 5, 2026 — 9% Aa mh :<br>@ Brycebrycem@verMendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO (<br>MENUB Overview NotificationsAutomatedSartalerts across all your active projects VY Markas All Read :<br>= Project List [au @ | Critical 7) == Warming info 2<br>Q Notifications<br>A. Spatial Violation criricat ii<br>Compliance Threshold Reached , 47 mir<br>© View on Map Dismiss<br>fo) Regulatory Guidance INFO 1 hr age<br>® See Regulation Dismiss<br>| 5 Stakeholder Update Broadcast INFO<br>@ Brycet Mendezrf<br><!-- End of picture text -->



<!-- Start of picture text -->
(9) VENFLO Dashboard Wedding Event Floor Plan v Regulations Settings<br>MENU Project List / Wedding Event Floor Pian<br>Layout Editor 1D Snapshot<br>| Layout 56 e Q wx Q ww 4 Auto-Arrange / Export Continue1 to ClearConstraint Analysis Canvas/Reset ><br>Constraint LAYERS Asset Properties<br>Analysis Walls & Structure oF A GRAND BALLROOM — MAIN HALL —— VENUE TYPE<br>e Round Tables (x10) © Banquet Hall<br>AnalyticsFos suifettStagejuffet Line @q {__ __} SEARCH ASSETS<br>9> Photo Booth 2 Search furniture, structure<br>Simulation E FURNITURE & SEATING<br>SELECTION<br>andle on a single a<br>Sististice r yet sse c @ © Round Table Rectangular Table<br>H | Chair Sofa/ Lounge<br>Round Table<br>05 - 90°: dia 1.5m 0 oO<br>G) G) G) —_—Podium BuffetTable<br>‘Wall Door<br>Oo Oo<br>Window Stage<br>184m | E<br>Qu @ Booth Stairs<br>Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Wedding Event Floor Plan v Regulations Settings (<br>MENU Project List / Wedding Event Floor Pian<br>Constraint Analysis ~ ValidatePath Clearances / Trace Egress Travel Distance © Export BFP-Compliant Audit (PDF)<br>Layout OCCUPANCYAssemitnyCLASSIFICATION= Concentrated (a) [ O ikBlecher; 86%SAFETY— OverallCOMPLIANCElayoutSCORE& space compliance<br>Constraint<br>Analysis SUMMARY FINDINGS GRAND BALLROOM —LIVE OVERLAY  MAIN HALL -MARKERS ONLY, NO VIOLATION LIST 3 active<br>@ 4 769 2 4 Critical— Exit Clearance<br>few Aland barnes OBSTRUCTIONS Buffet line 2m from Exit B, minimum required 5m<br>Analytics Viewon plan ><br>SimulationQ RULES sp.PANEL &TableWarning 04 € — TableAisle07  Widthaisle is 1.1m, minimum<br>ExitpelagineClearance i -— vieslew on plan><br>Statistics Srcaiee: Peewe: vicutes<br>Aisle Width 4 Critical— Egress Obstruction<br>Below this = violatior Viewon plan ><br>m ASKA RULE — NLP QUERY<br>seen pet<br>No — Exit Clearance rule requires a<br>VIOLATION HISTORY Loo minimum 5m gap betweenany food stall<br>and an exit. Anything closer is flagged as a<br>© Exit clearance violation flagged near Exit violation.<br>B<br>* Aisle width warning between Table 04 and<br>Table 07.<br>® Stage clearance violation resolved after<br>asset move<br>terday, 415 PM<br>@ Buffet line flagged for obstructing egress<br>path to ExitA a ae<br>Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Wedding Event Floor Plan v Regulations Settings<br>MENU Project List / Cebu Tech Summit 2026<br>Simulations ‘ D Export Run Continue to Flow Analyticsts ><br>Tayour EVENT TYPE / PHASE<br>1:30 — Lunch Break @ Simulating— Lunch Break<br>ConstraintAnalysis GRAND BALLROOM — MAIN HALL - LIVE SIMULATION + 60% target Event Config— Lunch Break<br>FOOD AREA<br>@ ‘SPAWN — MQiN EXIT CROWD DISTRIBUTION<br>Flow STAGE e e ue “ . wanes<br>Analytics .? © Food Area 60%<br>) —_<br>Serwulation (fi= \ f™ss maeo. * en H| ss)® Comfort Room 25%<br>\— yi ) \a J) {\—J) eiPe.r=et i|: @ Exit. 15%<br>Statistics (/\—_—, \: ) ( fos— \ ( Gin— ) Ck (/ —as ) Total: 100%— valid split<br>Se as ] \ ke os ) \ Si ondJ \=, ]<br>SPEED MULTIPLIER<br>‘a (fr %.|GR 7 ’ nu 0.5x for a sion<br>ed ' SPAWN POINTS<br>@ Main Hall Exit x<br>@ 23 active - 300 total for this phase<br>+ Add Spawn Point<br>EVENT TIMELINE 01:34:12/ 04:00:00<br>8:00 Reg 1 2. 3:15 Rush 5:00 Close<br>2 > PLAYBACK SPEED 05x | x | 2x ax * Clear Active Crowd<br>Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
(9) VENFLO Dashboard Wedding Event Floor Plan v Regulations Settings<br>MENU ProjectFlowList Analytics/ Cebu Tech Summit 2026 + Export v Back to Simulation €<br>Eayour SIMULATIONHil LeriviinalRUN @) teeatmap overtay Low High Frozen snapshot— Lunch Break run<br>ConstraintAnalysis > GRAND BALLROOM — MAIN HALL-POST-RUN SNAPSHOT Stats Charts<br>@ PROn ames: RUN STATISTICS<br>AnalyticsFlow STAGE © AVG. TIME TO REACH FOOD AREA<br>9 45s<br>Simulation ‘aia vin at iain Has<br>Statisticshe © “OF CROWD THAT REACHED ZONE<br>70%<br>210 of 300 attendees<br>8% MAX CROWD COUNT (SINGLE ZONE)<br>86<br>Food area entrance — above comfortable<br>density<br>RESTHBOMS > _ DISTANCE TO NEAREST EXIT<br>12m<br>Heaviestentrance — congestion crowd density at the foodstayed area above Fre area tion. poin<br>comfortable levels for most of this phase. sh<br>Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings<br>MENU<br>G Fire rerences Code FireHf  Code for Event Floor Plans:. RA 9514 & NFPA 101<br>Reference<br>g ComplianceGuidelines pecialized compliance guidelines for assembly occupancy, event layouts, and temporary structures under<br>the Philippine Fire Code<br>ALL CHAPTERS LAYOUT & EGRESS EQUIPMENT PLACEMENT CLEARANCE<br>G) AssemblySection 10.2.8. Density+ Occupant & Seating Load Factors Overallbu Tech ComplianceSummit 2026  Score— Floo<br>Standing room areas require 0.65 sqm/person, while seated dining requires 1.4 sqm/person. For events exceeding 200 people,<br>all chairs must be bonded together in rows of 14 or fewer.<br>A A &, 200+ Capacity Rule 80 oe<br>(10| Egresssection 10.2.5:1 & Dead-EndExit Access Limits Occupant3 of Load4 checks passed<br>Dead-end corridors or pockets in event floor plans shall not exceed 6.0 meters in length. All paths of travel must lead directly to Within RA 9514 limit<br>an exit or a common path of travel. _ EgressMeets Widthminimum clearance<br>= : s Sri eye Fire Extinguisher Spacing<br>Signage & Lighting<br>». Fire Extinguisher Placement =—v<br>“S Section 10.3.4.2 + Equipment Placement<br>Portable fire extinguishers must be installed within 23 meters of travel distance from any point on the event floor, with a minimum Run Compliance Check<br>rating of 2A:10B:C per unit. 4 mater = :<br>iN h LEV MA A 23m Travel Rule<br>Run Check Now<br>Quick Reference: Occupancy Load Factors<br>Occupancy Type Area per Person (m?) Exit Width (mm) Status<br>Standing / Concert 0.65 1120 © Mandatory<br>Seated / Banquet 1.40 1120 © Mandatory<br>Exhibit / Trade Show 2.80 1830 2<br>Waiting / Lobby Area 0.28 1120 .<br>@ Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings (<br>MENU<br>G econ‘Reterenices complianceli GuideliGuidelines & Submissionubmission Checkliecklist<br>F) ComplianceGuidelines A guidedayout to finalwalkthroughsign-off. for bringing your event floor pian into full compliance before submission, from initia<br>Q Search guidelines by stage or keywor<br>Checklist Progress(17 of 2S items complete) 68% Submission Summary<br>¥ Pre-Event Planning Complete Stages Complete 2of5<br>Venue selection, capacity ment, permit scoping Items Remaining<br>© Confirm venue occupancy classification with local fire marshal Target Filing Date Aug 1, 2026<br>© Calculate maximum occupant load for each zone<br>v Floor Planpcbboaaredlneg Submissionnee) ; some Complete 0 Download Full Checklist (PDF)<br>©2 Map all egress paths and confirm dead-end limits © View RA 9514 Reference Guide<br>© Submit layout with dimensioned seating chart Continueto Stage3<br>rf hed<br>> FireextinguisherSafetyplacement SystemsalarmReviewcovera na Resume Checklist<br>© Verify extinguisher travel distance = 23m<br>4 Emergency Evecuanon as 7 ; Not Started<br>Designate and mark outdoo' mbly point<br>5 _ Final Sign-Off & Filing wna<br>File signed compliance certificate with permit offic<br>@ Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings<br>SETTINGS Account Settings. v Save All Changes<br>2 Account Settings Manage your profile, password, and active sessions<br>= Preferences<br>Profile<br>3 Simulation& Thekintonmain BIR-On you prnyecte ariel ACAIy i<br>Compliance Engine © 4 Upload New Photo Remove<br>FIRST NAME LAST NAME<br>Bryce Mendez<br>EMAIL ADDRESS<br>bryce.m@ventlo.io<br>Security<br>Password<br>Lastpasswordchanged 3 months ago. Changingyour password requires your current & Update Password<br>Two-Factor Authentication DISABLED<br>Current Session<br>ChromeMandaue city,on WindowsPH - Active Thisnov. Device<br>in] VenFlobu City, MobilePH » —Last  iOS active 2 day<br>ifari on mi<br>Revoke All Sessions<br>Revoke All Sessions.<br>Signs you out of every device, including this one. Use this if you suspect unauthorized access to your account.<br>@ Bryce Mendez Discard Changes v Save All Changes<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings i<br>SETTINGSAccount Settings SnerlodarsyControl ew Venkis looks, speeke, and notines you Cancel Changes<br>= Preferences<br>Date & Measurements<br>ve Simulation& settings aff w dat nd measureme displayed across your project:<br>Compllsnes Engine LANGUAGE DATE FORMAT UNITS<br>English MMI/DD/YYYY Metric (meters, sqm)<br>Monitoring Alerts<br>Push Notifications<br>Email Summaries<br>Compliance Criticality SMS Always on<br>DIGEST FREQUENCY<br>Real-Time Auditor<br>Per-Project Notification Muting<br>Finished nived projects here won't gene y alerts, re f your settingsal<br>WeddingCebu Grand EventBall  FloorComplet Plan 2026 Tonnes<br>Barangay Fiesta 2025 Giawane<br>+ Add a project to mute list<br>Om cman<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Projects v Regulations Settings &<br>SETTINGS2 Account Settings SimulationTune;: how strictly; VenFlo & Compliancechecks your layoutsEngineand how; newConfigurationsimulations“s start. ;: ResettoRecommended Defaults v Save All Changes<br>= Preferences ©__VenFio v1 uses a deterministic,rule-based engine for explainability and reliability. Machine-learning-based crowd prediction is plannedas future work.<br>Pn SimulationCompliance &Engine<br>Rule Sensitivity<br>Compliance Check Strictness<br>‘ 298 anything borderline; Lenient onlyf ans. Mostpl keep this on Standa<br>Occupancy Threshold Buffer 10%<br>Simulation Defaults<br>BASELINE SPEED MULTIPLIER DEFAULT ZONE-DISTRIBUTION TEMPLATE<br>1.0x (Standard) Even Distribution<br>Engine Status<br>Read-only information about the current rule engi<br>RULE ENGINE VERSION LAST RULE UPDATE ACTIVE RULE COUNT<br>v1.4.2 Jun 18, 2026 142<br>@ Active RA 9514 Am iment Syr 7 -<br>ResettoRecommended Defaults v Save All Changes<br>@ Brycebryce.m@verMendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Dashboard Wedding Event Floor Plan v Regulations Settings<br>MENU ProjectProjecti List / StatisticsCebu Techisti Summit & 2026 Reports © Exporte Raw Data scEv(CSV Generate Reportz =(PDF)<br>Layout LAYOUT ACCURACY o SAFETY COMPLIANCE fo] OPTIMIZATION 4<br>© 9, 9 9<br>Analysis ooo, — SS ——$———<br>now Historical Version Comparison<br>neice How each saved version of this layout has changed across edit<br>Simulation<br>a<br>Statistics<br>ul v2 v3 v4 (Current)<br>@ Layout Accuracy @ Safety Compliance @ Optimization<br>Version History<br>Version Saved Layout Accuracy Safety Compliance Optimization Change Summary<br>v4 (Current) Jul 2, 2026 96% as 91% ant 83% ao Widened dead-end corridor, added extinguisher near Zone C<br>v3 Jun 24, 2026 88% as 80% a12 74% as Rearranged seating rows to meet 14-chair bonding rule<br>v2 Jun 15, 2026 80% a10 68% 12 66% a6 Moved main stage to reduce standing density<br>vi Jun 5, 2026 70% 56% 60% Initial floor plan draft<br>Bryce Mendez<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO eHasvenr=iaaTEe : sat,Jul4,oz19PM =f<br>§8 Dashboard System Command Center<br>Liveplatform health, access activity, and th jes that need your attention right now<br>System Logs<br>Manage Accounts ACTIVE USERS az ACTIVE RULES (e) CRITICAL LOGS<br>Fire Code Rules 1:284 amaze 4G sstiemonn 7 Weeds review<br>= Display Management<br>Settings © AllSystemsSYSTEM STATUS Operational © 99.98%UPTIME (30D) © API142msavgLATENCY © QUEUED3 pendingJoBs<br>JUMP TO A MODULE < ><br>2) & ie) Q<br>System Logs Manage Accounts Fire Code Rules Display Management<br>Fu l audit trail of adminand system Overs em a c e s and c ser Configure occupancy lif ance Control wt n on venue signage<br>312 events today 7 flags need review 46 active rules 18 displays online<br>RECENT CRITICAL LOGS View All<br>Timestamp Event Severity Source Actions<br>Jay, 2:14 PM Failed 2FA verification (5 attempts) © Critical Auth Service — 203.177.4412 View Details<br>day Fire code rule override applied — Hall C © Critical Fire Code Module View Details<br>ay, 12:30 PM Account "Marcus Vane" blocked Manage Accounts View Details<br>ay, 11:47 AM API latency exceeded 500ms threshold © Critical System Monitor View Details<br>esterd: Ph Display node offline— Kiosk 4B Display Management View Details<br>Showing 5 of I 1o¢ Open System Logs ><br>a2) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
9 VENFLO System Logs S Refresh + Export CSV A Set Alert Threshold<br>&8 Dashboard<br>System Logs INGESTION RATE “ SYSTEM UPTIME fo) EVENTS TODAY a<br>Manage Accounts 38 + eventsinin 99.98%9 Lasr2000s 312 retitica<br>© FireDisplay CodeManagement Rules C auactivty Failed Logins Account Changes Fire Code Edits Critical Only + Save current filter<br>Settings L Sea t t {ress. = Filter<br>Timestamp Event Type Severity User IP Address Actions<br>Todai PM Failed 2FA verification (5 attempts) © Critical unknown 203.177.4412 View Details<br>c 2M Fire code rule override applied — Hall C © Critical Bryce Mendez 110.54,88.201 View Detaits<br>Today, 12:30 PM Account "Marcus Vane" blocked System Administrator 136.158.12.4 View Details<br>Te 4 API latency exceeded S00ms threshold © Critical system internal View Details<br>Today, 10:02 AM New administrator role assigned © Info System Administrator 136.158.12.4 View Details<br>Yesterday PM Display node offline — Kiosk 4B - system internal View Details<br>erday, 4:18 PM CSV export generated — 1,284 user records © Info Bryce Mendez 110.54.88.201 View Detaits<br>a2) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
88 Dashboard<br>TOTAL USERS R ACTIVE SESSIONS fo] ACCOUNT FLAGS A<br>System Logs<br>& Manage Accounts 1,284 srs tnicwoor 84 sittenow 7 =<br>Fire Code Rules<br>:S Display Management sr nts by il, oF F = Filter<br>Settings C1_ :Aocoune Role status Last Active Actions<br>{ mv fous ere, Event Planner Today, 2:14 PM Block Audit Trail<br>{ Rap Rane ANveraye Event Planner Yesterday, 9:40 PM Block Audit Trail<br>Oo ima) Btyos Mender System Administrator © Active Today, 1:52 PM Block Audit Trail<br>O ey Kacey Event Planner © Active Today, 12:10 PM Block Audit Trail<br>@ Le Caute Porenen Event Planner © Blocked 3 days ago Unblock Audit Trail<br>Oo Ey Anckes tines Event Planner © Active Today, 9:05 AM Block Audit Trail<br>Oo as) iRSsWador Event Planner * Active Yesterday,4:18 PM Block Audit Trait<br>a‘e ) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Fire Code Rules Management = os14Rulesetva.2 & ViewHistory _Rollbackto Previous Version<br>t € System Administrator \ 6, 3:20 PM 6 act € c<br>EB Dashboard<br>System Logs Edit Parameters Chang fore commit Review & Commit Changes ) char<br>Manage Accounts<br>Exit Clearance Minimum Bo) eis<br>O Fire Code Rules . f ' ™ ’ _ ie rs :<br>= Display Management Aisle Width Minimum 12 meters<br>Settings Discard Changes<br>Occupant Load Factor 065 | pim<br>Max Travel Distance to Exit 4s nieberé<br>Fire Lane Clearance<br>Corridor Width Minimum 18 Bale<br>Safety Metrics R 7 f 7 c<br>5 Occupancy Classification Rules 12. Enforced<br>a Egress & Clearance Rules 18 Enforced<br>i} Struct A Low mules ; 9 Enforced<br>A Assembly Sheoue Overtaee ; 7 ~~ Enforced<br>2 ) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Display Management PTE Create New Venue Type<br>8 Dashboard<br>TOTAL ASSETS 88 VENUE TYPES Mm DISPLAYS ONLINE oOo<br>System Logs<br>Manage Accounts 86 saiticmontn 14 sitiemonts 18 6 stsyncea<br>Fire Code Rules<br>Assets Management a<br>© Display Management Furnitur iC v F avails ha [ a = nee<br>Settings<br>©__ Round Banquet Table (10-seater) Furniture O18Mm mi i: Edit Delete<br>©_ Rectangular Conference Table Furniture 2.4m*1.0m nue type Edit Delete<br>6 Stage Platform Module Structure 4mx2mxim ni Edit Delete<br>© Barricade Fence Panel Structure 2mxlim 1 se type Edit Delete<br>O Digital signage Kiosk 43" Signage 0.6m * 15m enue type Edit Delete<br>x Exit Directional Sign Signage 0.3m 0.4m lav > Edit Delete<br>© LED Wall Panel Structure 0.5m*x0.5m 3 c Edit Delete<br>Venue Type Management ——<br>Wedding Reception Hall Indoor " € Duplicate Edit Delete<br>Corporate Conference Indoor a! 5 e Duplicate Edit Delete<br>Outdoor Concert Grounds Outdoor 6 Duplicate Edit Delete<br>Trade Show Floor Indoor z: 2 5 Duplicate Edit Delete<br>Basketball Sports Event Indoor 5 asset: A € Duplicate Edit Delete<br>Beach Festival Setup Outdoor a! uf Duplicate Edit Delete<br>Be ) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Admin Settings iene Chates<br>Configuration Suite y in<br>68 Dashboard<br>RULE SET VERSION ° VALIDATIONS TODAY v ENGINE STATUS °<br>System Logs<br><4Manage Accounts V4.2.1 vprouste 312 0.x passed ACtiIVE | « cunning normaty<br>Fire Code Rules<br>© Display Management SystemP rfPreferences lanner and admis 1<br>> Settings Default Measurement Units System Time Zone Default Export Format<br>Meters (GMT+8:00) Asia/Manila PDF<br>Session Timeout 30 minutes<br>Email Notifications<br>Maintenance Mode Banner<br>RuleF Enginep Healthfidation & Diagnosticsengine — st nr<br>@ Fire Code Constraint Rules lod<br>@ Capacity& Occupancy Rules Jeal<br>Egress Path Simulation Rules leeds ravie<br>@ Signage& Display Placement Rules Joal<br>Security & Access<br>Require Two-Factor Authentication t @)<br>Restrict Admin Access by IP Allowlist<br>SystemBackups, & storMaintenancenc m log housek<br>System Backup<br>& Last|  fult guration pleted char J 6a N mmended before ar Backup Now<br>Flush System Logs<br>Permanently ae er than ion window, T Flush System Logs<br>2) System Administrator fg __ Storage6 used Usageof located Emlag storey r 2<br><!-- End of picture text -->



<!-- Start of picture text -->
© VENFLO Back to Setting:<br>Admin Profile<br>ersonal a c ount separate ystem-w yuratic<br>88 Dashboard<br>2) System Logs Profile Details<br>Manage anagiAccountsun First Name Last Name<br>Fire Code Rules a System Administrator<br>Display Management System7  AdministratornF Email Address<br>Settings< bryceweenieelich78@gmail.com<br>n Jan 14, 2026 a ‘ “ ‘<br>sst t logi Jul 44, 2026 Update Profile,<br>T tor auth Enabled<br>Change Password<br>Updating your password will sign you out of all other active sessions on this account.<br>Current Password<br>New Password Confirm New Password<br>Update Password<br>2) System Administrator<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41<br><!-- End of picture text -->



<!-- Start of picture text -->
all<br><!-- End of picture text -->



<!-- Start of picture text -->
A VENFLO<br><!-- End of picture text -->



<!-- Start of picture text -->
=<br><!-- End of picture text -->



<!-- Start of picture text -->
Plan your next event safely — effortlessly.<br><!-- End of picture text -->

## Make your next event safe, effortless, and stress-free. 

VenFlo is a web-based spatial optimization platform 

9514 before setup ever begins. 



<!-- Start of picture text -->
Create your account<br>2.4K+ 142 96%<br>Plans checked Fire code rules. Avg. compliance<br>THE WORKFLOW<br>Four steps, in order<br>01) DesignDrag structures and seating onto a scaled canvas.<br>Analyze<br>Every exit and aisle gets checked against active fire<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 nl<br>VENFLO<br>Venue flow simulation & fire code compliance<br>EMAIL<br>bryce.m@ventla.io<br>PASSWORD<br>Show<br>a] Remember me Forgot password?<br>OR<br>G Google @) Facebook<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 ull<br>VENFLO<br>Venue flow simulation & fire code compliance<br>FULL NAME<br>COMPANY / ORGANIZATION<br>EMAIL<br>PASSWORD CONFIRM<br>By registering you agree to VenFlo's Tenms of Service and Privacy<br>Policy,<br>Already have an account? Leg In<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 ll<br><<br>iw<br>Forgot your password?<br>Enter the email on your VenFlo account and we'll senda<br>link ta reset it.<br>EMAIL<br>bryce.m@venflo.io<br>Send Reset Link<br>Remembered it? Back to Log In<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 vt] =)<br>© VENFLO ®<br>Hi, Bryce W<br>= Offline — showing last synced data (2 min ago) °<br>é 4y<br>Welcome to VenFlo — plan smarter, build<br>safer.<br>Create New Project > | @ PREMIL ]<br>S__LL_A__-__—SSSS<br>ACTIVE PROJECTS CRITICAL ISSUES NEEDS REV<br>635<br>QSearch projects > Filter<br>@® Active Needs Review Critical c<br>YOUR PROJECTS<br>Cebu IT Park Convention<br>® 2 Critical<br>Waterfront Wedding Pavilion<br>* Needs Review<br>Ay | @) 29°<br>Dashboard Propects Regulations Sattings<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 wl] ><br>© VENFLO a €)<br>Hi, Bryce |<br>* Offline — showing last synced data (2 min ago) .<br>Welcome to VenFlo — plan smarter, build<br>safer.<br>Create New Project ><br>ACTIVE PROJESTS CRITICAL ISSUES NEEDS REV<br>6 3 5<br>Start a New Project ;<br>Al — Capture Venue Photos<br>RECOMMENDED<br>Phetagraph the 4 comersof your space, Wank<br>Manual Setup<br>a ian) 0 28:<br>Dashboard Projects Regulations Settings<br><!-- End of picture text -->



<!-- Start of picture text -->
oat vill ><br>< Capture Your Space<br>New Project- Al Layout Setup<br>1 © captures cencrate F]<br>Capture Your Venue Space<br>Stand near lhe entrance and photograph each corner af the<br>room. VenFlo estimates the outline and dimensions from these<br>four shots,<br>() Layout generation is an estimate. You can adjust the<br>shape manually before finalizing the projrct<br>Corner Photos<br>aquired,<br>} (so)<br>Comer 1 Corner 2<br>Front-Left Front-Right<br>Tag bo capbure Tap to capture<br>Comer 3 Comer<br>Back-Right Back-Left4<br>Tag bo capbure Tap to capture<br>Capture Guide<br>Follow this arder for the most accurate outline.<br>Skip, start blank instead<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 al<br>< son enue 4<br>Stand at the entrance and photograph the top-left<br>corner<br>fram vith where the ‘allmeets thefi<br>g () s<br><!-- End of picture text -->



<!-- Start of picture text -->
Generating Layout<br>New Project - Al Layout Setup<br>1 f 2) Capture & Generate |<br>Generating Your Layout...<br>VenFlo is analyzing your 4 commer photos to<br>r y<br>eo Analyzing comer photos<br>eets) Detecting walloo boundaries<br>Estimating room dimensions<br>Preparing your canvas<br><!-- End of picture text -->



<!-- Start of picture text -->
mat a<br>¢ Layout & Assets<br>Now Project Al Layout Setup<br>1 2) Capture & Gennrate a<br>Canvas Chat Assets<br>a - wmo% + ® Layout ready<br>t GENERATED ROOM OUTLINE — EST. 1.0m = 12.0m<br>Empty room — use the Chat tab to tell VenFlo what to ached<br>© Regenerate from same photos<br>Open Editor. BETntinue ~ to Revieweule<br><!-- End of picture text -->



<!-- Start of picture text -->
Be ot] a)<br>¢ Review & Confirm<br>Hew Project - Al Layout Setup<br>© — O— O wien<br>Review & Confirm<br>Check the generated layout summary below. You can still go<br>pack and adjust before creating the project.<br>Venue Summary<br>Based on your 4 captured corns ofog<br>ESTIMATED DIMENSIONS ROOM SHAPE<br>18.0m * 12,.0m Rectangular<br>Placed Assets<br>verything added through the Al chatbot in the previows step.<br>Ho assets were added the room will be created empty.<br>@ This creates the Projectas a draft, You can open it in the<br>Layout Editar any fine to fine-tune placement,<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 al<br>‘ Cebu Tech Summit 2026 a<br>Grand Ballroom — Main Hall<br>© Lunch Break run * Frozen— 3:45 PM, Jul 3<br>GRAND BALLROOM — MAIN HALL - POST-RUN SNAPSHOT<br>» Pinch. to zoom: tap a marker +<br>“ to lnspect<br>PF Flag Issue<br>@ Heatmap Low 2 High<br>tf 6 ¢) 59ereswhe<br>Dashboard Projects Regulations Settings<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 al<br>é ComplianceCebu Tech Summit Report2026 oe<br>Overall Compliance<br>85% Last evaluated Jul 3, 2026 - 3:45 PM<br>SCORE<br>® Good Standing<br>2 3 14<br>CRITICAL MODERATE PASSED<br>ALL CHECKS 2 total<br>Aisle clearance width Passed<br>All rows. meet the racommended 1.1m minimum aisle width.<br>NFPA 101 §7.3<br>Crowd density near food area Moderate<br>Peak count of 86 exceeds comfortable density threshold.<br>RA 9514 §6.2<br>Export Audit Summary<br>Share directly with the inspector on-site<br>al Cebu_Tech_Summit_Compliance.pdf1.4 MB Generated Jul 3, 2026<br>OD 8 0 2<br>Messages Email Save to Files Copy Link<br>Cancel<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 vt! ey<br>< Notifications Mark all read<br>@® Critical Compliance sync<br>TODAY<br>. Critical violation detected<br>& Exit width below minimum flagged on Cebu IT<br>Park Convention.<br>10 min ago<br>‘ve Sync conflict needs review<br>4 teammate edited Waterfront Wedding Pavilion<br>on web while you were offline,<br>32 min ago<br>sa MandaweCompliance Sports score Complex improvedFair is mow fully<br>compliant at 96%,<br>2hragoa<br>YESTERDAY<br>2) LayoutFloor planEditor updatedchanges for Ayala Central Bloc<br>Launch are ready ta view.<br>Yesterday, 4:12 PM<br>& Review requested<br>BFP inspector flagged 2 items for Cebu IT Park<br>Convention.<br>Yesterday, 11:05 AM<br>Ps All blueprints synced<br>a 3 cached blueprints synced successfully while<br>online.<br>Yesterday, 8:47 4M<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 wl<br>< Offline Blueprint Sync tse<br>#\ 1projectsync conflict on web — whilea teammate you wereeditedoffline.a No Review<br>changes have been overwritten.<br>Last synced 14 min<br>bay ago Sync Now<br>ed 3 blueprints cached - 2 y<br>synced - 1 conflict<br>CACHED BLUEPRINTS<br>Cebu IT Park Convention<br>4 Synced 14 min aga - 2.1 MB Open<br>@ Synced<br>Waterfront Wedding Pavilion<br>Fj Edited offline 22 min ago - 1.8 MB Resolve<br>® Conflict<br>Mandaue Sports Complex Fair<br>ma Awaiting connection +» 3.4 MB Open<br>® Pending Sync:<br><!-- End of picture text -->



<!-- Start of picture text -->
9:41 al<br>< Regulations<br>85 70 Overallactive projectsFire Code- RACompliance 9514 & NFPAScore across 101  your<br>Q Search RA 9514 / NFPA 101<br>taut ) Pinned Layout & Egress Equipment P<br>CODES& STANDARDS 19 results<br>Minimum Exit Clear Width Mandatory<br>Exits must maintain a clear width proportional to rated<br>oc cupant capacity,<br>RA 9514 §6.5 Pin<br>Comfortable Crowd Density Mandatory<br><!-- End of picture text -->

###### Comfortable Crowd Density 



<!-- Start of picture text -->
Close<br><!-- End of picture text -->

Zones must not exceed the density threshold that impedes safe egress flow, Applies to all assembly occupancies over 200 rated capacity. 



<!-- Start of picture text -->
CODE REFERENCE<br>RA 9514 §6.2<br>CLASSIFICATION<br>Mandatory<br>CAPACITY RULE<br>5 4 persons / m* in circulation zones<br>Full editing of active validation rules happens in Fire Code Rules<br>Management on web.<br>Aj iam O 79:<br>Dashboard Projects Regulations Settings<br><!-- End of picture text -->



<!-- Start of picture text -->
o:41 al =)<br>q Settings<br>Bryce Mendoza<br>Event Planner<br>bryce.m@venflo.io<br>PROFILE<br>FIRST NAME<br>Bryce<br>LAST NAME<br>Mendoza<br>EMAIL<br>bryce.m@venflo.io<br>SECURITY<br>a Change Password<br>Last updated 3 manths aga<br>Two-Factor Authentication<br>Extra security on log in<br>@ evoke All Sessions<br>Sign out of all other devices<br>ALERTS & DATA<br>Push Notifications<br>rf 6 2) ae<br>Dashboard Projects Regulations Settings<br><!-- End of picture text -->



<!-- Start of picture text -->
—<br><!-- End of picture text -->



<!-- Start of picture text -->
os<br>a af<br><!-- End of picture text -->

os a af 

114 

Here, they can input natural language commands to have the Heuristic Solver automatically arrange hundreds of assets from the Pro Asset Library according to strict RA 9514 clearances. 

The workflow then moves into high-fidelity analysis. Unlike free users, Premium users have full access to the Simulation module, where they can configure attendee spawn points and run Agent-Based Modeling (ABM) to watch live crowd movement. This leads to the Flow Analytics page, where the user can toggle 2D Density Heatmaps and view calculated RSET vs. ASET evacuation data. If bottlenecks are found, the user uses the AI Auto-Fix solver to resolve all spatial violations with one click. The sequence concludes at the Project Statistics & Reports page, where the user analyzes version history before utilizing the most critical feature: the Export BFPCompliant Audit. This generates a high-resolution, multi-page PDF/DXF report containing technical blueprints and legal citations for immediate submission to the Bureau of Fire Protection. 



<!-- Start of picture text -->
a<br>Pee<br>| s =<br>sina<br>aes a ~<br>° EET ° =<br>&. o=<br><!-- End of picture text -->



<!-- Start of picture text -->
=<br>—_ = =a o= —-<br>ani essa ae —= =<br>a — 4 a<br>;<br>a<br>= | ' a<br>—_—s = C) — —<br><!-- End of picture text -->

117 

This storyboard highlights the "Advanced Field Utility" workflow for professional users on-site. The sequence begins with biometric login, leading to a dashboard where Offline Blueprint Sync is fully enabled, allowing the user to work in convention halls without Wi-Fi. The user immediately enters the AI Venue Capture flow. Following the Capture Guide, they use the Camera Capture interface to shoot the venue's four corners. They monitor the Generating Layout screen as the AI identifies walls and doors in real time. After the Review & Confirm screen, the newly scanned digital twin is saved to the cloud. 

The sequence continues as the user walks the floor using the Interactive Floor Plan Viewer. They can overlay 2D Density Heatmaps on the map to visualize where crowds will cluster in the actual physical space. A major inclusion in this tier is the Flag On-Site Issue action: the user spots a physical pillar not in the plan, takes a photo, drops a pin at the exact coordinate, and syncs it to the web editor for the office team to adjust. Finally, the user meets with a fire safety inspector and opens the Mobile Compliance Report. Because they have full access, they use the Share Sheet to immediately export and send the official BFP Audit PDF via email or messaging. This completes the workflow by turning the mobile device into a powerful tool for on-the-spot legal certification and field-to-office collaboration. 



<!-- Start of picture text -->
===<br>Makestress-free.safe,ariaod effortless,your next eventandii eterna= a TEI- i cee—<br>= ar = : e@ |=— -<br>a a - — <— =<br>a ee =<br>a<br><!-- End of picture text -->

119 

changes, each traceable to a user, timestamp, and IP address. Manage Accounts lets the system admin review flagged activity — such as repeated failed two-factor attempts or logins from unrecognized locations — and take bulk action to block, unblock, or reassign the role of any account across the platform. 

The storyboard continues into Fire Code Rules Management, where the system admin configures the occupancy, clearance, and egress thresholds enforced across every live project, staging each change in a review area that shows an old-versus-new diff before it can be committed and propagated. From there, the flow proceeds to display management, where the system admin maintains the shared library of furniture, structures, and signage assets, as well as the pre-built venue-type templates planners choose from when starting a new project. Separately, the Command Center also branches into Admin Settings, a configuration suite covering system-wide defaults, rule-engine health diagnostics, and security policies such as mandatory two-factor authentication and IP allowlisting for all system admin; from Admin Settings, the system admin can proceed to their own Admin Profile to update personal account details or change their password, a deliberately separate, lower-risk action from editing platform-wide rules. 

Through this sequence, VenFlo's administrative web application gives the system admin full oversight of the platform's safety-critical configuration—user access, fire code parameters, shared content, and system health—with every action logged and every irreversible change gated behind explicit confirmation. 

###### **Database Design** 

This section refers to the process of creating a detailed data structure for storing, managing, and organizing data in a database management system (DBMS). It involves designing the layout, relationships, and rules that govern how data is stored and accessed within the database. 



<!-- Start of picture text -->
Pk| Systog1D SyslogTpe | fs<br>PK|Capture 1D SysLog_Message<br>Proj_ID FK| SysLog_Source Text<br>contains: Capture_Method SysLog_IPAddres Fuser __<br>7 Capture_DefaultHe SysLog_Timesta PK|User ID PK/NotiiID<br>Pk|Photo Capture_Generate User_FirstName FK| User_ID<br>Fk]  ID | Capture_OverallC q User_LastName | Notif_Type<br>Capture_ID Capture. CreatedAbo own User_Email ecenes—ee | Notif_Severity<br>Photo_CornerLabel has User_Password Notif_Message<br>Photo_URL = project) User_Type Notif_ReadFlag<br>Photo_ConfidenceScore User_Status Notif_CreatedAt<br>Photo_ReferenceUsed PK[Proi | User_CreatedAt<br>Photo_UploadedAt FK| Owner_ID =<br>S Pro Venveype Px[vin |<br>Proj_EventDate generates Proj_ID PK]Frcode ID<br>— c Proj_Status o Freode_ID Frcode_Metric<br>Pal Shaki PK|AsstPFK| Project_IDID Proj_ i OptimizatioSafetyScore Vivi tn_ XY o—refel Frcode_ VersionValue<br>Proj_ID FK| Asset_ID Proj_CreatedAt runs Vitn_Description FK| Frcode_Updatedg<br>Far_ID AsstP_X Vitn_ResolvedFla| Frcode_UpdatedA<br>Shrik_Token AsstP_Y uses Vitn_DetectedAt<br>Shrik_PasscodeHash AsstP_ Rotation<br>Shrik_lsActive R<br>Ah PK/votye10 | = PKiDSim PKFarid<br>[F Vntyp_StructuralQ FK| Proj_ID FK| Sim_Run<br>PK| AssetAsset10 Vntyp_ MN a xCapacme Si m_Zonm_Ev e DistribntPhase produces Far_ AvgTimeToZ¢HeatmapUR'<br>Assel_Name FK| Vntyp_CreatedBy Sim_SpeedMultip Far_MaxCrowdCd<br>Asset_Category Sim_SpawnPoints Far_NearestExitD<br>Asset_Width Sim_RunAt Far_GeneratedAt<br>Asset_Length<br>Asset_BehaviorR<br>FK) Asset_Constraints PK|RotID<br>Asset_CreatedBy o€FK| Proj_ID<br>Rprt_Type<br>Rprt_Format<br>Rprt_FileURL<br>Rprt_GeneratedA<br><!-- End of picture text -->

121 

The Project entity is directly linked to the AssetPlacement entity, which records the exact coordinates, rotation, and asset type placed within each layout. AssetPlacements reference items from the Asset entity, which stores furniture, booth, and stage definitions managed by admins. 

The FireCodeRule entity stores versioned RA 9514 compliance thresholds maintained by admins. These rules are directly linked to the ComplianceViolation entity, which logs each instance where a layout breaches a specific rule, including its location and description. 

Simulation runs are created when planners execute a crowd-movement simulation for a project. These runs are tracked in the SimulationRun entity, which stores the event phase, zone distribution, and spawn point configuration. The FlowAnalyticsReport entity records the resulting heatmap and summary statistics, including average time to zone and peak crowd count, confirming the outcome of each simulation run. 

The Notification entity plays a crucial role in keeping users informed of key events such as compliance violations, threshold breaches, and regulatory updates. Each notification is connected to a specific user and is timestamped for easy tracking. 

The SharedLink entity enables secure, view-only sharing of project blueprints through unique encrypted links or QR codes. It belongs to a Project and can optionally reference a FlowAnalyticsReport, allowing stakeholders and inspectors to view a specific simulation snapshot without a VenFlo account. Security is provided through optional passcode protection and an active status that allows shared links to be revoked without deleting records. 

This ERD emphasizes the modular and interconnected nature of the VenFlo platform, where projects, assets, compliance rules, and simulations are closely integrated. This structure ensures efficient management and traceability of all activities across the platform, enhancing the user experience and ensuring safety compliance in event planning services. 

122 

###### **Data Dictionary** 

This section presents the data dictionary for the "VenFlo" application that documents all the data elements used within the system, providing detailed descriptions of each element, its attributes, and other relevant information. 

###### Table 7 USER 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|User_ID (PK)|INT|-|NOT NULL|Primary key, a<br>unique identifier<br>for the user|
|User_FirstName|VARCHAR|100|NOT NULL|User's first name|
|User_LastName|VARCHAR|100|NOT NULL|User's last name|
|User_Email|VARCHAR|150|NOT NULL|User's email<br>address|
|User_Password|VARCHAR|255|NOT NULL|Hashed password<br>credential|
|User_Type|ENUM|-|NOT NULL|User's role<br>(Planner, Admin)|
|User_Status|VARCHAR|50|NOT NULL|Account status<br>(active, blocked)|
|User_CreatedAt|TIMESTAMP|-|NOT NULL|Timestamp of<br>account creation|



Table 7 outlines the structure of the User table, which stores account information for both Event Planners and Admins. The User_Type field distinguishes role-based access, while User_2FA_Enabled reflects the mandatory two-factor step required for Admin accounts. The User_ID field serves as the primary key, uniquely identifying each user. 

123 

Table 8 

PROJECT 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Proj_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the project|
|Owner_ID (FK)|INT|-|NOT NULL|Refers to the User<br>(Planner) who owns<br>this project|
|Proj_Name|VARCHAR|150|NOT NULL|Name of the event<br>project|
|Proj_VenueType|VARCHAR|100|NOT NULL|Type of venue<br>selected (baquet,<br>exhibition, etc.)|
|Proj_EventDate|DATE|-|YES|Schedule the date<br>of the event|
|Proj_Status|ENUM|-|NOT NULL|Layout status (Safe,<br>Warning,<br>Violation)|
|Proj_SafetyScore|FLOAT|-|YES|Overall compliance<br>percentage|
|Proj_Optimization<br>Score|FLOAT|-|YES|Layout<br>optimization<br>percentage|
|Proj_CreatedAt|TIMESTAMP|-|NOT NULL|Timestamp of<br>project creation|



Table 8 outlines the structure of the Project table, which stores the core record for each event floor plan created within the "VenFlo" system. Every Project is linked to the Planner who created it through the Owner_ID foreign key, tying the record back to the User table. 

124 

Table 9 

SHAREDLINK 

|Column Name|Data Type|Field Size|Null|Description|
|---|---|---|---|---|
|Shrlk_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the shared link|
|Proj_ID (FK)|INT|-|NOT NULL|Project ID for<br>view-only access.|
|Far_ID (FK)|INT|-|YES|Snapshot of Flow<br>Analytics Report<br>(optional).|
|Shrlk_Token|VARCHAR|64|NOT NULL|Token for<br>URL/QR code.|
|Shrlk_PasscodeH<br>ash|VARCHAR|255|YES|Optional access<br>passcode.|
|Shrlk_IsActive|BOOLEAN|-|NOT NULL|Link validity<br>status.|
|Shrlk_CreatedAt|TIMESTAMP|-|NOT NULL|Generation<br>timestamp.|



Table 9 outlines the SharedLink table, which manages secure, view-only project sharing via tokenized URLs and scannable QR codes for external stakeholders. It supports hashed passcodes for restricted viewer authorization. When linked to a specific FlowAnalyticsReport, the record displays a frozen simulation snapshot rather than the planner's live, editable canvas to ensure layout consistency during on-site inspections. 

Table 10 ASSET 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Asset_ID (PK)|INT|-|NOT NULL|Unique identifier|



125 

|||||for the asset<br>(furniture/structure)|
|---|---|---|---|---|
|Asset_Name|VARCHAR|150|NOT NULL|Display name of<br>the asset|
|Asset_Category|VARCHAR|100|NOT NULL|Category (table,<br>booth, stage,<br>structure)|
|Asset_Width|DECIMAL|-|NOT NULL|Width in meters|
|Asset_Length|DECIMAL|-|NOT NULL|Length in meters|
|Asset_BehaviorRu<br>les|TEXT|-|YES|Interaction/<br>proximity rules for<br>the solver|
|Asset_Constraints|TEXT|-|YES|Safety-related<br>placement<br>constraints|
|Asset_CreatedBy(<br>FK)|INT|-|NOT NULL|Refers to the<br>Admin who created<br>the asset|



Table 10 defines the Asset table, which is managed by Admins through Display Management and consumed by Planners in the Layout Editor. It stores each asset's dimensions. The Asset_ID field is referenced by every placed instance of that asset across all projects. 

Table 11 

ASSET PLACEMENT 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|AsstP_ID (PK)|INT|-|NOT NULL|Unique identifier|



126 

|||||for the placed asset<br>instance|
|---|---|---|---|---|
|Proj_ID (FK)|INT|-|NOT NULL|Refers to the<br>project this<br>placement belongs<br>to|
|Asset_ID (FK)|INT|-|NOT NULL|Refers to the asset<br>type being placed|
|AsstP_X|DECIMAL|-|NOT NULL|X-coordinate on the<br>canvas|
|AsstP_Y|DECIMAL|-|NOT NULL|Y-coordinate on the<br>canvas|
|AsstP_Rotation|INT|-|YES|Rotation angle in<br>degrees|
|AsstP_UpdatedAt|TIMESTAMP|-|NOT NULL|Timestamp of last<br>position update|



Table 11 outlines the AssetPlacement table, which records the exact coordinates, rotation, and project association of each individual asset instance placed on a floor plan. This table is what the heuristic constraint solver reads from and writes to when auto-arranging or validating a layout. 

|||Table 12|||
|---|---|---|---|---|
|||VENUE TYPE|||
|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|



127 

|Vntyp_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the venue<br>template|
|---|---|---|---|---|
|Vntyp_Name|VARCHAR|150|NOT NULL|Name of the<br>venue template|
|Vntyp_Structural<br>Data|TEXT|-|YES|Encoded<br>wall/column/doo<br>r layout data|
|Vntyp_MaxCapa<br>city|INT|-|YES|Maximum<br>occupant<br>capacity for this<br>venue type|
|Vntyp_CreatedB<br>y (FK)|INT|-|NOT NULL|Refers to the<br>Admin who<br>created the<br>template|



Table 12 describes the VenueType table, which stores reusable venue floor-plan templates managed by Admins through Display Management. Planners select from these templates when starting a new project, rather than defining venue structure from scratch each time. 

128 

Table 13 

VENUE CAPTURE 

|**Column**<br>**Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Capture_ID<br>(PK)|INT|-|NOT NULL|Unique identifier for<br>the capture session|
|Proj_ID<br>(FK)|INT|-|NOT NULL|Refers to the project<br>this capture belongs<br>to|
|Capture_Met<br>hod|ENUM|-|NOT NULL|Capture method used<br>(Snap, Upload)|
|Capture_Def<br>aultHeightUs<br>ed|DECIMAL|-|YES|Venue-type default<br>ceiling height applied<br>as scale reference|
|Capture_Gen<br>eratedPolygo<br>n|TEXT|-|YES|Encoded coordinate<br>polygon representing<br>the estimated room<br>outline|
|Capture_Ove<br>rallConfiden<br>ce|ENUM|-|YES|System-computed<br>confidence level<br>(High, Medium, Low)|
|Capture_Stat<br>us|ENUM|-|NOT NULL|Review status<br>(Pending Review,<br>Confirmed, Adjusted)|
|Capture_Cre<br>atedAt|TIMESTAMP|-|NOT NULL|Timestamp when the<br>capture was<br>generated.|



Table 13 defines the VenueCapture table, which stores the outcome of a planner's four corner photo capture session, distinct from the reusable VenueType templates managed by Admins. It records the generated room polygon, the confidence level of the estimate, and whether the planner has reviewed and confirmed the layout before it becomes usable for compliance validation. 

129 

Table 14 

CAPTURED PHOTO 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Photo_ID (PK)|INT|-|NOT NULL|Unique identifier for<br>the individual<br>corner photo|
|Capture_ID (FK)|INT|150|NOT NULL|Refers to the<br>capture session this<br>photo belongs to|
|Photo_CornerLa<br>bel|ENUM|-|NOT NULL|Corner position<br>(Front-Left, Front-<br>Right, Back-Right,<br>Back-Left)|
|Photo_URL|TEXT|-|NOT NULL|Path to the stored<br>image in Cloud<br>Storage|
|Photo_Confiden<br>ceScore|FLOAT|-|YES|Confidence score of<br>geometry detection<br>for this photo|
|Photo_Reference<br>Used|VARCHAR|100|YES|Reference basis<br>applied (Default<br>Ceiling Height,<br>Detected Door, etc.)|
|Photo_Uploaded<br>At|TIMESTAMP|-|NOT NULL|Timestamp the<br>photo was uploaded.|



Table 14 outlines the CapturePhoto table, which stores each of the four individual corner photographs associated with a capture session, along with the per-photo confidence score and reference basis used for scale estimation. Low-confidence entries in this table drive the system's prompt for the planner to retake a specific corner rather than the entire sequence. 

130 

Table 15 

FIRECODE RULE 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Frcode_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the<br>compliance rule|
|Frcode_Metric|VARCHAR|100|NOT NULL|Metric governed<br>(occupant load,<br>aisle width, etc.)|
|Frcode_Value|DECIMAL|-|NOT NULL|Threshold value<br>for the metric|
|Frcode_Version|INT|-|NOT NULL|Version number<br>of this rule|
|Frcode_Updated<br>By (FK)|INT|-|NOT NULL|Refers to the<br>Admin who last<br>modified the rule|
|Frcode_Updated<br>At|TIMESTAMP|-|NOT NULL|Timestamp of<br>last rule update|



Table 15 defines the FireCodeRule table, which stores the RA 9514-derived compliance thresholds Admins manage through Fire Code Rules Management. Each rule change is versioned, supporting the rollback capability described in the UI specification, and is the source of truth that the Constraint Analytics engine validates layouts against. 

131 

Table 16 

COMPLIANCE VIOLATION 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Vltn_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the violation<br>record|
|Proj_ID (FK)|INT|-|NOT NULL|Refers to the<br>project where the<br>violation occurred|
|Frcode_ID (FK)|INT|-|YES|Refers to the rule<br>that was violated|
|Vltn_X|DECIMAL|-|YES|X-coordinate of the<br>violation marker|
|Vltn_Y|DECIMAL|-|NOT NULL|Y-coordinate of the<br>violation marker|
|Vltn_Description|TEXT|-|NOT NULL|Plain-language<br>explanation of the<br>violation|
|Vltn_ResolvedFl<br>ag|BOOLEAN|-|NOT NULL|Whether the<br>violation has been<br>resolved|
|Vltn_DetectedAt|TIMESTAMP|-|NOT NULL|Timestamp the<br>violation was<br>flagged|



Table 16 presents the ComplianceViolation table, which logs each individual rule 

violation detected by the Real-Time Code Auditing engine, including its location on the canvas and the specific rule breached. This table feeds both the red-pin markers in Constraint Analytics and the exportable audit PDF. 

132 

Table 17 

SIMULATION RUN 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Sim_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the simulation<br>run|
|Proj_ID (FK)|INT|-|NOT NULL|Refers to the<br>project being<br>simulated|
|Sim_EventPhase|VARCHAR|100|NOT NULL|Event phase label<br>(e.g., "1:30<br>Lunch")|
|Sim_ZoneDistri<br>bution|TEXT|-|NOT NULL|Encoded zone<br>distribution<br>percentages|
|Sim_SpeedMulti<br>plier|FLOAT|-|NOT NULL|Crowd movement<br>speed multiplier|
|Sim_SpawnPoin<br>ts|TEXT|-|NOT NULL|Encoded spawn<br>point coordinates|
|Sim_RunAt|TIMESTAMP|-|NOT NULL|Timestamp the<br>simulation was<br>executed|



Table 17 outlines the SimulationRun table, which stores the configuration and metadata of each live crowd-movement simulation a Planner executes, including the event phase, zone distribution, and spawn point settings defined in the Simulation screen. 

133 

Table 18 

FLOW ANALYTICS REPORT 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Far_ID (PK)|INT|-|NOT NULL|Unique identifier for<br>the analytics report|
|Sim_ID (FK)|INT|-|NOT NULL|Refers to the<br>simulation run that<br>this report<br>summarizes|
|Far_HeatmapUR<br>L|TEXT|-|NOT NULL|Path to the generated<br>heatmap image/data|
|Far_AvgTimeTo<br>Zone|FLOAT|-|YES|Average time to<br>reach a zone<br>(seconds)|
|Far_MaxCrowd<br>Count|INT|-|YES|Peak crowd count<br>recorded|
|Far_NearestExit<br>Dist|FLOAT|-|YES|Distance to the<br>nearest exit|
|Far_GeneratedA<br>t|TIMESTAMP|-|NOT NULL|Timestamp the report<br>was generated|



Table 18 defines the FlowAnalyticsReport table, which stores the frozen, post-run 

statistics and heatmap reference generated after a Simulation completes. This is the record viewed in the Flow Analytics screen and exported for reports or defense material. 

Table 19 

134 

NOTIFICATION 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Notif_ID (PK)|INT|-|NOT NULL|Unique identifier for<br>the notification|
|User_ID (FK)|INT|-|NOT NULL|Refers to the recipient<br>user|
|Notif_Type|VARCHAR|150|NOT NULL|Type (Spatial<br>Violation, Compliance<br>Threshold, Regulatory<br>Guidance, etc.)|
|Notif_Severity|ENUM|-|NOT NULL|Severity level<br>(Critical, Warning,<br>Info)|
|Notif_Message|TEXT|-|NOT NULL|Notification content|
|Notif_ReadFlag|BOOLEAN|-|NOT NULL|Whether the<br>notification has been<br>read|
|Notif_CreatedAt|TIMESTAMP|-|NOT NULL|Timestamp the<br>notification was<br>generated|



Table 19 presents the Notification table, which stores system-generated alerts delivered to 

Planners, covering spatial violations, compliance threshold breaches, and regulatory guidance updates, mirrored across both web and mobile. 

Table 20 

SYSTEM LOG 

135 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|SysLog_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the log entry|
|SysLog_Type|VARCHAR|-|NOT NULL|Log type (info,<br>warning, error,<br>critical)|
|SysLog_Messag<br>e|TEXT|-|NOT NULL|Log message<br>content|
|SysLog_Source<br>(FK)|INT|-|YES|Refers to the<br>User/source that<br>triggered the log|
|SysLog_IPAddre<br>ss|VARCHAR|-|YES|IP address<br>associated with<br>the event|
|SysLog_Timesta<br>mp|TIMESTAMP|-|YES|Timestamp of<br>the logged event|



Table 20 describes the SystemLog table, which records platform-wide activity for Admin review through the System Logs screen, supporting filtering by severity, type, and time, as well as CSV export for external handoff. 

Table 21 

REPORT 

136 

|**Column Name**|**Data Type**|**Field Size**|**Null**|**Description**|
|---|---|---|---|---|
|Rprt_ID (PK)|INT|-|NOT NULL|Unique identifier<br>for the generated<br>report|
|Proj_ID (FK)|INT|-|NOT NULL|Refers to the<br>project the report<br>covers|
|Rprt_Type|ENUM|-|NOT NULL|Report type<br>(Compliance<br>Audit, Flow<br>Analytics,<br>Project<br>Statistics)|
|Rprt_Format|ENUM|-|NOT NULL|Export format<br>(PDF, CSV)|
|Rprt_FileURL|TEXT|-|NOT NULL|Path to the<br>generated file|
|Rprt_Generated<br>At|TIMESTAMP|-|NOT NULL|Timestamp the<br>report was<br>generated|



Table 21 outlines the Report table, which consolidates all exportable outputs across the 

system, including BFP-compliant compliance audits, Flow Analytics summaries, and Project Statistics reports, in either PDF or CSV format depending on their use case. 

###### **Network Design** 

This section includes the planning and implementation of “VenFlo’s” computer network infrastructure. It involves evaluating, analyzing, and sizing the network to ensure it meets the needs of the application and its users. A well-structured network diagram representing the overall network architecture serves as a roadmap for physically assembling the network. 

**Network Model** 

137 

A network model is a conceptual framework that describes the architecture, components, and interactions within a computer network. It outlines how different devices and services communicate with each other to achieve seamless connectivity and efficient data transfer. 



Figure 57: **<u>Venflo Network Model</u>** 

The network model for "VenFlo" utilizes a cloud-centric architecture designed to facilitate real-time spatial optimization and collaborative event planning. The system consists of a cloudhosted application server, a dedicated AI heuristic optimization engine, and a database containing venue geometries, physical asset specifications, and fire safety regulatory codes. These core components are connected via a high-speed ISP gateway, enabling secure and rapid data transfer over the internet. 

Event planners gain access to the platform through a separate ISP or high-bandwidth cellular connections linked to the internet. This distributed setup ensures efficient data flow between the client-side 2D visualization interface and the backend processing modules. This connectivity allows users to generate automated, safety-compliant floor plans; perform real-time 

138 

regulatory validation; and visualize predictive density heatmaps, ensuring optimal safety and operational flow for high-density mass gatherings. 

###### **Network Topology** 

This section presents a visual illustration of network topology, which represents how devices and components are integrated into a computer network. The topology diagram shows the different links between network nodes and helps in understanding the data flow, addressing mechanism, and protocols for efficient data transfer. 



Figure 58: **<u>VenFlo Network Topology</u>** 

The network topology of the "VenFlo" platform centers around a centralized database and spatial computing server hosted in the cloud, ensuring efficient data storage and the high-speed 

139 

transmission required for real-time heuristic optimizations. Users access the platform through two primary channels: via an ISP router for desktop-based web interfaces used in designing complex layouts and running density simulations, and through mobile or tablet devices using WiFi or cellular data for on-site venue management and immediate safety inspections. This dual-access setup provides both the computational power needed for AI-driven design and the portable accessibility required for field-based compliance verification across various locations. The utilization of cloud services enhances system scalability and reliability, supporting the platform’s core functions such as automated asset placement, real-time fire safety validation, and predictive crowd flow heatmapping in high-density event environments. 

###### **Development/Construction/Build Phase** 

During the development phase, everything required to implement the project is organized. Regulatory authorities have issued verification, a timeline is developed, materials and tools are ordered, and instructions are given. 

###### **Technology Stack Diagram** 

The table shown below is the technology stack diagram, which includes the needed requirements and technology for the proposed system and is categorized into four sections: mobile application, web development, server, and future development 

Table 22 

TECHNOLOGY STACK 

|MOBILE<br>APPLICATION|WEB<br>DEVELOPMENT|SERVER/<br>DATABASE|AI MODEL/<br>ALGORITHMS|FUTURE<br>DEVELOP-<br>MENT|
|---|---|---|---|---|
|●JavaScript<br>●React<br>Native<br>●Expo<br>●Redux JS|●CSS<br>●Python<br>●JavaScript<br>●React JS<br>●FastAPI<br>●Python<br>●Konva JS<br>●Redux JS<br>●Socket.io|●PostgreSQ<br>L<br>●PostGIS<br>●FastAPI<br>●Google<br>Firebase<br>●Google<br>Firebase<br>Functions<br>●Google<br>Cloud|●Heuristic<br>Constraint<br>Solver<br>●Social Force<br>Model Engine<br>●Space Syntax<br>Engine<br>●RA 9514<br>Regulatory<br>Logic Engine<br>●OpenCV|●<br>iOS<br>Platform<br>●<br>COLMAP<br>●<br>ARKit /<br>ARCore|



140 

Storage ● Gemini API 

"VenFlo", an AI-powered spatial optimization and regulatory compliance platform for event floor planning, is built on a structured, scalable technology stack tailored for high-density venue management. The web application, which serves as the primary workspace for complex layout generation, is built with React.js and leverages CSS and JavaScript to create a responsive interface. To handle the mathematically intensive interactive drafting workspace, Konva JS is utilized, allowing event planners to manipulate 2D vector coordinates smoothly. Redux.js is used to manage the application's shared state, while Socket.io enables real-time synchronization during active canvas edits. For on-site coordinators, the companion mobile application is developed using React Native and the Expo framework, providing a seamless, cross-platform interface tailored for rapid field inspections, guided venue photo capture, and real-time safety alerts. 

The core spatial intelligence and analytical functionalities are powered by advanced computational algorithms running on a unified, high-performance Python backend built on FastAPI. Consolidating all server-side logic into a single Python-based framework — rather than maintaining separate Node.js and Python services — eliminates cross-service integration overhead and allows the system's computational and AI components to be called directly within the same API layer. A custom Heuristic Constraint Solver is utilized to automatically calculate optimal asset placements based on venue geometry, target capacity, and spatial boundaries. To predict crowd dynamics and evaluate venue evacuation safety, the system features an agent-based crowd simulation module utilizing a vector-based Social Force Model (SFM). This module is empirically calibrated with localized behavioral data from the Event Attendees Survey to simulate realistic pedestrian routing and accurately predict structural bottlenecks, ultimately calculating the Required Safe Egress Time (RSET). Furthermore, a Space Syntax Engine is incorporated to evaluate topological accessibility and pinpoint logistical bottlenecks. 

For the four-corner venue capture feature applicable to simple, single-room, rectangular venue layouts, the system employs a hybrid computer vision approach. The Gemini API is used to classify and segment captured photographs, identifying wall, door, and window regions through distinct color-coded annotations. Additionally, Gemini serves as the core intelligence engine for the system's interactive chat interface. Operating under a strict system prompt, the AI references the generated visual segmentation data to answer user queries, explain detected architectural elements, and provide context-aware recommendations for room modifications. OpenCV then extracts the precise geometric boundaries of these classified regions, accounting for perspective distortion, to reconstruct each wall's true shape. Since a photograph alone contains no inherent real- 

141 

world scale, the system anchors its measurements to a planner-confirmed reference, a known-length object indicated during capture, rather than relying on assumed or automatically detected values, ensuring the resulting dimension estimates are grounded in a verified measurement. All generated layouts are presented to the planner for visual review and adjustment prior to use in any compliance validation, reflecting the system's role as a decision-support tool rather than an autonomous authority on spatial measurement. 

The backend infrastructure relies on PostgreSQL enhanced with the PostGIS extension, providing robust, native database support for handling spatial geometries, closed-polygon perimeters, and exact coordinate mapping. Google Firebase and Google Firebase Functions are integrated to handle secure user authentication, role-based session control, and real-time push notifications. Additionally, Google Cloud Storage supports the scalable hosting of generated venue templates, captured venue photographs, and exported, scale-accurate blueprints. Looking ahead, future development includes expanding native support for the iOS Platform, integrating ARKit/ARCore for AR-assisted measurement on compatible devices, exploring COLMAP-based 3D reconstruction for more complex venue geometries. 

###### **Software Specification** 

This section presents the software that will be used, such as the operating system, programming languages for both the front-end and back-end of the application, platforms,s and database requirements that will be used to develop the entire system of VenFlo. It is similar to creating a blueprint or a set of instructions that researchers must follow to develop the program correctly. Before the construction process can commence, the researcher must create an accurate design that includes the layout of the software specifications. 

Table 23 

SOFTWARE SPECIFICATIONS 

|**Component**|**Specifications**|
|---|---|
|**Operating System**|Windows, Android OS Version 5 and above|
|**Text Editor/IDE**|Visual Studio Code|
|**Programming Language**|Python, JavaScript|
|**Web Browser**|Microsoft Edge, Opera, Google Chrome|
|**Mobile**|Android|
|**Database**|Firebase, PostgreSQL|



142 

|**Framework**|ReactJS, Tailwind CSS, React Native, FastAPI|
|---|---|



Table 23 outlines the software specifications for developing the “VenFlo” platform. The researchers chose windows for compatibility with a wide range of devices. Visual Studio is used as a text editor, and Python, and JavaScript are the programming languages. Supported web browsers include Microsoft Edge, Opera,  and Google Chrome. The Mobile platform specified is Android. Google Firebase and PostgreSQL serve as the database, providing real-time data synchronization, hosting, and database management. ReactJS is used for building the user interface, and ExpressJS is implemented to handle robust API routing and middleware integration.  FastAPI for fast and high-performance backend. Tailwind CSS is applied for responsive web design. Konva.js is applied for handling canvas-based 2D graphics. These specifications ensure that the application is developed using efficient tools and technologies to support its core features and deliver a seamless user experience. 

###### **Hardware Specification** 

This section offers a comprehensive and detailed description of the hardware’s objectives, specifying the exact requirements and constraints for each component essential to fulfill the specifications. 

Table 24 

HARDWARE SPECIFICATIONS 

||**PC**|
|---|---|
|**CPU**|64-bit support<br>2.8 GHz or faster processor<br>Intel i7 12th Gen+ or AMD Ryzen 7 5000 series or higher|
|**Memory**|At least 16 GB RAM or above|
|**Storage**|10 GB of available space or more|
|**GPU**|Dedicated Graphics<br>NVIDIA GTX 1650 / AMD RX 5500 or higher|
||**Mobile**|
|**CPU**|Octa Core or more<br>2.0 GHz or faster processor|
|**Memory**|4 GB to 6 GB RAM or above|
|**Storage**|6 GB of available space or more|



143 

**Camera** 12MP or higher 

Table 24 outlines the hardware specifications for "VenFlo", detailing the minimum requirements for both personal computers (PCs) and Android mobile devices to ensure smooth development and operation. For PC development, the specifications include a CPU with 64-bit support and a minimum clock speed of 2.8 GHz, such as Intel i7 12th generation or AMD Ryzen 7 and above. A minimum of 16 GB RAM and at least 10 GB of available storage are required, along with dedicated graphics like AMD Graphics, or Nvidia Graphics. For Android smartphones, the requirements include an octa-core processor with a minimum clock speed of 2.0 GHz, at least 6 to 8 GB of RAM, and 8 GB of available storage. A camera with at least 12MP resolution is also recommended to support image-based Floor plan layouts. These specifications are intended to ensure optimal performance and compatibility across both desktop and mobile platforms for the "VenFlo" application. 

###### **Program Specification** 

The program specification outlines the expected goals of the system and serves as a guideline for the development phase of the proposed system. It divides the application’s functionalities into modules, and team members are assigned to work on these modules accordingly. 

###### **List of Modules** 

The modules and features required to run the "Venflo" application efficiently are outlined in this section. Different programmers are given the modules to build the different features. 

Table 25.1 

LIST OF MODULES 

|**Programmer /**<br>**Process Owner**|**Modules**|**Program**<br>**Planner**|**Admin**|
|---|---|---|---|
|Mendez|**Account & System Settings Management**|||
||1.<br>Register Account|*||
||2.<br>Login/Logout Account|*|*|
||3.<br>Admin 2FA Verification||*|
||4.<br>View/ Update Profile|*|*|



144 

Table 25.2 

###### LIST OF MODULES cont’d 

|5.<br>Change Password|*<br>*|
|---|---|
|6.<br>Manage Preferences|*|
|7.<br>Simulation & Compliance Engine<br>Configuration|*|
|8.<br>Manage User Accounts|*|
|9.<br>Admin Settings|*|
|No. of Points(_1 point per module per user_)|1<br>1|
|Malalay<br>**Project & Layout Lifecycle Management**||
|1.<br>View Dashboard Overview|*|
|2.<br>Create Project (Custom, AI-Assisted,<br>Snap-a-Photos)|*|
|3.<br>View, Filter, and Search Project List|*|
|4.<br>View Project Statistics & Generate<br>Report|*|
|5.<br>View and Manage Notifications|*|
|6.<br>View System Logs|*|
|No. of Points(_1 point per module per user_)|1<br>1|
|Flores<br>**Generative Layout Design Canvas**||
|1. Select Venue Type/ Asset Library|*|
|2. Drag and Drop Asset Placement|*|



145 

|3. Auto Arrange (Heuristic Suggestion)|*|
|---|---|



Table 25.3 

LIST OF MODULES cont’d 

|4. View/ Edit Asset Properties|*|
|---|---|
|5. View Floor Plan (Mobile, view-only)|*|
|6. Flag On-Site Issue|*|
|7. Manage Assets|*|
|8. Manage Venue Types|*|
|No. of Points(_1 point per module per user_)|1<br>1|
|Flores<br>**Constraint Analytics & Safety**<br>**Verification**||
|1. Run Real-Time Compliance Auditing|*|
|2. View Violation Markers & Explanations|*|
|3. Query Compliance via NLP Box|*|
|4. Validate Path Clearances / Trace Egress<br>Distance|*|
|5. Export BFP-Compliant Audit (PDF)|*|
|6. View Compliance Report|*|
|7. Edit Fire Code Rules/ Parameters|*|
|8. Commit & Propagate Rule Changes|*|
|9. Rollback Rule Version|*|
|No. of Points(_1 point per module per user_)|1<br>1|



146 

|Flores|**Flow Analytics & Simulation**|
|---|---|



Table 25.4 

LIST OF MODULES cont’d 

|1. Run Live Simulation|*|
|---|---|
|2. View Flow Analytics Heatmap & Stats|*|
|3. Export Flow Analytics Report|*|
|4. View Flow Analytics Heatmap|*|
|5. Receive Push Notifications|*|
|6. Sync Offline Blueprint, Data|*|
|No. of Points(_1 point per module per user_)|1|
|Goco<br>**Regulatory Reference Knowledge Base**||
|1. Search/ Filter Fire Code References|*|
|2. Pin/ Bookmark Codes|*|
|3. View Compliance Guidelines &<br>Acknowledge Updates|*|
|No. of Points(_1 point per module per user_)|1|
|Total Number of Modules per user|6<br>4|
|Total Number of Modules|10|



147 

#### **REFERENCES** 

###### **Books** 

Shneiderman, B. (2022). Human-centered AI. Oxford University Press. https://doi.org/10.1093/oso/9780192845290.001.0001 

Hillier, B., & Hanson, J. (1984). The social logic of space. Cambridge University Press. https://doi.org/10.1017/CBO9780511597237 

Newell, A., & Simon, H. A. (1972). Human problem solving. Prentice-Hall. 

###### **Reports** 

Sum, C. (2025). Exit configuration effects on evacuations at outdoor mass gatherings: A simulation-based study on exit clustering and width at Danish festivals (Master's thesis). Aalborg University. 

Zhang, R. (2022). Intelligent code for automated code compliance checking in construction [Doctoral dissertation, University of Illinois at Urbana-Champaign]. IDEALS. https://hdl.handle.net/2142/115745 

###### **Journals/Periodicals/Manuals** 

Adrian, J., Schmutz, M., Teyssedre, C., Seyfried, A., & Sieben, A. (2020). Crowds in front of bottlenecks at entrances from the perspective of physics and social psychology. Journal of the Royal Society Interface, 17(165), Article 20190871. https://doi.org/10.1098/rsif.2019.0871 

Al-Sadoon, N., Scherer, R., & Menzel, K. (2025). Dynamic building model for interactive hazard and crowd evacuation simulations. Journal of Information Technology in Construction (ITcon), 30, 1041-1058. 

Bae, Y. S. (2025). Optimizing key evacuation features for safer egress in complex buildings with underground connections: A simulation-based approach to resilient and sustainable design. Sustainability, 17(8), 3731. https://doi.org/10.3390/su17083731 

Bureau of Fire Protection. (2008). Revised implementing rules and regulations of Republic Act No. 9514: The Fire Code of the Philippines of 2008. Department of the Interior and Local Government. 

Chang, K.-H., Cheng, C.-Y., Luo, J., Murata, S., Nourbakhsh, M., & Tsuji, Y. (2021). BuildingGAN: Graph-conditioned architectural volumetric design generation. Proceedings of the 

148 

IEEE/CVF International Conference on Computer Vision (ICCV), 11936–11945. https://doi.org/10.1109/ICCV48922.2021.01174 

Haghani, M., & Ronchi, E. (2024). Revisiting the paper "Simulating dynamical features of escape panic": What have we learnt since then? Collective Dynamics, 9, Article 168. https://doi.org/10.17815/CD.2024.168 

Helbing, D., & Mukerji, P. (2012). Crowd disasters as systemic failures: Analysis of the Love Parade disaster. EPJ Data Science, 1, Article 7. https://doi.org/10.1140/epjds7 

Helbing, D., & Molnár, P. (1995). Social force model for pedestrian dynamics. Physical Review E, 51(5), 4282–4286. https://doi.org/10.1103/PhysRevE.51.4282 

System. arXiv.Org. https://arxiv.org/abs/2009.03934 

Jain, A., Jyotibrat, B., Gogoi, A., Talukdar, R., Kushwaha, A., & Gill, N. S. (2025). A state-of-art survey on generative AI techniques for floor planning. Proceedings of the CHI 2025 Workshop on Generative AI and HCI. 

- Kim, J., Maher, M. L., & Siddiqui, S. (2021). Collaborative ideation partner: Design ideation in human-AI co-creativity. In Proceedings of the International Conference on Computational Thinking and Design (pp. 47–54). SCItepress. 

- Li, Y., Zhang, J., & Yu, C. (2019). Intelligent multi-objective optimization method for complex building layout based on pedestrian flow organization. Proceedings of the 24th International Conference of the Association for Computer-Aided Architectural Design Research in Asia (CAADRIA), 1, 271-280. 

- Liao, Y., Das, M., Dao, T., Jung, P. C., & Leung, D. (2025). Creative frontiers: The role of generative AI in transforming event and exhibition design. IASDR 2025: Design Next. 

- Lügering, H., Üsten, E., & Sieben, A. (2022). Pushing and non-pushing forward motion in crowds: A systematic psychological observation method for rating individual behavior in pedestrian dynamics. Collective Dynamics, 7, 1–16. https://doi.org/10.17815/CD.2022.138 

- Madhumitha, M., et al. (2026). Proactive crowd safety with agentic AI and 3D spatial interface. Atlantis Press. 

- Madhumitha, S., Kumar, A., & Sharma, R. (2026). AI-powered spatial optimization for smart building design. In Proceedings of the International Conference on Artificial Intelligence and Secure Data Analytics (ICAISDA) (pp. 45–52). Atlantis Press. 

- Mansouri, W., Alohali, M. A., Alqahtani, H., Alruwais, N., Alshammeri, M., & Mahmud, A. (2025). Deep convolutional neural network-based enhanced crowd density monitoring for intelligent urban planning in smart cities. Scientific Reports, 15(1), 5759. 

149 

Nguyen, L. T. (2026). Limitations of indoor-only spatial planning tools for event safety. Journal of Venue Safety and Design, 12(1), 45–53. 

Sieben, A., & Postmes, T. (2025). Behavioural repertoires in moving crowds: An observational approach. Royal Society Open Science, 12(2), Article 241475. https://doi.org/10.1098/rsos.241475 

- Snohová, A., & Petr, K. (2024). Comparative study of SFPE and steering modes in Pathfinder to optimize evacuation routes. Buildings, 14(8), 2361. 

Sousa, et al. (2025). Saving lives with generative design and agent-based modeling. CumInCAD. 

Sudkhot, P., Wong, K. W., & Sombattheera, C. (2023). Collision avoidance and path planning in crowd simulation. ICIC Express Letters, 17(1), 13–24. 

- Thompson, P. A., & Marchant, E. W. (1995a). A computer model for the evacuation of large building populations. Fire Safety Journal, 24(2), 131–148. https://doi.org/10.1016/03797112(95)00020-T 

- Thompson, P. A., & Marchant, E. W. (1995b). Testing and application of the computer model 'SIMULEX'. Fire Safety Journal, 24(2), 149–166. https://doi.org/10.1016/03797112(95)00020-T 

- Thunderhead Engineering. (2022). Pathfinder user manual (Version 2022-3). https://support.thunderheadeng.com/docs/pathfinder/2022-3/user-manual/ 

- Toprakli, A. Y., & Satır, M. S. (2025). Optimizing evacuation in densely populated buildings: A simulation-based analysis of the Ordu Annex Courthouse. Gazi University Journal of Science, 38(3), 1094–1125. 

- Üsten, E., Schumann, J., & Sieben, A. (2023). Exploring the dynamic relationship between pushing behavior and crowd dynamics. Collective Dynamics, 8, 1–29. https://doi.org/10.17815/CD.2023.143 

Wang, S., & Pajarola, R. (2025). Eliminating rasterization: Direct vector floor plan generation with DiffPlanner. IEEE Transactions on Visualization and Computer Graphics, 31(10), 7906– 7922. https://doi.org/10.1109/TVCG.2025.3559682 

Weber, R. E., Mueller, C., & Reinhart, C. (2022). Automated floorplan generation in architectural design: A review of methods and applications. Automation in Construction, 140, Article 104385. https://doi.org/10.1016/j.autcon.2022.104385 

- Yakhou, N., Thompson, P., Siddiqui, A., Abualdenien, J., & Ronchi, E. (2022). The integration of building information modelling and fire evacuation models. Journal of Building Engineering, 105557. https://doi.org/10.1016/j.jobe.2022.105557 

150 

Yasufuku, K. (2013). Visualization of crowd flow in a large-scale facility using agent-based simulation. Proceedings of the 13th International Conference on Construction Applications of Virtual Reality. 

###### **Online/Internet Sources** 

Cvent. (2025, December 31). Spotlight: Two-way integration between Cvent Event Registration and Event Diagramming. Cvent Product Blog. https://release.cvent.com/eventmanagement/announcements/spotlight-two-wayintegration-between-event-registration-and-diagramming 

Cvent. (2026). Collaborative space management with Cvent Event Diagramming (formerly Social Tables). Cvent Community Knowledge Base. https://community.cvent.com/eventdiagramming-basics 

Li, Z., Li, S., Hinchcliffe, G., Maitless, N., & Birbilis, N. (2023). Automated architectural space layout planning using a physics-inspired generative design framework. arXiv preprint arXiv:2302.10035. 

OrthoGraph. (2024). Digitalizing building surveys and operational BIM on mobile and web. OrthoGraph Knowledge Center. https://www.orthograph.net 

Paudel, A., Dhakal, R., & Bhattarai, S. (2024). Room classification on floor plan graphs using graph neural networks. arXiv preprint arXiv:2403.11401. 

Philippine Information Agency. (2026, March 16). President Marcos inaugurates PHP 1.5-billion Mactan Expo Center in Lapu-Lapu City [Press release]. https://pia.gov.ph/news/2026/03/16/ 

Planner 5D. (2025). Transform your floor plan into 3D in minutes with AI. Planner 5D Design Guides. https://planner5d.com/blog/ai-floor-plan-converter 

Planner 5D. (2026). Planner 5D: AI-powered room planner and interior design platform. Google Play Store. https://play.google.com/store/apps/details?id=com.planner5d.planner5d 

Shen, et al. (2026). ArchSIBench: Benchmarking the architectural spatial intelligence of visionlanguage models. arXiv preprint arXiv:2511.15722. 

SunStar Cebu. (2023, June 15). Cebu MICE industry expansion drives venue development. https://www.sunstar.com.ph/cebu/local-news/2023/06/15/ 

Wang, S., & Pajarola, R. (2026). Directly from alpha to omega: Controllable end-to-end vector floor plan generation. arXiv preprint arXiv:2510.21276. 

151 

#### **APPENDICES** 

###### **APPENDIX A** 

Transmittal Letter - Event Planner 

June 29, 2026 

. 

###### Dear Respondents, 

###### Good day! 

We, the third-year students of the Bachelor of Science in Information Technology program at the University of Cebu — Banilad Campus, are conducting a study titled “VenFlo: An Al-Powered Spatial Optimization System for Safety Compliant Event Floor Planning.” This project aims to help event planners and safety inspectors by providing an innovative platform that transforms traditional layout reviews into a dynamic digital process, leveraging AI and 2D density heatmapping to ensure fire safety compliance. 

The purpose of this study is to develop a system that supports professionals in optimizing event spaces, ensuring regulatory compliance, and enhancing crowd safety. The app will utilize Al to bridge the gap between static architectural models and dynamic crowd flow, countering human error and streamlining layout review times for complex venues. Through this project, we aim to address common event planning challenges and foster fire code literacy. 

In line with this, we respectfully request your participation in a survey designed to gather valuable insights and data on floor plan review practices, safety gaps, regulatory hurdles, and system usability. Your input will play a crucial role in shaping VenFlo, ensuring that its features accurately reflect the real needs and preferences of event planners and venue management professionals. 

Rest assured that all information collected will be treated with strict confidentiality and will be used solely for academic purposes. The data gathered will contribute to the development ofVenFlo and ensure that the platform is practical, relevant, and impactful for its intended users. We sincerely appreciate your support and cooperation in this research project. Your contribution is vital to the success of VenFlo, and we thank you in advance for your time and participation. 



<!-- Start of picture text -->
Respectfully,<br>HAN SO C. MALALAY<br>Lead rch<br>Noted by: [<br>Yor<br>\\<br>ENGHWS ELA. LASOLA<br>Caps tf €<br>aeERORTEGABb N~<br>Ch4irperson, College Of Computer Studies<br><!-- End of picture text -->

June 29, 2026 

###### Dear Respondents, 

###### Good day! 

We, the third-year students of the Bachelor of Science in Information Technology program at the University of Cebu — Banilad Campus, are conducting a study titled "VenFlo: An Al-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning." This project aims to help event plannersand safety inspectors by providing an innovative platform that transforms traditional layout reviews into a dynamic digital process, leveraging Al and 2D density heatmapping to ensure fire safety compliance. 

The purpose of this study is to develop a system that supports professionals in optimizing event spaces, ensuring regulatory compliance, and enhancing crowd safety. As an event attendee, your experience and observations at past events such as how comfortable, congested, or safe a venue felt are valuable in helping us understand the real-world impact of event floor planning on the people who attend them. Through this project, we aim to address common event planning challenges and foster fire code literacy. 

In line with this, we respectfully request your participation in a survey designed to gather valuable insights and data on your experiences with event venues, crowd movement, perceived safety, and overall comfort during events you have attended. Your input will play a crucial role in shaping VenFlo, ensuring that its features accurately reflect the real needs and experiences of the people events are ultimately designed for. 

Rest assured that all information collected will be treated with strict confidentiality and will be used solely for academic purposes. The data gathered will contribute to the development ofVenFlo and ensure that the platform is practical, relevant, and impactful for its intended users. We sincerely appreciate your support and cooperation in this research project. Your contribution is vital to the success of VenFlo, and we thank you in advance for your time and participation. 



<!-- Start of picture text -->
Respectfully yougs,<br>HAN SO C, MALALAY<br>Lead<br>N :<br>ENG A. LASOLA<br>Adviser<br>A By:<br>MR. ERICSE. ORTEGA<br>Chairpérson, College of Computer Studies<br><!-- End of picture text -->

June 29, 2026 

###### THE REGIONAL DIRECTOR Bureau ofFire Protection - Region VII N. Bacalso Avenue, Cebu City, Philippines 

###### Dear Sir/Ma‘am: 

###### Greetings of<sup>peace!</sup> 

We, the third-year Bachelor of Science in Information Technology students from the University of Cebu - Banilad Campus, are conducting a study titled “VenFlo: An Al-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning.” This project aims to help BFP Personnel and Safety Inspectors by providing an easy-to-use app that transforms traditional layout reviews into a "dynamic digital process," utilizing Al and 2D density heatmapping to ensure fire safety compliance. 

In line with this, we respectfully seek valuable insights from individuals involved in fire safety, particularly those knowledgeable about manual floor plan reviews, fire safety compliance, and regulatory hurdles. Their expertise will help us ensure that the features and solutions offered by our platform are practical, relevant, and aligned with real safety needs. We kindly ask for your permission to conduct a survey related to this study on your premises. Please rest assured that all information collected will be kept strictly confidential and used solely for academic purposes. 



<!-- Start of picture text -->
Respectfully yours,<br>HAN SONG|CARL C. MALALAY<br>Lead er<br>R<br>Noted by:<br>ENG EL OLA<br>Cap Adviser<br>Af<br>MR. (ip<br>ERIC P. ORTEGA ne<br>Chafrperson, College of Computer Studies<br><!-- End of picture text -->

June 29, 2026 

###### THE CITY FIRE MARSHAL 

Cebu City Fire Office 

P. Burgos Street, Cebu City, Philippines 

###### ATTENTION: Fire Safety and Enforcement Section (FSES) 

Dear City Sir/Ma’am; 

###### Greetings of peace! 

We, the third-year Bachelor of Science in Information Technology students from the University of Cebu - Banilad Campus, are conducting a study titled “VenFlo: An Al-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning.” This project aims to help event planners and safety inspectors in ensuring fire safety compliance by providing a web-based platform that can automatically optimize asset placement, validate egress clearances according to RA 9514, and generate 2D density heatmaps to identify potential logistical hotspots. 

In line with this, we respectfully seek valuable insights from individuals involved in fire safety and enforcement, particularly those knowledgeable about fire code evaluation, floor plan reviews, and crowd management. Their expertise will help us ensure that the features and solutions offered by our platform are practical, relevant, and aligned with real-world safety inspection needs. We kindly ask for your permission to conduct a survey related to this study among your personnel. Please rest assured that all information collected will be kept strictly confidential and used solely for academic purposes. 



<!-- Start of picture text -->
Respectfully yqurs,<br>4<br>HAN SONG GARL C. MALALAY<br>Lead Researc<br>Noted by:<br>EN A LA<br>e Adviser<br>MR. GA a<br>Chai n, College of Computer Studies<br><!-- End of picture text -->

###### June 29, 2026 

Mr. Eric P. Ortega Chairperson College of Computer Studies University of Cebu - Banilad 

###### Dear Mr. Ortega, 

We, the students of the Bachelor of Science in Information Technology program at the University of Cebu — Banilad Campus, are currently developing a research study entitled "VenFlo: An AIPowered Spatial Optimization System for Safety-Compliant Event Floor Planning and Logistic Analytics" as part of our requirements for IT-CAPSTONE30. This course focuses on humancentered design, iterative problem-solving, and user-centered validation in technology development. 

The project aims to develop VenFlo, an Al-powered spatial optimization system that helps event planners, venue managers, and fire safety inspectors create safer, optimized venue layouts. It uses heuristic optimization and 2D density heatmapping to improve fire safety compliance. Following the design thinking process, the project has completed the empathize, define, and ideate phases and is now moving into prototyping and testing, where user feedback will be used to refine the system. 

In line with this, we respectfully request your approval to conduct our field research during July 6 — July 11, 2026. This activity will involve event planners, venue management professionals, and fire safety inspectors in Cebu City who will answer a survey questionnaire and provide feedback regarding the system's functionality, accuracy, and usability. Their insights will be crucial in iterating and improving the design to better meet the needs of end-users. 

We wish to emphasize that this activity is intended solely for academic purposes as part of our coursework in IT-CAPSTONE30. All information collected will be treated with strict confidentiality and will be used exclusively for class requirements. Thank you very much for your consideration. We look forward to your positive response. 



<!-- Start of picture text -->
Respectfully yo<br>HAN SO C. MALALAY<br>Lead<br>Noted<br>ENGRAJOEL A. OLA<br>Capstgne Adviser<br>Approved By:<br>n, College of Computer Studies<br><!-- End of picture text -->

157 

Survey Questionnaire - Event Planner 

1. Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 

   - I agree to participate and understand my data will be used confidentially. 

   - I do not agree to participate. 

2. Are you currently involved in the planning, design, or safety management of events, exhibitions, or high-density facilities? 

● Yes 

   - No 

3. Professional Role (Choose the one that best fits your experience) 

   - Event Organizer / Planner 

   - Venue Manager / Facility Operations 

   - Independent Coordinator (Weddings, Corporate, Private Events) 

   - Other (please specify: __________) 

4. Length of Experience in Event Planning or Facility Management 

   - Less than 1 year 

   - 1–3 years 

   - 4–6 years 

   - More than 6 years 

5. During the design phase, how frequently do you have to move assets (tables, booths, etc.) to ensure the layout remains both functional and safety-compliant? 

   - Continuously / Iteratively 

   - Several times per project 

158 

- Only once during initial planning 

- Only when required by safety authorities 

6. Which primary tools do you currently rely on to draft floor plans and confirm that they meet the technical requirements of the venue and safety officials? 

- Traditional CAD software (e.g., AutoCAD, SketchUp) 

- Manual blueprints and hand-drawn diagrams 

- Visual inspections and expert intuition 

- None / No formal validation process 

- Other: (please specify: __________) 

7. Have you ever managed an event where the physical layout resulted in unplanned congestion or safety issues that were not visible on the original drawing? 

- Yes 

- No 

8. What challenges do you experience most when creating event floor plans? (Select all that apply.) 

- Manual calculation of coordinates for tables, booths, or stages 

- Difficulty ensuring every asset adheres to fire safety/aisle width codes 

- Lack of tools to forecast where "logistical hotspots" or crowding will occur 

- Time-consuming revisions when clients or safety inspectors request changes 

- Static blueprints that cannot account for how people move in real-time 

9. I am confident that current manual floor planning methods can reliably predict and prevent congestion in high-density scenarios. 

- 1 (Strongly Disagree) 

159 

● 2 

● 3 

● 4 

###### ● 5 (Strongly Agree) 

10. AI-powered optimization engines can reduce human error and accelerate the design cycle for complex layouts. 

Strongly Disagree 

● 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

- 5 (Strongly Agree) 

11. I would trust and use a platform that offers proactive density heatmaps and automated regulatory validation (e.g., automatic fire code checking). 

- 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

- 5 (Strongly Agree) 

12. Which features of VenFlo would be most valuable to your workflow? (Select up to three.) 

- Automated fire safety/regulatory checking 

- Real-time density heatmaps and congestion forecasting 

160 

   - Heuristic-driven asset placement (booths, tables, stages) 

   - Immersive 2D digital twin visualization 

   - Exportable blueprints that are pre-certified for safety compliance 

   - Other (please specify: __________) 

13. In an automated floor planning system, which would you prioritize more? 

   - Precision: High-resolution simulation and strict safety accuracy, even if it takes longer to generate. 

   - Efficiency: Rapid layout generation and ease of use, even if the safety simulation is simplified. 

   - Balanced Integration: A mix of both speed and safety accuracy. 



161 



###### **APPENDIX G** 

###### **Research Instrument** 

Survey Questionnaire - Fire Safety Officials 

1. Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 

   - I agree to participate and understand my data will be used confidentially. 

   - I do not agree to participate. 

2. Are you currently involved in the fire safety inspection, regulatory enforcement, or safety management of public assembly buildings and events? 

   - Yes 

   - No 

3. Professional Role (Choose the one that best fits your experience) 

   - Fire Safety Consultant / Engineer 

   - BFP Fire Inspector / Enforcement Officer 

   - Building Official (LGU) 

   - Certified Safety Officer (OSH/Private Sector) 

4. Length of Experience in Fire Safety or Regulatory Enforcement* 

   - Less than 1 year 

   - 1–3 years 

   - 4–6 years 

   - More than 6 years 

162 

5. Which methods do you currently use to validate the safety of a submitted event floor plan? (Select all that apply) 

- Manual measurement/calculation using the Fire Code (RA 9514) 

- Digital review using CAD software (AutoCAD, etc.) 

- Physical on-site inspection and "walk-through" 

- Checking against standard capacity templates provided by the venue 

6. According to standard safety regulations (RA 9514), what is the most common minimum aisle width you enforce for temporary event layouts (e.g., trade fairs/conventions)? 

- 1.2 meters 

- 1.5 meters 

- Varies based on occupant load 

7. In your experience, what is the #1 "red flag" or violation that causes an event floor plan to be rejected? (Select the most frequent.) 

- Obstruction of Fire Hose Cabinets or Extinguishers 

- "Dead-end" corridors that are too long 

- Insufficient aisle width for the projected crowd size 

- Tables/Booths placed too close to emergency exit discharge points 

- Exceeding the venue's "Occupant Load" (Overcrowding) 

8. What is the required "clearance radius" (empty space) that must be maintained around fire safety equipment (hose cabinets/extinguishers) in a floor plan? * 

- 0.5 meters 

- meter 

- 1.5 meters 

163 

###### ● No specific measurement, just "visible and accessible" 

9. I am confident that manual floor plan reviews (blueprints/PDFs) are sufficient to identify all potential crowd bottlenecks before an event starts. 

- 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

###### ● 5 (Strongly Agree) 

10. AI-powered systems that automatically "flag" fire code violations in a drawing can significantly improve public safety outcomes. 

● 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

- 5 (Strongly Agree) 

11. I would trust an automated system to pre-calculate the "occupant load factor" if it were based strictly on the formulas in the fire code. 

- 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

- 5 (Strongly Agree) 

164 

12. Which automated features of VenFlo would be most helpful for your inspection/review process? (Select up to three.) 

      - Automatic "Violation Alerts" (e.g., Aisle too narrow) 

      - Automated Occupant Load/Capacity calculation 

      - 2D Crowding Forecast (Heatmaps) 

      - Exportable "Safety Compliance Report" for every layout 

      - Visual markers for Fire Exit "Clearance Zones" 

13. In an automated floor planning system, which would you prioritize more for safety officials? 

   - Precision: Strict mathematical accuracy to fire codes, even if the system is slower. 

   - Efficiency: Rapid visualization of the layout, even if the measurements are approximations. 

   - Balanced Integration: A mix of both speed and safety accuracy. 



165 



###### **APPENDIX H** 

###### **Research Instrument** 

Survey Questionnaire - Event Attendees 

1. Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 

- I agree to participate and understand my data will be used confidentially. 

- I do not agree to participate. 

2. Have you attended an in-person event with a large number of other people (e.g., a conference, convention, trade show, concert, wedding reception, festival) in the past 12 months? 

● Yes 

- No 

3. Think of ONE specific large event you've personally attended that best matches one of the categories below, and answer every question after this one based on THAT event only. Which category does it best fit? 

   - Wedding Reception (indoor banquet/reception hall) 

   - Corporate Conference or Seminar 

   - Trade Show or Exhibition 

   - Other (please specify: ____________) 

4. Roughly how many other attendees were present at that specific event? 

166 

   - Fewer than 50 

   - 50–200 

   - 200–500 

   - More than 500 

5. How often do you typically attend events in this same category? 

   - Rarely (once a year or less) 

   - A few times a year 

   - Monthly 

   - Weekly or more 

   - Other (please specify: __________). 

6. For the remaining questions, please answer based specifically on the event you selected above —not events in general. 

When you first arrive at an event venue, what do you usually do? 

- Head straight to my seat/area 

- Stop to socialize near the entrance 

- Go to the registration desk first 

- Look for restrooms or other stops first 

- Other (please specify: __________). 

7. About how long do you usually spend in the entrance/registration area before moving further into the venue? 

- Less than 5 minutes 

- 5–15 minutes 

167 

● 15–30 minutes 

- More than 30 minutes 

- Other (please specify: __________). 

8. When a meal or break is announced or begins, what do you usually do first?* 

- Go straight to the food/refreshment area 

- Stay in my seat or current spot 

- Step outside or away from the venue 

- Socialize where I am first, then eat 

- Other (please specify: __________). 

9. Once you're at the food/refreshment area, about how long do you usually stay before moving again? 

- Less than 5 minutes 

- 5–15 minutes 

- 15–30 minutes 

- More than 30 minutes 

10. When a keynote, program segment, or main announcement begins, what do you usually do? 

- Move toward the stage/screen right away 

- Stay where I am and just turn to watch 

- Continue what I was doing (not paying attention) 

- Other (please specify: __________). 

168 

11. About how long do you typically stay near the stage/main area during a keynote or program segment? 

- Less than 5 minutes 

- 5–15 minutes 

- 15–30 minutes 

- More than 30 minutes (the full segment) 

12. When an event is ending or winding down, what do you usually do? 

- Head straight for the nearest exit 

- Head for the exit I originally came in through 

- Wait for the crowd to thin out first 

- Other (please specify: __________). 

13. In attending an event, how do you usually move around? 

- As part of a group I stick with the whole time 

- As a group, but we split up and regroup later 

- Mostly on my own / individually 

- Other (please specify: __________). 

14. At what point does an area start to feel "too crowded" to you? 

- I can still walk through freely 

- I have to weave around people 

- I'm shoulder-to-shoulder with others 

- I actively avoid an area before it gets that crowded 

169 

15. If you saw a long line or a crowd forming somewhere (e.g., at the food area, an exit, a booth), what would you most likely do? 

- Wait it out 

- Take another route or come back later 

- Leave the area entirely 

- Other (please specify: __________). 

16. If an alarm or announcement asked everyone to evacuate, what would you most likely do first? 

- Look for the nearest exit 

- Follow the crowd 

- Look for staff or signage for direction 

- Head for the exit I originally came in through 

17. I would feel safer at an event if I knew the venue layout had been checked using a crowd movement simulation. 

- 1 (Strongly Disagree) 

● 2 

● 3 

● 4 

- 5 (Strongly Agree) 

18. Crowded areas at an event make me want to avoid or change my planned path. 

- 1 (Strongly Disagree) 

● 2 

170 

● 3 

● 4 

● 5 (Strongly Agree) 



Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 51 responses 



<!-- Start of picture text -->
| agree to participate and<br>understand my data will be used 51 (100%)<br>confidentially.<br>| do not agree to participate. 4 (7.8%)<br>0 20 40 60<br><!-- End of picture text -->

Are you currently involved in the planning, design, or safety management of events, exhibitions, or high-density facilities? 

51 responses 



<!-- Start of picture text -->
@ Yes<br>@ No<br><!-- End of picture text -->



<!-- Start of picture text -->
66.7%<br><!-- End of picture text -->

Professional Role (Choose the one that best fits your experience) 51 responses 



<!-- Start of picture text -->
@ Event Organizer/ Planner<br>9.8% @ Venue Manager/ Facility Operations<br>19.6% @ Independent Coordinator (Weddings,...<br>WV. @ Spatial / Interior Designer<br>: (=a © Architect<br>(i @ Attendee<br>@ Employee<br>@ College Student<br>1120<br><!-- End of picture text -->

Length of Experience in Event Planning or Facility Management 51 responses 



<!-- Start of picture text -->
@ Less than 1 year<br>@ 1-3 years<br>29.4% @ 4-6 years<br>@ More than 6 years<br>70.6%<br><!-- End of picture text -->

During the design phase, how frequently do you have to move assets (tables, booths, etc.) to ensure the layout remains both functional and safety-compliant? 51 responses 



<!-- Start of picture text -->
ne—<br><!-- End of picture text -->



<!-- Start of picture text -->
@ Continuously/ Iteratively<br>@ Several times per project<br>@ Only once during initial planning<br>@ Only when required by safety authorities<br><!-- End of picture text -->

Which primary tools do you currently rely on to draft floor plans and confirm that they meet the technical requirements of the venue and safety officials? 51 responses 



<!-- Start of picture text -->
Traditional CAD software (e.g., oi<br>AutoCAD, SketchUp) ey)<br>Manual blueprints and hand- 23 (45.1%)<br>drawn diagrams<br>Visual inspections and expert 44 (27.5%)<br>intuition<br>None / No formal validation 7 (13.7%)<br>process<br>Cloud-based diagramming tools 6<br>(e.g., Social Tables, AllSeated) CSE)<br>0 5 10 15 20 25<br><!-- End of picture text -->

Have you ever managed an event where the physical layout resulted in unplanned congestion or safety issues that were not visible on the original drawing? 51 responses 



<!-- Start of picture text -->
@ Yes<br>@ No<br>60.8%<br><!-- End of picture text -->

What challenges do you experience most when creating event floor plans? (Select all that apply) 51 responses 



<!-- Start of picture text -->
Manual calculation of coordinates 30 (58.8%)<br>for tables, booths, or stages<br>Difficulty ensuring every asset 3<br>adheres to fire safety/aisle widt... 20 (Sn/2h)<br>. Lack of tools to sorucast where 20 (39.2%)<br>logistical hotspots" or crowdin...<br>Time-consuming revisions when 24 (47.1%)<br>clients or safety inspectors req...<br>Static blueprints that cannot 47 (33.3%)<br>account for how people move i...<br>0 10 20 30<br><!-- End of picture text -->

| am confident that current manual floor planning methods can reliably predict and prevent congestion in high-density scenarios. 

51 responses 



<!-- Start of picture text -->
30<br>24 (47.1%)<br>20<br>10<br>9 (17.6%) 10 (19.6%)<br>2 (3.9%) 6 (11.8%)<br>0<br>1 2 3 4 5<br><!-- End of picture text -->

Al-powered optimization engines can reduce human error and accelerate the design cycle for complex layouts. 



<!-- Start of picture text -->
51 responses<br><!-- End of picture text -->



<!-- Start of picture text -->
30<br>20 21 (41.2%)<br>16 (31.4%)<br>10 11 (21.6%)<br>oo)% 3 (5.9%)<br>a<br>1 2 3 4 5<br><!-- End of picture text -->

| would trust and use a platform that offers proactive density heatmaps and automated regulatory validation (e.g., automatic fire code checking). 

51 responses 



<!-- Start of picture text -->
30<br>20 21 (41.2%)<br>16 (31.4%)<br>410 12 (23.5%)<br>1 (2%) 1 (2%)<br>0<br>1 2 3 4 5<br><!-- End of picture text -->

Which features of VenFlo would be most valuable to your workflow? (Select up to three) 51 responses 



<!-- Start of picture text -->
Automated fire safety/regulatory 36 (70.6%)<br>checking<br>Real-time density heatmaps and 32 (62.7%)<br>congestion forecasting<br>Heuristic-driven asset placement A<br>(booths, tables, stages) ical,<br>Immersive 2D digital twin 25 (49%)<br>visualization<br>Exportable blueprints that are i<br>pre-certified for safety complian... 28 0%)<br>0 10 20 30 40<br><!-- End of picture text -->

In an automated floor planning system, which would you prioritize more? 51 responses 

- @ Precision: High-resolution simulation and strict safety accuracy, even if it takes longer to generate. 

- @ Efficiency: Rapid layout generation and ease of use, even if the safety simulation is simplified. 



<!-- Start of picture text -->
19.6%<br><!-- End of picture text -->

- @ Balanced Integration: A mix of both speed and safety accuracy. 

Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 

46 responses 



<!-- Start of picture text -->
@| agree to participate and understand my<br>data will be used confidentially.<br>@ | do not agree to participate.<br>97.8%  —————<br><!-- End of picture text -->

Have you attended an in-person event with a large number of other people (e.g., conference, convention, trade show, concert, wedding reception, festival) in the past 12 months? 46 responses 



<!-- Start of picture text -->
@ Yes<br>@ No<br><!-- End of picture text -->

Think of ONE specific large event you've personally attended that best matches one of the categories below, and answer every question after t... THAT event only. Which category does it best fit? 46 responses 



<!-- Start of picture text -->
19.6%<br>10.9% Le<br><!-- End of picture text -->



<!-- Start of picture text -->
@ Wedding Reception (indoor banquet/<br>reception hall)<br>@ Corporate Conference or Seminar<br>@@ TradeEducational Show orSeminar Exhibition<br>@ Anime Convention<br>@ Birthday<br>@ Pop up events<br>@ Educational Seminars<br>@ Educational Background<br><!-- End of picture text -->

Roughly how many other attendees were present at that specific event? 46 responses 



<!-- Start of picture text -->
@ Fewer than 50<br>@ 50-200<br>@ More than 500<br>=> @ 200-500<br><!-- End of picture text -->

How often do you typically attend events in this same category? 46 responses 

@ Rarely (once a year or less) @A few times a year 



<!-- Start of picture text -->
10.9%<br><!-- End of picture text -->

@ Monthly @ Weekly or more 

For the remaining questions, please answer based specifically on the event you selected above — not events in general. When you first arrive at an event venue, what do you usually do? 46 responses 



<!-- Start of picture text -->
19.6%<br>34.8% 8.7%<br><!-- End of picture text -->

@ Head straight to my seat/area @ Stop to socialize near the entrance @ Go to the registration desk first @ Look for restrooms or other stops first 

About how long do you usually spend in the entrance/registration area before moving further into the venue? 

46 responses 

@ Less than 5 minutes 



<!-- Start of picture text -->
@ 5-15 minutes<br>@ 15-30 minutes<br><!-- End of picture text -->

@ More than 30 minutes @ Other: 

When a meal or break is announced or begins, what do you usually do first? 46 responses 

@ Go straight to the food/refreshment area @ Stay in my seat or current spot @ Step outside or away from the venue @ Socialize where | am first, then eat 



<!-- Start of picture text -->
( a<br>food/refreshment area,<br>8.7%<br>...\<br><!-- End of picture text -->

Once you're at the food/refreshment area, about how long do you usually stay before moving again? 46 responses 

@ Less than 5 minutes @ 5-15 minutes @ More than 30 minutes @ 15-30 minutes 

When a keynote, program segment, or main announcement begins, what do you usually do? 46 responses 



<!-- Start of picture text -->
@ Move toward the stage/screen right<br>away<br>@ Stay where | am and just turn to watch<br>19.6% @ Continue what | was doing (not paying<br>attention)<br>28.3%<br><!-- End of picture text -->

About how long do you typically stay near the stage/main area during a keynote or program segment? 

46 responses 



<!-- Start of picture text -->
@ Less than 5 minutes<br>@ 5-15 minutes<br>@ 15-30 minutes<br>@ More than 30 minutes (the full segment)<br><!-- End of picture text -->

When an event is ending or winding down, what do you usually do? 46 responses 

@ Head straight for the nearest exit @ Head for the exit | originally came in through @ Wait for the crowd to thin out first 

In attending an event, how do you usually move around? 

46 responses 



<!-- Start of picture text -->
@ As part of a group| stick with the whole<br>time<br>30.4% @ As a group, but we split up and regroup<br>later<br>@ Mostly on my own/ individually<br>28.3%<br>feel "too crowded" to you?<br>@| can still walk through freely<br>@| have to weave around people<br>@ I'm shoulder-to-shoulder with others<br>79% @| actively avoid an area before it gets<br>if that crowded<br><!-- End of picture text -->

At what point does an area start to feel "too crowded" to you? 46 responses 

If you saw a long line or a crowd forming somewhere (e.g., at the food area, an exit, a booth), what would you most likely do? 

46 responses 

@ Wait it out @ Take another route or come back later @ Leave the area entirely 



<!-- Start of picture text -->
67.4% 10.9%<br><!-- End of picture text -->

If an alarm or announcement asked everyone to evacuate, what would you most likely do first? 46 responses 



<!-- Start of picture text -->
@ Look for the nearest exit<br>47.8% @ Follow the crowd<br>@ Look for staff or signage for direction<br>@ Head for the exit | originally came in<br>through<br><!-- End of picture text -->

| would feel safer at an event if | knew the venue layout had been checked using a crowd movement simulation. 



<!-- Start of picture text -->
46 responses<br>30<br>20 23 (50%)%<br>16 (34.8%)<br>10<br>7 (15.2%)<br>0 (0%) 0 (0%)<br>ty)<br>1 2 3 4 5<br><!-- End of picture text -->

Crowded areas at an event make me want to avoid or change my planned path. 46 responses 



<!-- Start of picture text -->
= 30 (65.2%)<br>20<br>10<br>8 (17.4%) 8 (17.4%)<br>0 (0%) 0 (0%)<br>0<br>1 2 3 4 5<br><!-- End of picture text -->

182 

###### **APPENDIX K** 

Results & Findings - Fire Safety and Enforcement Officer 

Before participating, please confirm your consent. Your responses will remain anonymous and will be used for academic research purposes only. 

6 responses 



<!-- Start of picture text -->
@| agree to participate and understand my<br>data will be used confidentially.<br>@ | do not agree to participate.<br>100%<br>the fire safety inspection, regulatory enforcement, or safety<br>buildings and events?<br>@ Yes<br>@ No<br>100%<br><!-- End of picture text -->

Are you currently involved in the fire safety inspection, regulatory enforcement, or safety management of public assembly buildings and events? 6 responses 

Professional Role (Choose the one that best fits your experience) 6 responses 



<!-- Start of picture text -->
@ Fire Safety Consultant / Engineer<br>@ BFP Fire Inspector/Enforcement Officer<br>@ Building Official (LGU)<br>@ Certified Safety Officer (OSH/Private<br>100% Sector)<br><!-- End of picture text -->

Length of Experience in Fire Safety or Regulatory Enforcement 

6 responses 



<!-- Start of picture text -->
@ Less than 1 year<br>@ 1-3 years<br>@ 4-6 years<br>@ More than 6 years<br><!-- End of picture text -->

Which methods do you currently use to validate the safety of a submitted event floor plan? (Select all that apply) 6 responses 



<!-- Start of picture text -->
Manual measurement/calculation ><br>using the Fire Code (RA 9514) BxOor<br>Digital review using CAD 6<br>software (AutoCAD, etc.) Oi)<br>Physical on-site inspection and ©<br>"walk-through" se as le<br>Checking against standard<br>capacity templates provided by 5 (83.3%)<br>the venue<br>0 4 2 3 4 5 6<br><!-- End of picture text -->

According to standard safety regulations (RA 9514), what is the most common minimum aisle width you enforce for temporary event layouts (e.g., trade fairs/conventions)? 6 responses 

@ 1.2 meters @ 1.5 meters @ Varies based on occupant load 



<!-- Start of picture text -->
100%<br><!-- End of picture text -->

In your experience, what is the #1 "Red Flag" or violation that causes an event floor plan to be rejected? (Select the most frequent) 6 responses 



<!-- Start of picture text -->
@ Obstruction of Fire Hose Cabinets or<br>Extinguishers<br>@ "Dead-end" corridors that are too long<br>@ Insufficient aisle width for the projected<br>crowd size<br>@ Tables/Booths placed too close to<br>emergency exit discharge points<br>@ Exceeding the venue's "Occupant Load"<br>(Overcrowding)<br><!-- End of picture text -->

What is the required "Clearance Radius" (empty space) that must be maintained around fire safety equipment (Hose Cabinets/Extinguishers) in a floor plan? 6 responses 



<!-- Start of picture text -->
@ 0.5 meters<br>@ 1.0 meter<br>@ Option 3<br><!-- End of picture text -->



<!-- Start of picture text -->
@ 1.5 meters<br><!-- End of picture text -->



<!-- Start of picture text -->
100%<br><!-- End of picture text -->



<!-- Start of picture text -->
@ No specific measurement, just "visible<br>and accessible e<br><!-- End of picture text -->

| am confident that manual floor plan reviews (blueprints/PDFs) are sufficient to identify all potential crowd bottlenecks before an event starts. 

6 responses 



<!-- Start of picture text -->
6 (100%)<br>4<br>2<br>0 (0%) 0 (0%) 0 (0%) 0 (0%)<br>()<br>1 2 3 4 5<br><!-- End of picture text -->

Al-powered systems that automatically "flag" fire code violations in a drawing can significantly improve public safety outcomes. 

6 responses 



<!-- Start of picture text -->
@ Strongly Disagree<br>@ Strongly Agree<br>83.3%<br><!-- End of picture text -->

| would trust an automated system to pre-calculate the "Occupant Load Factor" if it were based strictly on the formulas in the Fire Code. 

6 responses 



<!-- Start of picture text -->
@ Strongly Disagree<br>@ Strongly Agree<br>100%<br><!-- End of picture text -->

Which automated features of VenFlo would be most helpful for your inspection/review process? (Select up to three) 

6 responses 



<!-- Start of picture text -->
Automatic Violation Alerts" (e.g., 6 (100%)<br>Aisle too narrow)<br>Automated Occupant Load/ 4 (16.7%)<br>Capacity calculation<br>2D Crowding Forecast 6<br>(Heatmaps) DAO)<br>Exportable Sately Compliance 5 (83.3%)<br>Report" for every layout<br>Visual ellaClearance for FireZones a 6 (100%)<br>0 1 2 3 4 5 6<br><!-- End of picture text -->

In an automated floor planning system, which would you prioritize more for safety officials? 

6 responses 

- @ Precision: Strict mathematical accuracy to fire codes, even if the system is slower. 



<!-- Start of picture text -->
83.3%<br><!-- End of picture text -->

- @ Efficiency: Rapid visualization of the layout, even if the measurements are approximations. 

- @ Balanced Integration: A mix of both speed and safety accuracy. 



<!-- Start of picture text -->
mniversity of cebu<br>College of Computer Studies<br>Capstone30 (Capstone Project 1) Consultation Logs Form<br>enFle: H- P a 2 Tt, O P<br>Name of Proponents: Han song Carl C- Malaiay Marc Lows, S00<br>Oanel “VY. flores<br>Crp ame Bryce Pp. Mencder<br>KRKRRRRKRLRKL<br>eGrs lll oSaFSSae<br>should be within: Remarks: i<br>Chapter Adjuit Page Number , morgin and cau. ||<br>delivered | must be completely U<br>for adviser’s evaluation —_)]ssss<br>TT<br>2nd Consultation |xrd  ETSex,TE Saar 7)<br>should be within: Remarks: * I<br>Chapter 1 and 2 must be completely Adjust comparative Matrix ga<br>delivered for adviser’s evaluation ne<br>Sh<br>ej<br>——hh<br>Sr * \] ,<br> Conan aa<br>should eo<br> be within: Remarks: /<br>completelyChapterdeliveredI, 2, and3for mustadviscr’sbe K ewe Gantt Chart iMprove= e¥érali rmat. ||<br>evaluation —<br>a<br>fAV as<br><!-- End of picture text -->

NOTE: Defense week: 



<!-- Start of picture text -->
soniversaty ef order<br>College of Computer Studies<br>Capstane30 (Capstone Project 1) Consultation Logs Form<br>CapstoneName of  ProjectProponents:Tite: __Han_song—Cari_¢:Yaaro: an Al-poweredMalalaySparial optimizationa — eTPeeSystem —2 naneehe Safety tomphant<br>Daniel v= Flores _ Mare toute Goce ____—.<br>ai es AAO<br>Nene eee ee eee ee; me TmaEeTanEI nanan a<br>Consultations Date and Time of Consultation Project Manager's Signature Censor's Signature<br>1st Consultation dvly Orv<br>Cispeer __Fix Margin , spaung and Fon? #2ef-00<br>delivered forImustbecomplettty censors evaluation ienn).EE —————————— $$<br>nee ———————————————— ee<br>2d Consuteaton a Fe ae | ae<br>should be within: Remarks:<br>oe Can fy Worcling and paraphrate, -<br>oe shucks <r i a er Ae a ee ae<br>deliveredfor censor’s evaluation<br>SEshould be within: Remarks:¢ Comparatyve NS and ‘rp roves+<br>Chapter 1, 2, and 3 must be Revite ra<br><!-- End of picture text -->

NOTE: Defense week: 

(Signature of Censor over printed name) 

Me.( . UniversityCollege of ofComputerCebu Studies 

## Date: Vuly &, 202¢ 

##### CENSOR'SCERTIFICATE 

This is to certify that the undersigned has reviewed and went through all the pages of the proposed project study research manuscript titled: 

Ventlo: An Al- Powered Spahal %ptmizaheyn Systtm Ar Saftey compliant event Floor Planniney « 

as against the sct of structural rules that govern the composition of sentences, phrases, and words in the English language as well as the technical terms, syntax (format, cte.) and semantics appropriate for the Information Technology and Computing fields. 



<!-- Start of picture text -->
Signed: Conforme:<br>a me=f<br>Noted:<br>Viser<br><!-- End of picture text -->

### VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING LOGISTICS ANALYTICS 

by Judy 4nn Gimena 

###### General metrics 



<!-- Start of picture text -->
54,107 7,399 344 Z29min35sec 56 min54sec<br>characters words sentences reading speaking<br>time time<br><!-- End of picture text -->



<!-- Start of picture text -->
Score Writing Issues<br>Issues left Critical Advanced<br>This text scores better than 99%<br>of all texts checked by Grammiarly<br><!-- End of picture text -->



<!-- Start of picture text -->
Plagiarism<br>1 93<br>7 Sources<br>1% of your taxt matches 93 sources on the web<br>orin archives of academic publications<br><!-- End of picture text -->

# VENFLO:AN Al-POWERED SPATIAL OPTIMIZATION SYSTEM FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING LOGISTICS ANALYTICS 

by Judy Ann Gimena 



<!-- Start of picture text -->
General metrics<br><!-- End of picture text -->



<!-- Start of picture text -->
81,518 11,839 522 47 min21sec 17hr31 min<br>characters words sentences reading speaking<br>time time<br>Score Writing Issues<br>38 14 24<br>Issues left Critical Advanced<br>This text scores better than 99%<br>of all texts checked by Grammarly<br><!-- End of picture text -->



<!-- Start of picture text -->
Plagiarism<br>1 125<br>a<br>sources<br>135 of your text matches 125 sources on the web<br>or in archives of academic publications<br><!-- End of picture text -->

193 

#### **TEAM COMPOSITION** 

###### **<u>Personal Information</u>** 

**Name                           :** Bryce P. Mendez 

**Address                       :** Gun Ob Progress, Lapu Lapu City **Contact Number        :** 09685861110 

**Email Address            :** brycemendez570@gmail.com **Date of Birth               :** May 27, 2005 



**Place of Birth              :** Pajo, Lapu-Lapu City 

**Civil Status                  :** Single 

**Religion                        :** Roman Catholic 

###### **<u>Educational Background</u>** 

**2023 - Present** College Education 

**2021 - 2023** Secondary Education 

**2011 - 2017** Elementary Education 

194 

###### **<u>Personal Information</u>** 

**Name                           :** Marc Louise Goco 

**Address                       :** Baas Pagsabungan, Mandaue City **Contact Number        :** 09919003880 

**Email Address            :** gocolouise@gmail.com 

**Date of Birth               :** March 2, 2004 



**Place of Birth              :** Cebu City, Cebu 

**Civil Status                  :** Single **Religion                        :** Roman Catholic 

###### **<u>Educational Background</u>** 

**2023 - Present** College Education 

University of Cebu - Banilad Campus 

Bachelor of Science in Information Technology Gov. M. Cuenco Ave, Cebu City, 6000 Cebu 

**2021 - 2023** Secondary Education 

University of Cebu - Banilad Campus 

Gov. M. Cuenco Ave, Cebu City, 6000 Cebu 

**2011 - 2017** Elementary Education 

Luke Christian Institute Inc. 

Baas Pagsabungan Mandaue City, Cebu 

195 

###### **<u>Personal Information</u>** 

**Name                           :** Han Song Carl Malalay 

**Address                       :** San Vicente Lilo-an Cebu 

**Contact Number        :** 09273658472 

**Email Address            :** malalayhansong14@gmail.com 

**Date of Birth               :** January 17, 2004 

**Place of Birth              :** Cebu City 

**Civil Status                  :** Single **Religion                        :** Roman Catholic 



###### **<u>Educational Background</u>** 

**2023 - Present** College Education 

University of Cebu - Banilad Campus 

Bachelor of Science in Information Technology 

Gov. M. Cuenco Ave, Cebu City, 6000 Cebu 

**2017 - 2022** Secondary Education 

Arcelo Memorial National High School 

San Vicente Lilo-an Cebu 

**2010 - 2016** Elementary Education 

Simeon Ayuda Elementary School 

San Vicente Lilo-an Cebu 



<!-- Start of picture text -->
g<br><!-- End of picture text -->

~~-~~ g 

