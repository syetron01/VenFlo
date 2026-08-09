### **VENFLO: AN AI-POWERED SPATIAL OPTIMIZATION SYSTEM** ![](media/image133.png){width="0.18541666666666667in" height="0.23541666666666666in"}

### **FOR SAFETY-COMPLIANT EVENT FLOOR PLANNING** 

### **AND LOGISTICS ANALYTICS**

A Capstone Proposal

Presented to the Faculty of the

College of Computer Studies, University of Cebu

In Partial Fulfillment of the Requirements

for the degree of Bachelor of Science in Information Technology

By

Dariel V. Flores

Marc Louise L. Goco

Han Song Carl C. Malalay

Bryce P. Mendez

Engr. Joel A. Lasola

Adviser

July 2026

**ACKNOWLEDGEMENT**

The completion of this research study would not have been possible
without the support, guidance, and encouragement of the individuals who
contributed to its success. The researchers of VenFlo would like to
offer their sincere thanks to all who contributed to this journey.

First of all, we are deeply thankful to God for giving us wisdom,
strength, perseverance, and guidance throughout this study. We are also
very thankful to our parents and families for their continuous support,
understanding, and encouragement, which urged us on in the face of the
difficulties we encountered.

We express our sincere gratitude to our research adviser, Engr. Joel A.
Lasola, for his valuable guidance, expertise, patience, and constructive
feedback throughout the development of this study. His insights and
recommendations made a great contribution to the completion and
betterment of this research.

Our professors and instructors also deserve our thanks for giving us the
knowledge and guidance to build the academic foundation needed for this
undertaking. Their teaching and support have been an important part of
our growth as students and researchers.

We sincerely appreciate all respondents\' and participants\' time,
cooperation, and willingness to share valuable information that is
essential to the successful completion of this research study.

Last but not least, we would like to sincerely thank our classmates,
friends, and everyone who encouraged and supported us throughout this
journey. Every contribution, big or small, has been meaningful to this
study and is greatly appreciated.

**DEDICATION**

This study is dedicated to all event organizers, venue managers, safety
officers, and planners who continuously strive to create safe,
efficient, and well-organized environments for every event. May this
research contribute to improving event-planning practices by leveraging
intelligent technologies that promote safety, compliance, and
operational excellence.

This work is also dedicated to our parents and families for their
continued support, encouragement, and sacrifices for believing in us
throughout our academic journey. We are very grateful for their guidance
and encouragement, which have been an unfailing source of strength in
the face of the challenges we encountered in completing this study.

Above all, we dedicate this work to God Almighty for granting us wisdom,
perseverance, strength, and guidance throughout every stage of this
endeavor. His blessings have enabled us to pursue our goals and complete
this research.

Furthermore, this study is dedicated to our professors, instructors, and
adviser, Engr. Joel A. Lasola, whose knowledge, guidance, and
constructive insights greatly contributed to this project\'s
development. Their dedication to education has inspired us to continue
learning and improving as future professionals in the field of
technology.

This research is also dedicated to the respondents and to the people who
devoted their time, experiences, and valuable insights to make this
research possible. The PIs\' participation was important for giving
direction and contributing to the success of this work.

Lastly, this research is dedicated to future researchers, developers,
and innovators who seek to explore the potential of artificial
intelligence and spatial optimization technologies. May this study serve
as a foundation for further advancements and inspire the development of
innovative solutions that enhance safety, efficiency, and
decision-making in various industries.

To everyone who believes in the power of technology, research, and
innovation to create meaningful change, this work is dedicated.

+:--------------------------------------------------------------:+-----+
| > **TABLE OF CONTENTS**                                        |     |
+----------------------------------------------------------------+-----+
| > **ACKNOWLEDGEMENT**                                          | i   |
+----------------------------------------------------------------+-----+
| > **DEDICATION**                                               | ii  |
+----------------------------------------------------------------+-----+
| > **TABLE OF CONTENTS**                                        | iii |
+----------------------------------------------------------------+-----+
| > **LIST OF TABLES**                                           | v   |
+----------------------------------------------------------------+-----+
| > **LIST OF FIGURES**                                          | vi  |
+----------------------------------------------------------------+-----+
| > **CHAPTER I INTRODUCTION**                                   | 1   |
+----------------------------------------------------------------+-----+
| > Rationale of the Study                                       | 2   |
+----------------------------------------------------------------+-----+
| > Objectives of the Study                                      | 4   |
+----------------------------------------------------------------+-----+
| > Scope and Limitations of the Study                           | 5   |
+----------------------------------------------------------------+-----+
| > Significance of the Study                                    | 7   |
+----------------------------------------------------------------+-----+
| > Flow of the Study                                            | 8   |
+----------------------------------------------------------------+-----+
| > Definition of Terms                                          | 9   |
+----------------------------------------------------------------+-----+
| > **CHAPTER II REVIEW OF RELATED LITERATURE**                  | 11  |
+----------------------------------------------------------------+-----+
| > Theoretical Background                                       | 11  |
+----------------------------------------------------------------+-----+
| > Related Literature                                           | 13  |
+----------------------------------------------------------------+-----+
| > Related Studies                                              | 15  |
+----------------------------------------------------------------+-----+
| > Comparative Matrix                                           | 19  |
+----------------------------------------------------------------+-----+
| > **CHAPTER III RESEARCH METHODOLOGY**                         | 24  |
+----------------------------------------------------------------+-----+
| > Software Engineering Methodology                             | 24  |
+----------------------------------------------------------------+-----+
| > Planning/Conception-Initiation Phase                         | 26  |
+----------------------------------------------------------------+-----+
| > Business Model Canvas                                        | 35  |
+----------------------------------------------------------------+-----+
| > Program Workflow                                             | 38  |
+----------------------------------------------------------------+-----+
| > Validation Board                                             | 50  |
+----------------------------------------------------------------+-----+
| > Gantt Chart/PERT Chart                                       | 51  |
+----------------------------------------------------------------+-----+
| Functional Decomposition Diagram                               | 58  |
+----------------------------------------------------------------+-----+
| > Analysis and Design Phase                                    | 62  |
+----------------------------------------------------------------+-----+
| > Use Case Diagram/DFD                                         | 62  |
+----------------------------------------------------------------+-----+
| > User Interface Design                                        | 67  |
+----------------------------------------------------------------+-----+
| > Storyboard                                                   | 111 |
+----------------------------------------------------------------+-----+
| > Database Design                                              | 118 |
+----------------------------------------------------------------+-----+
| > Entity Relationship Diagram                                  | 119 |
+----------------------------------------------------------------+-----+
| > Data Dictionary                                              | 121 |
+----------------------------------------------------------------+-----+

+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > Network Design                              | 135   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Network Model                               | 135   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Network Topology                            | 136   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Deployment/Construction/Build Phase         | 138   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Technology Stack Diagram                    | 138   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Software Specification                      | 140   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Hardware Specification                      | 141   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > Program Specification                       | 142   |
|                                                                                                                                   +-----------------------------------------------+-------+
|                                                                                                                                   | > List of Modules                             | 143   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
| > [**REFERENCES**](https://docs.google.com/document/d/1m_srM-fi_XyzVr5P_MLE9ELSfTRFzPgli37vWs4BKWY/edit#heading%3Dh.t35kau9tqvme) |                                               | 146   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
| > [**APPENDICES**](https://docs.google.com/document/d/1m_srM-fi_XyzVr5P_MLE9ELSfTRFzPgli37vWs4BKWY/edit#heading%3Dh.wg5si0gnq51h) |                                               | 150   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX A -- Transmittal Letter -- Event   | 150   |
|                                                                                                                                   | > Planner                                     |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX B -- Transmittal Letter - Event    | 151   |
|                                                                                                                                   | > Attendees                                   |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX C -- Transmittal Letter -- Cebu    | 152   |
|                                                                                                                                   | > City Fire Office                            |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX D -- Transmittal Letter - Fire     | 153   |
|                                                                                                                                   | > Safety Officials                            |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX E -- Transmittal Letter - Dean     | 154   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX F -- Research Instrument - Event   | 155   |
|                                                                                                                                   | > Planners                                    |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX G -- Research Instrument - Fire    | 158   |
|                                                                                                                                   | > Safety Officials                            |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX H -- Research Instrument - Event   | 161   |
|                                                                                                                                   | > Attendees                                   |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX I -- Results & Findings - Event    | 165   |
|                                                                                                                                   | > Planners                                    |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX J -- Results & Findings - Event    | 170   |
|                                                                                                                                   | > Attendees                                   |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX K -- Results & Findings - Fire     | 177   |
|                                                                                                                                   | > Safety Officials                            |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX L -- Consultation Logs - Adviser   | 182   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX M -- Consultation Logs - Censor    | 183   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX N -- Censor's Certificate          | 184   |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+
|                                                                                                                                   | > APPENDIX O -- Grammarly Results - Chapter I | 185   |
|                                                                                                                                   | > and II                                      |       |
|                                                                                                                                   | >                                             | 186   |
|                                                                                                                                   | > APPENDIX P - Grammarly Results - Chapter    |       |
|                                                                                                                                   | > III                                         |       |
+-----------------------------------------------------------------------------------------------------------------------------------+-----------------------------------------------+-------+

**TEAM COMPOSITION** 187

> **LIST OF TABLES**

+-----------+------------------------------------------------+----------+
| > **Table | > **Table Name**                               | **Page   |
| > No.**   |                                                | No.**    |
+-----------+------------------------------------------------+----------+
| > 1       | > Comparative Matrix                           | 19       |
+-----------+------------------------------------------------+----------+
| > 2       | > Comparative Matrix Summary                   | 22       |
+-----------+------------------------------------------------+----------+
| > 3       | > Agile Sprint Plan                            | 26       |
+-----------+------------------------------------------------+----------+
| > 4       | > Business Model Canvas                        | 36       |
+-----------+------------------------------------------------+----------+
| > 5       | > Validation Board                             | 50       |
+-----------+------------------------------------------------+----------+
| > 6       | > Gantt Chart                                  | 52       |
+-----------+------------------------------------------------+----------+
| > 7       | > User                                         | 121      |
+-----------+------------------------------------------------+----------+
| > 8       | > Project                                      | 122      |
+-----------+------------------------------------------------+----------+
| > 9       | > SharedLink                                   | 123      |
+-----------+------------------------------------------------+----------+
| > 10      | > Asset                                        | 124      |
+-----------+------------------------------------------------+----------+
| > 11      | > AssetPlacement                               | 125      |
+-----------+------------------------------------------------+----------+
| > 12      | > VenueType                                    | 126      |
+-----------+------------------------------------------------+----------+
| > 13      | > VenueCapture                                 | 127      |
+-----------+------------------------------------------------+----------+
| > 14      | > CapturedPhoto                                | 128      |
+-----------+------------------------------------------------+----------+
| > 15      | > FireCodeRule                                 | 129      |
+-----------+------------------------------------------------+----------+
| > 16      | > ComplianceViolation                          | 130      |
+-----------+------------------------------------------------+----------+
| > 17      | > SimulationRun                                | 131      |
+-----------+------------------------------------------------+----------+
| > 18      | > FlowAnalyticsReport                          | 132      |
+-----------+------------------------------------------------+----------+
| > 19      | > Notification                                 | 133      |
+-----------+------------------------------------------------+----------+
| > 20      | > SystemLog                                    | 134      |
+-----------+------------------------------------------------+----------+
| > 21      | > Report                                       | 135      |
+-----------+------------------------------------------------+----------+
| > 22      | > Technology Stack                             | 138      |
+-----------+------------------------------------------------+----------+
| > 23      | > Software Specification                       | 140      |
+-----------+------------------------------------------------+----------+
| > 24      | > Hardware Specification                       | 141      |
+-----------+------------------------------------------------+----------+
| > 25      | > List of Modules                              | 142      |
+-----------+------------------------------------------------+----------+
|           |                                                |          |
+-----------+------------------------------------------------+----------+

> **LIST OF FIGURES**

+------------+------------------------------------------------+----------+
| > **Figure | > **Figure Name**                              | **Page   |
| > No.**    |                                                | No.**    |
+------------+------------------------------------------------+----------+
| > 1        | > Flow of the Study                            | 8        |
+------------+------------------------------------------------+----------+
| > 2        | > Agile Methodology                            | 24       |
+------------+------------------------------------------------+----------+
| > 3        | > Program Workflow - Event Planners            | 39       |
+------------+------------------------------------------------+----------+
| > 4        | > Program Workflow - System Admin              | 46       |
+------------+------------------------------------------------+----------+
| > 5        | > Functional Decomposition Diagram             | 58       |
+------------+------------------------------------------------+----------+
| > 6        | > Use Case Diagram                             | 63       |
+------------+------------------------------------------------+----------+
| > 7        | > User Interface Design - Landing Screen       | 67       |
+------------+------------------------------------------------+----------+
| > 8        | > User Interface Design - Login Screen         | 68       |
+------------+------------------------------------------------+----------+
| > 9        | > User Interface Design - Register Screen      | 69       |
+------------+------------------------------------------------+----------+
| > 10       | > User Interface Design - Overview / Dashboard | 70       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 11       | > User Interface Design - Dashboard - Start    | 71       |
|            | > New Project Modal Screen                     |          |
+------------+------------------------------------------------+----------+
| > 12       | > User Interface Design - Upload Venue Images  | 72       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 13       | > User Interface Design - Generate Layout      | 73       |
|            | > Canvas with Chat Assistant Screen            |          |
+------------+------------------------------------------------+----------+
| > 14       | > User Interface Design - Review & Confirm     | 74       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 15       | > User Interface Design - Project List Screen  | 75       |
+------------+------------------------------------------------+----------+
| > 16       | > User Interface Design - Notifications Screen | 76       |
+------------+------------------------------------------------+----------+
| > 17       | > User Interface Design - Layout Editor /      | 77       |
|            | > Canvas Screen                                |          |
+------------+------------------------------------------------+----------+
| > 18       | > User Interface Design - Constraint Analysis  | 78       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 19       | > User Interface Design - Simulation Screen    | 79       |
+------------+------------------------------------------------+----------+
| > 20       | > User Interface Design - Flow Analytics       | 80       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 21       | > User Interface Design - Fire Code References | 81       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 22       | > User Interface Design - Compliance           | 82       |
|            | > Guidelines Screen                            |          |
+------------+------------------------------------------------+----------+
| > 23       | > User Interface Design - Account Settings     | 83       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 24       | > User Interface Design - Preferences Screen   | 84       |
+------------+------------------------------------------------+----------+
| > 25       | > User Interface Design - Simulation &         | 85       |
|            | > Compliance Engine Configuration Screen       |          |
+------------+------------------------------------------------+----------+
| > 26       | > User Interface Design - Project Statistics & | 86       |
|            | > Reports Screen                               |          |
+------------+------------------------------------------------+----------+
| > 27       | > User Interface Design - Admin Dashboard /    | 87       |
|            | > System Command Center Screen                 |          |
+------------+------------------------------------------------+----------+
| > 28       | > User Interface Design - System Logs Screen   | 88       |
+------------+------------------------------------------------+----------+
| > 29       | > User Interface Design - Manage Accounts      | 89       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 30       | > User Interface Design - Fire Code Rules      | 90       |
|            | > Management Screen                            |          |
+------------+------------------------------------------------+----------+
| > 31       | > User Interface Design - Display Management   | 91       |
|            | > Screen                                       |          |
+------------+------------------------------------------------+----------+
| > 32       | > User Interface Design - Admin Settings /     | 92       |
|            | > Configuration Suite Screen                   |          |
+------------+------------------------------------------------+----------+
| > 33       | > User Interface Design - Admin Profile Screen | 93       |
+------------+------------------------------------------------+----------+
| > 34       | > User Interface Design - Landing Screen       | 94       |
|            | > (Mobile)                                     |          |
+------------+------------------------------------------------+----------+
| > 35       | > User Interface Design - Login Screen         | 95       |
|            | > (Mobile)                                     |          |
+------------+------------------------------------------------+----------+
| > 36       | > User Interface Design - Register Screen      | 96       |
|            | > (Mobile)                                     |          |
+------------+------------------------------------------------+----------+
| > 37       | > User Interface Design - Forget Password      | 97       |
|            | > Screen (Mobile)                              |          |
+------------+------------------------------------------------+----------+
| > 38       | > User Interface Design - Dashboard / Project  | 98       |
|            | > List Screen (Mobile)                         |          |
+------------+------------------------------------------------+----------+
| > 39       | > User Interface Design - New Project - AI     | 99       |
|            | > Capture / Manual Setup Modal Screen (Mobile) |          |
+------------+------------------------------------------------+----------+
| > 40       | > User Interface Design - Camera / Upload      | 100      |
|            | > Venue Corner Images Screen (Mobile)          |          |
+------------+------------------------------------------------+----------+
| > 41       | > User Interface Design - Camera Capture       | 101      |
|            | > Screen (Mobile)                              |          |
+------------+------------------------------------------------+----------+
| > 42       | > User Interface Design - Generating Layout -  | 102      |
|            | > Processing State Screen (Mobile)             |          |
+------------+------------------------------------------------+----------+
| > 43       | > User Interface Design - Generated Venue      | 103      |
|            | > Canvas Screen (Mobile)                       |          |
+------------+------------------------------------------------+----------+
| > 44       | > User Interface Design - Review & Confirm -   | 104      |
|            | > Project Summary Screen (Mobile)              |          |
+------------+------------------------------------------------+----------+
| > 45       | > User Interface Design - Mobile Floor Plan    | 105      |
|            | > Viewer Screen(Mobile)                        |          |
+------------+------------------------------------------------+----------+
| > 46       | > User Interface Design - Compliance Report    | 106      |
|            | > Viewing Screen (Mobile)                      |          |
+------------+------------------------------------------------+----------+
| > 47       | > User Interface Design - Notifications Screen | 107      |
|            | > (Mobile)                                     |          |
+------------+------------------------------------------------+----------+
| > 48       | > User Interface Design - Offline Blueprint    | 108      |
|            | > Sync Screen(Mobile)                          |          |
+------------+------------------------------------------------+----------+
| > 49       | > User Interface Design - Regulations Screen   | 109      |
|            | > (Mobile)                                     |          |
+------------+------------------------------------------------+----------+
| > 50       | > User Interface Design - Account Settings     | 110      |
|            | > Screen (Mobile)                              |          |
+------------+------------------------------------------------+----------+
| > 51       | > User Interface Design - Event Planner        | 111      |
|            | > Storyboard (Web - Free Tier)                 |          |
+------------+------------------------------------------------+----------+
| > 52       | > User Interface Design - Event Planner        | 112      |
|            | > Storyboard (Web - Premium Tier)              |          |
+------------+------------------------------------------------+----------+
| > 53       | > User Interface Design - Event Planner        | 114      |
|            | > Storyboard (Mobile - Free Tier)              |          |
+------------+------------------------------------------------+----------+
| > 54       | > User Interface Design - Event Planner        | 115      |
|            | > Storyboard (Mobile - Premium Tier)           |          |
+------------+------------------------------------------------+----------+
| > 55       | > User Interface Design - System Admin         | 117      |
|            | > Storyboard (Web)                             |          |
+------------+------------------------------------------------+----------+
| > 56       | > Entity Relationship Diagram                  | 119      |
+------------+------------------------------------------------+----------+
| > 57       | > VenFlo Network Model                         | 136      |
+------------+------------------------------------------------+----------+
| > 58       | > VenFlo Network Topology                      | 137      |
+------------+------------------------------------------------+----------+

**CHAPTER I**![](media/image133.png){width="0.3020833333333333in"
height="0.36875in"}

**INTRODUCTION**

Event planning is the foundation of safe public gatherings, but the
systems created to support them often miss the realities on the ground.
Event planners learn from experience to create complex spatial
arrangements in many large-scale venues, often without the help of
predictive tools or real-time layout guidance (Sum, 2025). Dynamic
conditions are difficult to predict in architecture, often resulting in
static designs, slow responses, and spatial hazards left unaddressed
(Al-Sadoon et al., 2025). Disjointed planning misallocates resources and
makes scaling up event operations increasingly difficult. Conventional
floor-planning methods are becoming increasingly unsuitable for the
real-time needs of high-density event management.

This gap becomes particularly apparent when planners ignore spatial
issues until an event is already underway. Timely detection of
bottlenecks, blocked exits, and non-compliant layouts is rarely achieved
by visual inspection alone. Planners can only detect these problems
after the opportunity for safe intervention has passed (Al-Sadoon et
al., 2025). Many planners still use manual drafting and static floor
plan reviews, tools that were not intended to identify the dynamic
spatial conflicts that arise in high-density environments. Poor space
design that fails to account for actual crowd flow can significantly
elevate the risk of physical injuries and hinder evacuations (Liao et
al., 2025). If a planning process does not anticipate these problems
early, it will always be behind the curve.

Other fields have already developed tools that could address this
problem, but event planning has not yet fully adopted them. Liao et al.
(2025) demonstrated that artificial intelligence-driven layout
optimization and generative design can automate spatial configurations
and support compliance verification in complex environments. In the
Philippine context specifically, cost, technical barriers, and a lack of
locally adapted solutions remain obstacles to event planners\' access to
these tools (Sum, 2025). Technological advancements have occurred, but
developers have not yet translated these into practical tools for event
planners to use on the ground (Al-Sadoon et al., 2025).

The current planning methods were not designed to meet the demands, and
this mismatch is the source of the ongoing gap. Manual floor planning is
time-consuming and offers little flexibility once a layout is set, while
static architectural models fail to represent how spatial conditions
change during an event (Al-Sadoon et al., 2025). Planners have a hard
time keeping up with safety standards, such as aisle widths and egress
clearances, without automated checking tools. Researchers have
demonstrated that a combination of heuristic optimization and
Density-aware visualization can fill this gap, enabling planners to
design and test layouts against real spatial constraints rather than
crude approximations (Liao et al., 2025).

This study introduces VenFlo, a comprehensive venue layout planning
system that integrates heuristic optimization, compliance validation,
and 2D density heatmap visualization within a single, unified platform.
The system streamlines the design process by using camera-based venue
scanning to convert physical images into digital floor plans, which can
then be automatically populated by an AI-driven chatbot or manually
customized via an intuitive drag-and-drop asset interface. By automating
asset placement based on specific venue geometry and performing rigorous
constraint analysis, the system ensures that every layout adheres to
fire safety and spatial compliance standards. Furthermore, VenFlo
transcends static design by simulating crowd movement to proactively
identify bottlenecks and provide real-time visual density feedback
across the floor plan. By combining these advanced functions, VenFlo
offers event planners a highly practical tool for making decisions that
are both operationally efficient and safety-compliant, contributing a
locally relevant solution to the growing field of applied spatial
intelligence in event management.

**Rationale of the Study**

Large-scale event venues pose a global public safety problem due to
crowd disasters and evacuation failures. Mass gatherings are, by nature,
characterized by high densities of people in closed or semi-enclosed
spaces, which make them prone to structural bottlenecks and sudden
increases in crowd congestion (Üsten et al., 2023; Helbing & Mukerji,
2012). Research on crowd dynamics and layout design suggests that
suboptimal spatial arrangements, such as narrow walkways, complex exit
designs, or blocked emergency exits, increase the likelihood of
crushing, physical injury, and psychological panic in an emergency
(Lügering et al., 2022; Sieben & Postmes, 2025). In addition, static
architectural safety assessments and traditional planning metrics often
fail to account for changes in egress routes due to temporary furniture,
booths, and staging in real-world operations (Toprakli & Satır, 2025;
Haghani & Ronchi, 2024). Therefore, venue owners and event managers find
it challenging to balance the best use of available space and proactive
risk mitigation. In return, traditional design approaches are proven
ineffective in high-risk and high-density settings (Üsten et al., 2023;
Helbing & Mukerji, 2012). Therefore, it is necessary to study the active
role of spatial configurations in crowd behavior and safety to shift
from reactive crowd management to proactive prevention at the design
stage.

In the Philippines, safety during large public events is governed by
Republic Act No. 9514, the Fire Code of the Philippines, and its Revised
Implementing Rules and Regulations (RIRR) (Cipriano et al., 2026). The
legal framework stipulates strict requirements for assembly spaces,
including occupant load limits, minimum aisle and corridor widths, door
clearances, and the maximum travel distance to reach emergency exits
(Bureau of Fire Protection \[BFP\], 2008). Layout compliance
verification, however, remains largely a manual, reactive process.
Inspectors and coordinators use standard drafting tools to check plans
sequentially; this is a slow, error-prone process that cannot simulate
real-time crowd behavior or complex asset placement (Zhang, 2022;
Toprakli & Satır, 2025). Manual asset placement alone cannot guarantee
regulatory compliance; thus, optimal layout configuration and safety
validation must be incorporated into a single design process (Adrian et
al., 2020). It is important to research this area to know how to verify
these strict regulatory boundaries programmatically and to make
compliance inspections easier.

The operational pressure is particularly acute in Cebu, a major regional
hub for business exhibitions, conventions, and MICE (Meetings,
Incentives, Conferences, and Exhibitions) events in the Philippines.
Capacity at local venues is growing rapidly, forcing coordinators to
constantly redesign multi-purpose layouts to accommodate different event
profiles, from high-movement conventions to structured-density gala
ceremonies (SunStar Cebu, 2023; Philippine Information Agency \[PIA\],
2026). The planners are often under high stress, as they must manually
compute coordinates to optimize space while meeting required safety
clearances, all under tight setup deadlines and rapid event turnovers
(PIA, 2026; SunStar Cebu, 2023). According to SunStar Cebu (2023), the
regional event industry is very punctual. Plans are reviewed but remain
static, lacking dynamic safety verification. This puts the event at risk
for regulatory issues and physical modifications in the later stages. It
is crucial to investigate these localized, high-turnover venue
challenges to develop spatial planning methods that reconcile Cebu\'s
rapid commercial growth with rigorous public safety.

Although there is existing research on generative floor plan modeling
(Wang & Pajarola, 2026) and retrospective evacuation modeling (Toprakli
& Satır, 2025), a major research gap remains in combining automated
asset placement with real-time, regulatory-compliant validation.
Existing event planning tools are primarily focused on aesthetic
rendering or manual drag-and-drop operations, which force planners to
use trial-and-error design methods and prevent them from
programmatically verifying safety parameters. There is also no
lightweight, web-accessible solution for validating temporary floor plan
layouts against the statutory requirements of the Philippine Fire Code
(RA 9514). So, there is an open gap in translating localized
legal-compliance boundaries into active computational constraints that
prevent hazards before the physical setup starts. This research is
required to address this gap and identify the exact requirements for a
unified digital workflow that integrates automated spatial optimization
with real-time compliance validation.

As an information technology research team, we are uniquely positioned
to tackle this interdisciplinary problem. The fire safety inspectors and
event managers have domain expertise but lack the computational
frameworks needed to automate and evaluate complex layouts dynamically.
We are experts in software engineering, database design, and algorithmic
optimization, which allows us to transform static regulatory texts into
active computational boundaries. This will allow us to build an
efficient, interactive solution that reduces manual coordinate planning
and mathematically proves the layout\'s structural integrity through
logic and automated rule-checking. This technical expertise enables the
research team to effectively bridge the gap between statutory code
compliance and practical event operations.

Ultimately, the practical benefits of this study to all stakeholders in
the event management ecosystem are substantial. This research provides a
proactive approach for event organizers and venue managers to avoid
delays in layout rejection, reduce the mental burden of manual planning,
and ensure smooth venue transitions. The study will serve as a basis for
regulatory agencies, such as the Bureau of Fire Protection, to digitize
and streamline the safety verification process for Fire Safety
Inspection Certificate (FSIC) audits, thereby reducing administrative
backlogs. This research mitigates the risks of overcrowding,
bottlenecks, and physical injury to the general public, providing peace
of mind during mass gatherings. This work transforms conventional floor
planning into a proactive, predictive, and safe digital workflow
(Madhumitha et al., 2026; Weber et al., 2022), with the algorithmic
approach framed as a first-stage assistive support tool for layout
ideation (Shneiderman, 2022; Chang et al., 2021).

**Objectives of the Study**

This study aims to develop VenFlo, a spatial optimization and regulatory
compliance platform designed to assist event planners and venue managers
with AI-powered asset placement, real-time fire safety validation, 2D
density heatmaps, and proactive logistical analytics.

To achieve this study, the specific objectives are the following:

1.  To gather and analyze data from fire safety inspectors, event
    planners, and attendees to establish standardized spatial
    constraints and human movement parameters;

2.  To develop an image-processing module capable of scanning venue
    photos to generate digital floor plan geometries automatically;

3.  To design and develop an AI chatbot to automatically place furniture
    and equipment into the digital floor plan and an interactive
    drag-and-drop workspace;

4.  To implement a safety engine that performs constraint analysis, flow
    analytics, and crowd simulations on the layouts to visualize
    movement bottlenecks and identify fire code (RA 9514) violations;

5.  To evaluate the system's performance in terms of layout accuracy and
    safety compliance through technical testing and user usability
    assessments.

**Scope and Limitations**

The study centers on the design, construction, and testing of the
"VenFlo" platform, a tool used for event space planning. VenFlo uses AI
to help create venue layouts, working with geometric data and a set of
rules to find the best arrangements. It shows users simple 2D maps and
heatmaps to spot busy areas and help keep things safe. By considering
the number of people and the required equipment, the research intends to
develop layouts that work well, especially when many people are present
(Sum, 2025) This study is scoped specifically to MICE (Meetings,
Incentives, Conferences, and Exhibitions) events, such as conferences
and trade exhibition**s**, given their high-density, high-movement crowd
patterns and the layout complexity of booth/table configurations. Other
event types, including weddings, banquets, concerts, and large-scale
public assemblies, fall outside the scope of this study, as they involve
different occupancy dynamics and are not addressed by VenFlo\'s current
layout and simulation models.

In addition to automatically generating layouts, this study examines the
addition of rules to check compliance with fire safety standards. This
part makes sure that aisles are wide enough and emergency exits are
clear during planning. The platform will be tested using measures such
as safety checks, accuracy, layout realism, and speed in computer tests
(Al-Sadoon et al., 2025).

The study is limited to how this system works in real life. The biggest
one is that it needs good, up-to-date building data, which might not
show sudden changes in a building during an emergency. Furthermore,
while artificial intelligence can quickly produce many design
variations, it lacks the implicit knowledge and intuitive skills of
experienced practitioners. As a result, VenFlo functions best as a
decision-support system for initial planning rather than as a substitute
for human expertise (Adeleye, 2024).

The study also used general crowd data, which does not always match how
real people act or what different groups need when moving around.
Additionally, because computer models drove the primary research, it is
hard to say for sure how VenFlo would perform in a real event or over
many months (Jain et al., 2025).

VenFlo is designed and evaluated only for enclosed indoor environments.
Its layout generation, crowd simulations, and fire safety rule
validation are therefore limited to venues such as halls, conference
rooms, and covered arenas. The platform does not account for outdoor
conditions, including weather, variable lighting, open airflow, or
irregular terrain, all of which can influence crowd distribution,
evacuation behavior, and the effectiveness of safety measures.
Consequently, the findings and layouts generated by VenFlo should not be
directly applied to outdoor or semi-open venues without additional
environmental modeling and field validation (Nguyen, 2026).

Because this study is scoped to MICE conferences and trade exhibitions,
VenFlo\'s layout generation, compliance validation, and the crowd
simulation\'s movement parameters are specifically calibrated using
localized behavioral data gathered from the study\'s Event Attendees
Survey, limiting the simulation\'s baseline behaviors to the
demographics and dynamics captured within the local MICE event context.
The platform\'s applicability to other event formats, such as weddings,
banquets, concerts, or large-scale public assemblies, has not been
evaluated in this study, as these events involve different occupancy
classifications, seating arrangements, and crowd behaviors that fall
outside VenFlo\'s current scope. Extending the platform to these event
types would require additional model calibration and validation in
future work.

VenFlo\'s mobile application is limited to viewing and light annotation
of event layouts, compliance reports, and Flow Analytics visualizations.
Full layout editing, asset placement, and live crowd simulation are only
available on the web platform. This design choice reflects the greater
precision and screen real estate required for spatial layout work, but
it means mobile users cannot generate or modify layouts directly from
their devices.

VenFlo\'s four-corner venue capture feature is further scoped to simple,
single-room, rectangular or near-rectangular venue layouts. This feature
is intended for smaller function rooms and similar enclosed spaces where
a planner can reasonably photograph all four corners from within the
room. Larger or more complex MICE venues, such as full-scale convention
halls or exhibition centers with irregular shapes, movable partitions,
or structural columns, fall outside the reliable operating range of this
capture method, as camera-based estimation cannot maintain sufficient
measurement accuracy at that scale. For such venues, VenFlo instead
relies on admin-managed venue type templates. In this venue, structural
data is entered once by venue staff or system admin, based on existing
architectural floor plans, and reused across multiple projects rather
than re-estimated from photographs for every event.

VenFlo represents a major improvement in event safety through
data-driven spatial planning. The way it combines automated suggestions
with careful safety rules means event Organizers have another tool to
help set up spaces that work well and keep people safe. The goal of this
research is to ensure that simulated design principles work well in
real-world event management practices.

**Significance of the Study**

The study brings multiple benefits to various stakeholders involved in
or affected by the development and implementation of VenFlo.

**Event Planners.** Professional coordinators benefit from reduced
operational workload and increased efficiency. By automating routine
actions such as checking sizes, inspecting layouts, and calculating the
coordinates of safe assets, the system reduces the mental stress
planners endure. As a result, they will be able to concentrate more on
creative aspects rather than technical ones before setup begins.

**Regulatory Authorities.** Government officials, the Bureau of Fire
Protection, and safety inspectors will benefit from a unified,
data-driven platform for fast safety verification. The system
automatically validates layouts against fire code requirements in real
time, removing the need for manual, line-by-line compliance review.
Enforcement staff are also provided with two-dimensional visualization
tools that operate with user-friendly interfaces and compliance
validation modules to help them assess crowd behavior and emergency exit
accessibility. 

**Event Attendees**. Attendees are the primary beneficiaries of this
research and will benefit from improved physical safety and a more
finely tuned environment. By integrating predictive crowd flow modeling
and optimized exit configurations into the layout design, the system
minimizes travel distance and time during emergencies. This effectively
decreases the risk of serious injury, psychological panic, or casualties
during high-density mass gatherings.

**The researchers.** The researchers involved in the development of
VenFlo will acquire essential skills to integrate generative design with
heuristic engines and agent-based modeling systems into a single
operational system. The research demonstrates that architects can
achieve equilibrium between their intricate design elements and the
unyielding building codes through this method.

**The future researchers.** Researchers and developers in the fields of
architectural safety and automated spatial computing will benefit from
the methodologies and insights developed in this study. It will
encourage further innovation in the design of integrated tools for
automated asset layout generation, regulatory fire safety validation,
and real-time crowd density monitoring.

**Flow of the Study**

The diagram below illustrates the study\'s functional framework through
an input-process-output (IPO) model. The procedure involves capturing
venue imagery and regulatory safety data, which are then processed using
computer vision and heuristic optimization algorithms to ensure
compliance with fire codes and efficient crowd flow, ultimately
resulting in a safety-optimized event floor plan.

Figure 1: **[Flow of the Study]{.underline}**

Figure 1 illustrates the conceptual framework of the VenFlo study,
employing an Agile methodology within an Input-Process-Output (IPO)
model. This structure ensures that the system\'s architecture is
grounded in empirical data and refined through iterative development
cycles.

The input phase gathers the essential data required to build the venue
environment. This includes fire safety and egress standards, operational
insights from event planners, and attendee movement patterns collected
through surveys. Furthermore, physical venue imagery and spatial
dimensions are captured to provide the raw material for the platform\'s
digital scanning and digitization capabilities.

The Process block defines the system\'s computational engine, where raw
data is transformed into actionable spatial intelligence. This begins
with computer vision and image-to-geometry mapping to digitize physical
venue scans into a 2D workspace. Within this environment, Heuristic
Asset Coordination mathematically calculates the optimal coordinates for
equipment placement, while Regulatory Rule Mapping performs real-time
validation against the Fire Code of the Philippines. To assess the
safety and efficiency of the layout, the system employs Agent-Based
Crowd Simulation (ABM) to model pedestrian flow, which is then rendered
via spatio-temporal data visualization to produce predictive heatmaps of
crowd density.

The output of this study is VenFlo, an AI-powered spatial optimization
and regulatory compliance engine for event floor planning and logistics
analytics. The resulting platform provides event organizers with an
intelligent workspace that automates layout generation, ensures strict
adherence to safety protocols, and offers predictive insights into crowd
safety and movement.

**Definition of Terms**

This section contains the specific meaning of the following terms
concerning the context used to clarify the study.

**Agent-Based Modeling (ABM)**. It refers to the simulation paradigm
used in the system to model individual attendee movements and predict
evacuation flows and congestion points within a virtual venue layout.

**Aisle Width Standards**. It refers to the minimum spacing criteria
that the system\'s logic layer programmatically enforces to comply with
national fire safety codes and ensure unobstructed pedestrian movement.

**Artificial Intelligence (AI)**. It refers to the machine learning
algorithms built into the system\'s backend that automatically generate
first drafts of floor plans and analyze attendee volume using past data.

**Asset Coordinates.** It refers to the exact two-dimensional
coordinates calculated by the system\'s optimization engine to
automatically position furniture, booths, and stages within a venue\'s
geometric bounds.

**Available Safe Egress Time (ASET)**. It refers to the time from fire
detection to the calculated point at which the environment becomes
untenable and is a safety threshold used in the platform\'s simulation
validation.

**Density Heatmaps**. It refers to the 2D visual overlays generated by
the system to project localized crowd concentrations and high-risk
congestion zones directly onto the digital floor plan.

**Emergency Exit Clearance**. It refers to the spatial clearance around
egress doors that the system\'s regulatory logic layer programmatically
maintains to ensure unobstructed pathways for emergency evacuations.

**Generative Design (GD)**. It refers to the algorithmic approach
implemented in the system for rapidly prototyping and evaluating
multiple spatial configurations based on user-defined constraints and
safety parameters.

**Heuristic Constraint Engine**. It refers to the backend computational
solver that evaluates spatial rules and constraints to automate asset
placement while maximizing space utilization.

**Logistical Hotspots**. It refers to the areas within the event floor
plan that the system identifies as highly prone to congestion,
bottlenecking, or pedestrian friction during peak hours.

**Occupant Load Factor**. It refers to the regulatory ratio used by the
system to compute the maximum allowable capacity of a venue based on its
net floor area and classification under Republic Act No. 9514.

**Regulatory Logic Layer**. It refers to the rule-checking module in the
application that programmatically checks floor plans against local fire
safety regulations (RA 9514) to identify spatial violations.

**Required Safe Egress Time (RSET)**. It refers to the total time
required for all occupants to safely evacuate a venue, calculated during
simulation trials to assess the safety rating of a given floor layout.

**Space Syntax**. It refers to the topological network analysis method
used by the system to calculate the degree of integration of spatial
nodes and predict natural pedestrian flows.

**Spatial Optimization**. It refers to the programmatic process of
arranging assets to maximize usable space while strictly adhering to
safety, structural, and regulatory constraints.

**Structured-Density Requirements**. It refers to the layout rules the
system applies to formal events with static seating configurations (such
as banquets or gala balls) to maintain safety clearances.

**Unlimited-Flow Dynamics**. It refers to the layout patterns generated
by the system for high-movement events (such as exhibitions or trade
shows) to minimize pedestrian friction and prevent bottlenecks.

**VenFlo**. It refers to the web-based, AI-powered spatial optimization
and regulatory compliance platform designed in this study for automated
floor planning and egress analytics.

### 

### 

### 

### **CHAPTER II**![](media/image133.png){width="0.21875in" height="0.24375in"}

**REVIEW OF RELATED LITERATURE AND STUDIES**

This chapter delves into the related literature and studies, drawing on
the researchers\' careful, in-depth research. The study\'s framework
comprises the main focus of the research described in the thesis. This
review establishes a foundation for our research on how our approach
contributes to the existing methodologies of previous studies.

**Theoretical Background**

This study is anchored in Rule-Based System Theory, formulated by Allen
Newell and Herbert Simon in 1972 to explain how complex problem-solving
and automated decision-making can be structured through logical
\"if-then\" constraints. The theory posits that two primary
mechanisms---explicit logical rule evaluation and constraint
satisfaction---directly influence how domain knowledge is
programmatically audited. Explicit logical rule evaluation refers to the
degree to which a system can evaluate data against structured parameters
to ensure deterministic, explainable outcomes. At the same time,
constraint satisfaction pertains to the degree to which a system can
resolve variables within predefined spatial or mathematical boundaries.
In the context of \"VenFlo\", this model provides insight into how the
platform evaluates digital venue layouts by assessing their ability to
support crucial safety tasks such as aisle-clearance width auditing,
occupant load calculation, and travel-distance validation. Newell and
Simon (1972) assert that technologies designed around structured,
deterministic rules are more likely to deliver repeatable, legally
defensible solutions than those based on unstructured models. For
\"VenFlo\", these programmatic regulations shape how event planners
integrate safety parameters into their early-stage layout workflows,
particularly those operating under tight setup deadlines and rapid event
turnovers.

Supporting Rule-Based System Theory, Space Syntax Theory, developed by
Bill Hillier and Julienne Hanson in 1984, explains how the structural
configuration of built environments naturally shapes human navigation
and spatial integration. Space Syntax posits that an individual\'s
movement pattern through a built environment is influenced by three
primary topological attributes: integration, choice, and connectivity.
In relation to \"VenFlo\", the system\'s ability to predict passive
crowd distribution is positively influenced by a space\'s ease of
architectural access (integration), the likelihood that a specific
walkway will be selected (choice), and the immediate visibility of
safety features such as emergency exits (connectivity). Space Syntax
adds an architectural and structural layer to Rule-Based System Theory
by considering how the collective arrangement of walls and partitions,
rather than just isolated safety clearances, influences crowd movement.
Particularly in complex indoor layouts where partition walls can create
spatial blind spots, Space Syntax helps explain how \"VenFlo\" can
identify bottleneck vulnerabilities when key furniture and booth
configurations are modeled and analyzed programmatically.

Another theory that supports Rule-Based System Theory and Space Syntax
Theory is the Social Force Model (SFM) of pedestrian dynamics,
formulated by Dirk Helbing and Péter Molnár in 1995, which explains how
individual pedestrian trajectories are guided and resolved across a
physical space. SFM identifies five key driving forces that influence
the velocity and rate of pedestrian movement: motive force, obstacle
repulsion, pedestrian repulsion, boundary friction, and target
direction. For \"VenFlo\", motive force is demonstrated through
simulated attendees navigating towards target egress points during
evacuations. Obstacle repulsion is achieved by maintaining clear-width
margins around static physical boundaries such as tables, stages, and
booths. Pedestrian repulsion allows agent-based models to simulate
realistic social distances between individuals, and boundary friction
reduces walking speeds when traversing narrow, crowded corridors. As
planners observe simulated attendees gaining smooth transit or
encountering high-friction structural bottlenecks, their ability to
proactively redesign safer pathways increases. Thus, the Social Force
Model complements Rule-Based System Theory and Space Syntax Theory by
explaining how crowd flow behaves dynamically through physical
simulation and behavioral modeling.

These theories underpin the foundational principles of \"VenFlo\",
shaping the development of its features and its intended impact.
Rule-Based System Theory (Newell & Simon, 1972) ensures that the
platform prioritizes deterministic code auditing and clear parameter
validation, maximizing safety, reliability, and user trust in legal
compliance. Space Syntax Theory (Hillier & Hanson, 1984) strengthens
this foundation by addressing spatial networks and topological
properties that influence passive crowd routing. Finally, the Social
Force Model (Helbing & Molnár, 1995) provides guidance for how
\"VenFlo\" can successfully simulate, analyze, and optimize dynamic
pedestrian evacuations within a high-density venue. By integrating these
theories into its framework, \"VenFlo\" aims to become a
planner-centered digital solution that is not only computationally
optimized and accessible but also highly safety-compliant within
high-density, high-turnover event management contexts.

**Review of Related Literature**

The management of large-scale mass gatherings presents complex
logistical and safety challenges that conventional manual planning
methods cannot address effectively. Sum (2025) observes that as music
festivals and sporting events increase in both frequency and scale,
enhanced emergency preparedness is essential to prevent incidents such
as crowd crushes. Li et al. (2019) argue that traditional architectural
approaches, which emphasize aesthetics and prescriptive compliance,
often lead to inefficient traffic flow and conflicting movement paths in
complex building environments. Reliance on static blueprints perpetuates
a gap between idealized safety designs and the dynamic, unpredictable
realities of human movement during crises. Consequently, recent research
advocates a shift toward spatial intelligence systems that proactively
mitigate risks through data-driven optimization.

Given these challenges, the industry requires dynamic building models
that can adapt to evolving environmental hazards. Al-Sadoon et al.
(2025) highlight that most current Building Information Modeling (BIM)
tools are static, representing facilities in an idealized, unchanging
state. This absence of temporal awareness prevents simulations from
accounting for real-time status transitions, such as fire door
activation or the collapse of temporary structures. As a result,
stakeholders are often unable to assess the immediate impact of
structural changes on the efficiency of crowd evacuation. Ontological
multi-model frameworks, which enable real-time interoperability between
building data and simulation modules, offer a promising solution.

Addressing these structural requirements, architectural design is
increasingly altered by the uptake of generative artificial intelligence
(GenAI). Jain et al. (2025) report that traditional manual floor
planning is labor-intensive and error-prone, with issues such as
incorrect utility pathway placement or improper door swing angles. Such
inefficiencies impede architects\' ability to deliver real-time
customization that meets both user-specific needs and safety
requirements. The utilization of Generative Adversarial Networks (GANs)
and Vision Transformers facilitates automated layout generation while
preserving structural integrity. Nevertheless, Li et al. (2023) identify
a persistent challenge in multi-objective optimization, as current
models often struggle to balance functional efficiency with compliance
with legal safety standards.

Furthermore, the complexity of modern architectural projects requires AI
tools that move beyond rigid, multi-step design pipelines. As
demonstrated by Wang and Pajarola (2026), existing methods often limit
model flexibility by imposing predefined solution paths that lead to
unreasonable design outputs. This lack of versatility makes it difficult
for AI to match the adaptive workflows of human designers who must
consider diverse topological and geometric constraints. The introduction
of controllable end-to-end diffusion models allows for layouts to be
learned directly from data, capturing a wider range of solution paths.
By removing restrictions on the generative process, designers can
produce high-quality floor plans that are both diverse and topologically
consistent.

Ensuring attendee safety within generated layouts relies on the precise
calculation of crowd movement using advanced simulation techniques. Sum
(2025) emphasizes that determining the Required Safe Egress Time (RSET)
is crucial for evaluating whether an environment permits safe evacuation
before conditions deteriorate. Traditional flow-based fire engineering
methodologies often neglect individual behaviors and interactions,
leading to an underestimation of evacuation times in high-density
contexts. Agent-based modeling tools, such as Pathfinder, offer a more
accurate representation by enabling each agent to make decisions based
on its immediate environment. This detailed approach reveals potential
bottlenecks and congestion zones that simpler models may overlook.

Complementing these findings, the physical configuration of exits has
been identified as a critical determinant of evacuation performance. Sum
(2025) established that while widening exits generally improves flow,
the relationship between exit width and egress time is non-linear and
subject to diminishing returns. The consequence of improper exit
placement is the formation of dangerous bottlenecks that can escalate
into mass casualty events during a panic. Research indicates that an
optimal gap length of approximately 1.4 meters for clustered exits
allows them to function collectively like a single large opening. This
specific configuration maximizes flow efficiency without creating the
singular points of failure common in standard 2-meter to 10-meter
clustering ranges.

In addition to physical design, integrating quantitative analysis of
pedestrian flow during the layout phase is essential for enhancing
operational efficiency. Li et al. (2019) show that combining space
syntax theory with pathfinding algorithms can reduce total weighted path
lengths by approximately 22% compared to traditional schemes. Poor
circulation in buildings such as courtrooms or transport hubs results in
spatial inefficiency and reduced transportation capacity. By maximizing
total spatial integration and minimizing total entropy, designers can
arrange functional groups to optimize common reachability. This
data-driven optimization approach supersedes reliance on human
intuition, thereby improving building management.

Beyond this, real-time situational awareness is bolstered by advanced
computer vision and monitoring techniques. Madhumitha et al. (2026)
point out that existing safety systems often rely on 2D dashboards that
suffer from poor scalability and slow congestion detection. This
dependency limits event managers\' ability to intervene proactively
before a crowd buildup becomes hazardous. The proposed framework, Divya
Drishti, utilizes agentic AI and 3D spatial interfaces to enable
immersive visualization and proactive forecasting. By bridging
predictive behavior analytics with location-specific interventions,
organizers can manage logistical hotspots seconds before they escalate
into emergencies.

Similarly, deep learning models have achieved high accuracy in
interpreting complex feature patterns for density monitoring. According
to Mansouri et al. (2025), integrating Deep Convolutional Neural
Networks (DCNN) with Convolutional Long Short-Term Memory (ConvLSTM)
enables precise recognition of varying crowd densities in smart cities.
Many existing monitoring approaches struggle with occlusions and varying
environmental conditions, resulting in inaccurate real-time predictions.
The DCNNCDM-IUP technique addresses these challenges by achieving a
superior classification accuracy of 98.40% through enhanced feature
extraction. Such precision is vital for resource allocation and ensuring
that emergency response teams have accurate data during mass gatherings.

In contrast to these sophisticated monitoring and design tools, the
industry still lacks a unified platform that integrates these fragmented
components. While Paudel et al. (2024) show that graph neural networks
can accurately classify room categories by capturing relational spatial
biases, these semantic insights are rarely linked to real-time safety
validation engines. The absence of a consolidated system means that
event planners must rely on separate tools for layout creation, flow
simulation, and regulatory check-ins. VenFlo addresses this significant
gap by integrating heuristic-driven optimization with a regulatory logic
layer grounded in international fire safety standards. This integration
ensures that every floor plan is pre-validated for safety and logistical
compliance before the first attendee enters the venue.

Building on this, the collective literature underscores that operational
efficiency and attendee well-being can only be prioritized
simultaneously through an integrated design approach. Jain et al. (2025)
and Wang and Pajarola (2026) both acknowledge that automated asset
placement alone does not ensure safety without a single, unified design
process. By consolidating heuristic engines, real-time 3D density
mapping, and dynamic building data, the VenFlo system provides the
necessary infrastructure for proactive event management. This synthesis
of generative AI and quantitative crowd simulation allows event planners
to transition from reactive hazard detection to inherently secure
planning. Ultimately, the existing body of research provides a robust
theoretical foundation for developing VenFlo as a transformative tool
for the event management industry.

**Review of Related Studies**

Recent research in spatial computing and safety engineering has examined
the application of advanced technologies to enhance public assembly
design, crowd management, and regulatory compliance. Digital systems
have emerged as practical tools for automated venue layout generation,
real-time fire safety checks, and agent-based crowd evacuation
simulations. These platforms often combine mathematical heuristic
solvers, rule-based reasoning engines, and interactive visual analytics
to assist designers in making safe and efficient spatial decisions.
Studies on and applications of systems such as Cvent Event Diagramming
(Cvent, 2025), SIMULEX (Thompson & Marchant, 1995a), Pathfinder
(Thunderhead Engineering, 2022), Planner 5D (Planner 5D, 2026), and
OrthoGraph (OrthoGraph, 2024) demonstrate how digital tools can
streamline spatial coordination and enhance safety verification.

Cvent (2025, 2026) created Cvent Event Diagramming, a commercial,
cloud-based platform that supports visual collaboration and layout
planning between event organizers and venue managers. The software lets
people create 2D floor plans, customize seating charts, and create
interactive 3D virtual walkthroughs of event halls. One key feature is
bidirectional integration with event registration databases, so
organizers can import attendee lists and drag-and-drop guests directly
onto specific table configurations, automatically syncing meal
preferences and seating assignments. This automated synchronization is
important because it reduces administrative errors, optimizes
table-capacity allocations, and reduces the operational and mental
overhead associated with manual design changes in the latter stages of
event planning.

Thompson and Marchant (1995a, 1995b) developed and tested the SIMULEX
evacuation model, which has since been used by researchers, including
Bae (2025), to simulate individual egress paths in complex building
geometries. This computer-based dynamic evacuation simulation program
supports performance-based fire safety analysis in complex multi-story
facilities. The software customizes the motion of large crowds by giving
each pedestrian agent different physical and socio-psychological
attributes. Simulex employs continuous-space algorithms to determine
individual walking speeds and ratios of distance-to-exit and bottleneck
flows through corridors, stairs, and doors. This computer-based dynamic
evacuation simulation program compares spectator egress patterns with
international performance standards, such as the NFPA 101 Life Safety
Code and SFPE guidelines. This simulation capability is very important
for the quantitative determination of the Required Safe Egress Time
(RSET) and structural choke points.

The Pathfinder agent-based simulator was developed by Thunderhead
Engineering (2022) and later evaluated by Snohová and Kučera (2024). It
is an advanced pedestrian movement and evacuation simulator for
evaluating egress safety and route optimization in complex built
environments. The software provides a steering mode that includes
inverse steering behaviors, collision handling, and velocity-dependent
path planning to simulate realistic human movement, as well as an SFPE
mode for hydraulic flow calculations consistent with fire protection
engineering standards. Pathfinder integrates directly with 3D CAD and
Building Information Modeling (BIM) files to construct triangulated
navigation meshes, allowing planners to track localized crowd densities,
visualize bottlenecks, and calculate RSET for various exit
configurations. This provides safety engineers with a highly realistic
visual and mathematical tool to verify the efficiency of escape routes
across different crowd profiles.

Consumer-oriented cloud-based space planning is presented by Planner 5D
(2025, 2026), and more advanced generative models, such as the
DiffPlanner framework, are introduced by Wang and Pajarola (2025) to
automate architectural volumetric design and interior furniture
placement using artificial intelligence. Planner 5D includes an
AI-powered plan converter that instantly converts your 2D blueprints
into editable 3D projects. It also includes an automated "AI Designer"
that will fill your rooms with furniture selections tailored to your
preferences. In a similar vein, the DiffPlanner framework by Wang and
Pajarola (2025) employs Transformer-based conditional diffusion models
to generate controllable vector floor plans directly from raw data,
without rasterization. This approach shows how generative models can
bypass manual grid-based placement to generate spatial layouts that are
both structurally consistent and visually pleasing in the early stage of
design ideation.

OrthoGraph (2024) built its mobile and web-based facility management
system to allow on-site professional spatial surveys and as-built
documentation. Freehand sketching of floor plans on mobile touch screens
is now possible for surveyors, with measurements then entered directly
via Bluetooth-connected laser distance meters. This real-time
synchronization constructs digital twins in 2D and 3D with high
accuracy, allowing facility managers to calculate leasable areas and
surfaces to paint and clean, and to maintain real-time inventories of
on-site assets, with exports in industry-standard formats such as IFC,
DXF, and PDF. This workflow is very useful for the digitalization of
building surveys, the establishment of a reliable geometric baseline,
and the maintenance of up-to-date physical asset inventories.

This integration aims to facilitate spatial planning and safety checks
by combining automated layout design, dynamic evacuation simulation, BIM
modeling, and automated rule validation. Studies on systems such as
Cvent Event Diagramming, SIMULEX, Pathfinder, Planner 5D, and OrthoGraph
show that digital tools can provide timely and practical support in
managing occupant safety and spatial efficiency. These tools show how
computational systems can be used to perform complex tasks more
efficiently --- such as planning egress routes, identifying bottlenecks,
placing furniture, and accurately measuring venues. Further work could
enhance these platforms to improve their accessibility, legal
compliance, and ease of use across a wide range of rapid event-planning
scenarios.

Altogether, the studies show advances and voids in spatial optimization
and safety technology. Existing systems are primarily oriented toward
different functions, such as manual layout design, retrospective
evacuation simulation, detailed BIM documentation, and automatic
interior styling. However, most platforms work in silos, one task at a
time, with no real-time cross-functional feedback. We have advanced
simulation tools to model crowd behaviors and generative design tools to
automate layouts. However, the critical gap is in integrating generative
asset coordinates with real-time safety validation. In particular, none
of the surveyed systems has the heuristic-based spatial optimization
with real-time compliance verification against local statutory standards
such as the Philippine Fire Code (RA 9514). Future research should
examine how to combine these separate features into unified, lightweight
web systems that comply with local fire safety laws and are appropriate
for high-turnover event industries.

Overall, VenFlo is unique among spatial planning and simulation
applications for combining heuristic spatial optimization, automated
event asset placement, real-time RA 9514 compliance validation, and
crowd density heatmap visualization. It supports the daily operations of
event organizers and safety inspectors with a lightweight, web-based
workflow that runs directly on 2D coordinates, without requiring
high-performance hardware or specialized engineering expertise. This
integration ensures that layouts are not only mathematically optimized
for space usage but also programmatically checked against local exit
clear-widths, travel distances, and dead-end limits before physical
installation begins. It shows the value of integrated spatial
intelligence in tackling common, high-stakes safety and logistical
challenges within the events industry by emphasizing accessible tools
and localized, regulatory-specific guidance.

**Comparative Matrix**

This section presents a comparative matrix for the arrangement and
evaluation of relevant studies and applications related to the "VenFlo"
platform. It covers both generic and system-specific aspects like
automated layout generation, safety compliance validation, crowd density
mapping, and regulatory rule-checking. The matrix supports an evaluation
of strengths and limitations, types of platforms, support mechanisms,
and monetization models. This comparison places \"VenFlo\" as an
all-in-one spatial intelligence solution to the urgent need for
safety-compliant event planning.

Table 1.1

COMPARATIVE MATRIX

+:------------------------------------------------------------------------------:+:-------------:+:----------------:+:-----------:+:-----------:+:------------------:+
| **Related Studies/Systems**                                                    | **Features**  | **Limitations**  | **Platform  | **Support** | **Monetization     |
|                                                                                |               |                  | Detail**    |             | Scheme**           |
+--------------------------------------------------------------------------------+---------------+------------------+-------------+-------------+--------------------+
| Name: "Cvent Event Diagramming"                                                | 1\.           | 1\. Lacks        | Cloud-based | 24/7 Phone  | Subscription-based |
|                                                                                | Collaborative | automated fire   | Web         | & Email     | (SaaS)             |
| URL: [[https://www.cvent.com]{.underline}](https://www.cvent.com)              | 2D/3D floor   | code (RA 9514)   | Application | support,    |                    |
|                                                                                | planning.     | validation.      |             | knowledge   |                    |
| Year: 2025                                                                     |               |                  |             | base        |                    |
|                                                                                | 2\. Automated | 2\. Does not     |             |             |                    |
| Proponents:                                                                    | seating and   | simulate dynamic |             |             |                    |
|                                                                                | table         | crowd density.   |             |             |                    |
| 1\. Cvent Inc.                                                                 | numbering.    |                  |             |             |                    |
|                                                                                |               |                  |             |             |                    |
|                                                                                | 3\.           |                  |             |             |                    |
|                                                                                | Integrated    |                  |             |             |                    |
|                                                                                | guest list    |                  |             |             |                    |
|                                                                                | registration. |                  |             |             |                    |
+--------------------------------------------------------------------------------+---------------+------------------+-------------+-------------+--------------------+
| Name: "Pathfinder"                                                             | 1\.           | 1\. Steep        | Desktop     | Technical   | Per-license fee    |
|                                                                                | Agent-based   | learning curve;  | Software    | support,    |                    |
| URL:                                                                           | evacuation    | requires         | (Windows)   | User        |                    |
| [[https://www.thunderheadeng.com]{.underline}](https://www.thunderheadeng.com) | simulation.   | engineering      |             | manuals     |                    |
|                                                                                |               | expertise.       |             |             |                    |
| Year: 2022                                                                     | 2\.           |                  |             |             |                    |
|                                                                                | High-fidelity | 2\. Not designed |             |             |                    |
| Proponents:                                                                    | flow          | for initial      |             |             |                    |
|                                                                                | analysis.     | layout           |             |             |                    |
| 1\. Thunderhead Engineering                                                    |               | creation/design. |             |             |                    |
|                                                                                | 3\.           |                  |             |             |                    |
|                                                                                | Calculates    |                  |             |             |                    |
|                                                                                | RSET          |                  |             |             |                    |
|                                                                                | (Required     |                  |             |             |                    |
|                                                                                | Safe Egress   |                  |             |             |                    |
|                                                                                | Time).        |                  |             |             |                    |
+--------------------------------------------------------------------------------+---------------+------------------+-------------+-------------+--------------------+

Table 1.2

COMPARATIVE MATRIX cont'd

+----------------------------------------------------------------+-----------------+-------------------+-----------+--------------+------------+
| Name: "Planner 5D"                                             | 1\. AI-powered  | 1\. Focused on    | Mobile    | Community    | Freemium   |
|                                                                | 2D to 3D plan   | aesthetics rather | App (iOS, | forum, Email | model,     |
| URL:                                                           | conversion.     | than              | Android), | support      | In-app     |
| [[https://planner5d.com]{.underline}](https://planner5d.com)   |                 | safety/logistics. | Web       |              | purchases  |
|                                                                | 2\. Large       |                   |           |              |            |
| Year: 2026                                                     | library of      | 2\. No capability |           |              |            |
|                                                                | furniture and   | for regulatory    |           |              |            |
| Proponents:                                                    | equipment       | compliance        |           |              |            |
|                                                                | assets.         | checking.         |           |              |            |
| 1\. Planner 5D Team                                            |                 |                   |           |              |            |
|                                                                | 3\. Automated   |                   |           |              |            |
|                                                                | \"AI Designer\" |                   |           |              |            |
|                                                                | for aesthetics. |                   |           |              |            |
+----------------------------------------------------------------+-----------------+-------------------+-----------+--------------+------------+
| Name: "OrthoGraph"                                             | 1\. Mobile BIM  | 1\. Lacks         | Mobile &  | Professional | Enterprise |
|                                                                | surveying.      | generative AI for | Web-based | training,    | Licensing  |
| URL:                                                           |                 | asset placement.  |           | Help desk    |            |
| [[https://orthograph.net]{.underline}](https://orthograph.net) | 2\. Real-time   |                   |           |              |            |
|                                                                | synchronization | 2\. Does not      |           |              |            |
| Year: 2024                                                     | of digital      | offer predictive  |           |              |            |
|                                                                | twins.          | crowd flow logic. |           |              |            |
| Proponents:                                                    |                 |                   |           |              |            |
|                                                                | 3\. Accurate    |                   |           |              |            |
| 1\. OrthoGraph Ltd.                                            | measurement of  |                   |           |              |            |
|                                                                | leasable areas. |                   |           |              |            |
+----------------------------------------------------------------+-----------------+-------------------+-----------+--------------+------------+

Tables 1.1 to 1.2 provide a comparative analysis framework to assess and
compare five relevant research studies and systems with the \"VenFlo\"
application. This matrix enables informed decision-making and provides a
comprehensive analysis by giving a structured overview of each
application\'s features, limitations, platform requirements, support
mechanisms, and revenue models.

\"VenFlo\", similar to established platforms such as \"Cvent,\"
\"Pathfinder,\" \"Planner 5D,\" and \"OrthoGraph,\" offers distinct and
practical features for supporting event professionals. For
example, \"VenFlo\" and \"Cvent\" both provide robust 2D floor planning
and asset management capabilities for large-scale venues. Additionally,
both \"VenFlo\" and \"Pathfinder\" deliver safety-critical insights by
enabling the evaluation of evacuation efficiency, identifying structural
bottlenecks, and optimizing exit configurations.

Therefore, there are clear distinctions between existing applications
and "VenFlo". Although Cvent is good for logistical coordination and
guest registration, it is not integrated into one system that offers
automated regulatory compliance (RA 9514) and real-time safety
notifications. \"Pathfinder\" does have high-fidelity simulations, but
it is mainly built for fire safety engineers, which creates a technical
barrier that makes it less accessible for event managers in the early
design stage. VenFlo, on the other hand, is geared towards planners,
with a lightweight and user-friendly web interface. Planner 5D also
concentrates on interior design and 3D rendering, but it is not built
for the strict safety and compliance needs of crowded public events.
Finally, although OrthoGraph provides professional digital surveying, it
does not have the generative AI-powered layout suggestions and spatial
optimization that VenFlo offers.

Ultimately, \"VenFlo\" distinguishes itself from these related
applications by offering an all-in-one platform that integrates
heuristic-driven asset placement, real-time RA 9514 compliance
validation, 2D density heatmap visualizations, and proactive logistical
analytics. Unlike the specialized tools discussed, \"VenFlo\" takes a
unified and accessible approach by providing a web-based solution
tailored specifically for the high-turnover event industry in the
Philippines. It provides essential user assistance features such as
automated spatial violation alerts and localized regulatory guidance. It
offers a flexible monetization model with tiered subscriptions and fees
for professional certification. VenFlo incorporates critical safety
elements and layout optimization into one system, making decision-making
and day-to-day operations easier. It is a real-world tool for venue
managers worldwide and across event types.

Table 2

COMPARATIVE MATRIX SUMMARY

  ----------------- ------------ ----------- ---------------- ----------- ----------------
    **Features**     **VenFlo**   **Cvent**   **Pathfinder**   **Planner   **OrthoGraph**
                                                                 5D**     

    Venue Capture        ✓            ✗             ✗              ✗             ✓

  AI-Powered Asset       ✓            ✓             ✗              ✓             ✗
      Placement                                                           

    RA 9514 (Fire        ✓            ✗             ✗              ✗             ✗
  Code) Compliance                                                        

    Crowd Density        ✓            ✗             ✓              ✗             ✗
      Heatmaps                                                            

  Automated Safety       ✓            ✗             ✗              ✗             ✗
  Violation Alerts                                                        

   AI \"Auto-Fix\"       ✓            ✗             ✗              ✗             ✗
    Layout Solver                                                         

  Predictive Egress      ✓            ✗             ✓              ✗             ✗

    Offline Field        ✓            ✗             ✗              ✗             ✓
   Synchronization                                                        

   Web Application       ✓            ✓             ✗              ✓             ✓

       Mobile            ✓            ✓             ✗              ✓             ✓
     Application                                                          
  ----------------- ------------ ----------- ---------------- ----------- ----------------

Table 2 provides a comparative review of VenFlo against the existing
spatial planning and simulation tools Cvent, Pathfinder, Planner 5D, and
OrthoGraph. While each tool maintains a specific focus---such as
aesthetic design, evacuation simulation, or digital surveying---VenFlo
distinguishes itself by offering a comprehensive suite of all ten
identified functionalities on a single platform. Specifically, VenFlo is
the only solution that integrates localized RA 9514 (Fire Code)
compliance, automated safety violation alerts, and a generative AI
\"Auto-Fix\" layout solver, which proactively corrects design hazards.

In comparison, tools like Cvent and Planner 5D excel at AI-powered asset
placement and offer web and mobile accessibility, yet they lack the
regulatory logic and real-time crowd density visualizations necessary
for high-stakes safety planning. Pathfinder provides sophisticated crowd
density heatmaps and predictive egress analytics, but it lacks a venue
capture interface and requires high-performance hardware rather than a
lightweight, web-based environment. Similarly, while OrthoGraph supports
venue capture and offline field synchronization, it is not integrated
with generative design features or predictive safety analytics.
Ultimately, VenFlo uniquely merges field-ready tools like venue capture
and offline synchronization with a heuristic-driven optimization engine,
making it a robust, planner-centered platform that streamlines the
complex process of safety-compliant floor planning into one cohesive,
web-accessible solution.

**CHAPTER III**![](media/image133.png){width="0.24375in"
height="0.26875in"}

**RESEARCH METHODOLOGY**

This chapter outlines the software engineering methodology used in the
development of VenFlo: An AI-Powered Spatial Optimization System,
following a descriptive-developmental research design. It begins with
the Planning and Initiation Phase, which includes the Business Model
Canvas, program workflow, and the Validation Board (documenting user
feedback from event planners and safety officials). The Analysis and
Design Phase details the system's architecture through use case
diagrams, user interface design (utilizing the professional Blueprint
Navy palette), storyboarding of the automated layout process, database
design for spatial assets, and network deployment topology. Finally, the
Development and Construction Phase highlight the technology
stack---integrating heuristic optimization engines and 2D visualization
libraries---alongside software and hardware specifications, program
specifications, and a comprehensive list of system modules such as the
Regulatory Logic Layer and Density Heatmapping Engine.

**Software Engineering Methodology**

The development process for the \"VenFlo\" application will be based on
the Agile methodology due to its iterative and flexible approach, which
ensures continuous improvement and frequent delivery of valuable
features. In the case of \"VenFlo,\" where event organizers, venue
managers, and fire safety inspectors are expected to provide ongoing
input, Agile supports a development cycle that adapts quickly to user
needs. Agile\'s emphasis on collaboration, stakeholder feedback, and
incremental progress provides a dynamic roadmap for the development
process, minimizing the risk of scope creep and ensuring that all
stakeholder requirements are addressed systematically.

![](media/image1.png){width="4.885416666666667in" height="2.28125in"}

Figure 2: **[Agile Methodology]{.underline}**

The team will utilize the iterative nature of Agile, which will allow
for easy tracking of progress and adherence to the project timeline.
This method is appropriate for \"VenFlo\" because the application
integrates multiple components, including the heuristic-based spatial
optimization engine, the regulatory (RA 9514) compliance logic layer,
and the 2D crowd-density heatmap and analytics dashboard. The
flexibility of the Agile methodology ensures that each sprint delivers a
potentially shippable product increment that can be tested and improved
based on feedback from users such as event organizers, venue managers,
and fire safety inspectors. This reduces the risk of major revisions at
later stages of development and ensures alignment with real-world venue
safety and logistics needs.

**Planning Phase.** The team will gather and document stakeholder input
for the \"VenFlo\" application through surveys, interviews, and
consultations with event planners and fire safety inspectors. This
process involves identifying the needs and challenges faced in manual
event floor planning and fire-code compliance checking to ensure the
application is aligned with real-world MICE industry conditions. The
team will develop detailed requirement specifications and user stories,
which will serve as the foundation for the design and development
process.

**Design Phase.** The team will focus on architecting the overall
structure of the \"VenFlo\" system based on the gathered requirements.
This phase includes designing the heuristic constraint engine for
automated asset placement, the regulatory logic layer for RA 9514
compliance validation, the 2D density heatmap visualization, and the
analytics dashboard. Special attention will be given to designing a user
interface that is intuitive and accessible for event planners without
requiring specialized fire-safety engineering expertise. The team will
produce thorough design documentation to guide implementation.

**Development Phase.** The team will translate the detailed design
documents into actual code, bringing the \"VenFlo\" application into a
working system. This phase involves coding the heuristic-based spatial
optimization algorithm, integrating the regulatory compliance logic,
implementing the density heatmap and analytics engine, and developing
the venue/asset input modules. Rigorous unit testing will ensure that
each component functions seamlessly and meets the specified
requirements.

**Testing Phase.** During this phase, all developed components will be
integrated, and comprehensive testing procedures will be conducted to
verify that the \"VenFlo\" system operates as intended. This phase
encompasses functional testing, performance testing, and usability
testing, aimed at identifying and addressing any defects or
inconsistencies, including the accuracy of compliance validation and
layout optimization. Feedback from initial users, such as event planners
and fire safety inspectors, will be collected to identify and address
any issues before deployment.

**Deployment Phase.** The team will proceed to the Deployment Phase,
where the completed \"VenFlo\" application will be deployed to the
production environment. This includes configuring server infrastructure,
publishing the web-based platform, and conducting initial validation of
its core features. Training guides or user instructions may be provided
to help event organizers and venue managers understand how to use the
application effectively.

**Review Phase.** The team will enter the review phase to evaluate the
performance and gather user feedback regarding the \"VenFlo\"
application. This phase includes actively soliciting user feedback,
analyzing usage metrics, and identifying areas for potential enhancement
or refinement. Based on this feedback, the team will plan improvements
for future versions. All updates and modifications will be recorded as
part of the project\'s documentation and ongoing iteration cycle.

Table 3.1

AGILE SPRINT PLAN

+:--------:+:------------:+:-----------:+:------------------------:+:------------:+:------------:+
| **SDLC   | **1st        | **2nd       | **3rd Sprint**           | **4th        | **5th        |
| Phases** | Sprint**     | Sprint**    |                          | Sprint**     | Sprint**     |
|          |              |             | Project Framing:         |              |              |
|          | Project      | Project     |                          | Account and  | Project and  |
|          | Framing:     | Framing:    | Chapter III:             | System       | Layout       |
|          |              |             | Analysis-Design Phase +  | Settings     | Lifecycle    |
|          | Chapter I:   | Chapter     | Development/Construction | Management + | Management + |
|          |              | II +        | Phase                    | Admin        | Admin        |
|          | Introduction | Software    |                          | Foundations  | Account      |
|          |              | Engineering | Time Frame:              |              | Management   |
|          | Time Frame:  | Methodology |                          | Time Frame:  |              |
|          |              | through FDD | 2 week                   |              | Time Frame:  |
|          | 2 week       |             |                          | 2 week       |              |
|          |              | Time Frame: |                          |              | 2 weeks      |
|          |              |             |                          |              |              |
|          |              | 2 week      |                          |              |              |
+----------+--------------+-------------+--------------------------+--------------+--------------+

Table 3.2

AGILE SPRINT PLAN cont'd

  ------------ -------------------- --------------- ------------------- ----------------------------- ------------------------
    **Plan**   Define project idea, Identify        Define system       Define authentication flow,   Define Dashboard,
               rationale,           theoretical     architecture        account/profile settings,     Notification Center, and
               objectives,          frameworks,     requirements: use   preferences, AI solver        Project Operations;
               scope/limitations,   related         case diagram/DFD,   configuration, and the Admin  define Admin's View
               flow of the study,   literature, and UI design,          login/role-check/panel-load   System Logs and Manage
               and terminology.     related studies storyboard, ERD,    flow.                         Accounts flow.
                                    to support the  data dictionary,                                  
                                    study; define   network                                           
                                    the Software    model/topology.                                   
                                    Engineering                                                       
                                    Methodology                                                       
                                    (Agile) and its                                                   
                                    phase                                                             
                                    breakdown.                                                        

   **Design**  Draft the initial    Structure the   Finalize the        Design Register/Sign In       Design Dashboard
               system overview and  comparative     Technology Stack    screens, role-routing logic,  overview/statistics,
               platform direction.  matrix against  Diagram,            Planner account settings, AI  notification center,
                                    existing tools; Software/Hardware   Configuration panel, and the  project
                                    draft the       Specifications,     Admin side.                   creation/list/filter
                                    Business Model  Program                                           screens; design Admin's
                                    Canvas, Program Specification, and                                log-fetching/filtering
                                    Workflow,       List of Modules.                                  screen and user account
                                    Validation                                                        list with Block/Unblock
                                    Board, Gantt                                                      actions.
                                    Chart, and                                                        
                                    Functional                                                        
                                    Decomposition                                                     
                                    Diagram.                                                          
  ------------ -------------------- --------------- ------------------- ----------------------------- ------------------------

Table 3.3

AGILE SPRINT PLAN cont'd

  ------------- -------------- -------------- -------------- ----------------- ---------------
   **Develop**  No             No             No             Build responsive  Build Dashboard
                development.   development.   development.   templates for the Overview and
                                                             Landing, Login,   Reporting,
                                                             and Registration  Notification
                                                             pages, as well as Center, and
                                                             the UI components Project
                                                             for the AI Engine Operation for
                                                             & Solver          Planner; build
                                                             configuration     Admin's System
                                                             panel.\           Activity &
                                                             Implement shared  Transaction Log
                                                             Firebase          fetch/filter,
                                                             Authentication,   and Manage
                                                             secure role-based Accounts. Build
                                                             access control    shared mobile
                                                             for Planners and  dashboard/
                                                             Admins            project list
                                                                               views.

  ------------- -------------- -------------- -------------- ----------------- ---------------

Table 3.4

AGILE SPRINT PLAN cont'd

  ------------ ------------- ------------- ------------- -------------------- ----------------
    **Test**   No testing.   No testing.   No testing.   Test                 Test dashboard
                                                         registration/login   data accuracy,
                                                         for both roles,      project
                                                         role-routing         filter/search,
                                                         accuracy, and        log filtering
                                                         session handling on  accuracy, and
                                                         web and mobile.      block/unblock
                                                                              status updates
                                                                              persisting
                                                                              correctly.

   **Deploy**  No            No            No            Deploy               Deploy dashboard
               deployment.   deployment.   deployment.   authentication,      data accuracy,
                                                         account settings, AI project
                                                         config, and Admin    management, and
                                                         Panel shell to       Admin log/
                                                         staging.             account modules
                                                                              to staging
  ------------ ------------- ------------- ------------- -------------------- ----------------

Table 3.5

AGILE SPRINT PLAN cont'd

  ------------ ------------- ------------------ -------------- -------------- --------------
   **Review**  Assess        Evaluate           Confirm        Review login   Review
               objective     literature support technical      reliability,   dashboard
               clarity,      and competitive    design is      role-routing   usability,
               scope         differentiation;   complete and   correctness,   project list
               boundaries,   review             ready to move  and Admin      accuracy, and
               and alignment completeness of    into actual    Panel access   Admin account
               with the.     the BMC,           development. . control.       management
                             validation board                                 reliability.
                             findings, Gantt                                  
                             Chart structure,                                 
                             and FDD module                                   
                             breakdown.                                       

  ------------ ------------- ------------------ -------------- -------------- --------------

Table 3.6

AGILE SPRINT PLAN cont'd

+:--------:+:-------------:+:--------------:+:-------------:+:-----------:+:------------:+
| **SDLC   | **6th         | **7th Sprint** | **8th         | **9th       | **10th       |
| Phases** | Sprint**      |                | Sprint**      | Spring**    | Sprint**     |
|          |               | Constraint     |               |             |              |
|          | Generative    | Analysis and   | Flow          | Regulatory  | Final System |
|          | Layout Design | Safety         | Analytics and | Knowledge   | Integration, |
|          | Canvas +      | Verification + | Evacuation    | Base, Final | UAT &        |
|          | Admin Asset   | Admin Fire     | Simulation    | Integration | Deployment   |
|          | and Event     | Code Rule      |               | and         |              |
|          | Type          | Management     | Time Frame:   | Deployment  | Time Frame:  |
|          | Management    |                |               |             |              |
|          |               | Time Frame:    | 2 week        | Time Frame: | 2 weeks      |
|          | Time Frame:   |                |               |             |              |
|          |               | 2 week         |               | 2 week      |              |
|          | 2 week        |                |               |             |              |
+----------+---------------+----------------+---------------+-------------+--------------+
| **Plan** | Define asset  | Define         | Define crowd  | Define Fire | Plan final   |
|          | library,      | real-time code | density       | Code        | deployment,  |
|          | asset         | auditing, RA   | mapping and   | Library     | defense      |
|          | parameter     | 9514           | evacuation    | Database    | preparation, |
|          | structure,    | validation     | modeling      | and         | and          |
|          | and canvas    | ruleset, and   | requirements. | Interactive | post-release |
|          | interactions; | reporting;     |               | Compliance  | monitoring,  |
|          | define        | define Admin's |               | Guideline;  | including    |
|          | Admin's Edit  | Modify Fire    |               | plan full   | verification |
|          | Display flow  | Code Rules.    |               | system      | that         |
|          | for managing  |                |               | integration | blueprint    |
|          | Assets and    |                |               | and         | sharing      |
|          | Event Types.  |                |               | UAT/defense | links        |
|          |               |                |               | readiness.  | function     |
|          |               |                |               |             | correctly    |
|          |               |                |               |             | across all   |
|          |               |                |               |             | shared       |
|          |               |                |               |             | projects.    |
+----------+---------------+----------------+---------------+-------------+--------------+

Table 3.7

AGILE SPRINT PLAN cont'd

  ------------ --------------- --------------- ---------------- ------------- -------------
   **Design**  Design venue    Design          Design 2D        Design a fire Finalize UI
               template        compliance      density heatmap  code search   consistency
               selection,      engine toggle,  overlay,         interface and across web,
               asset selection violation       event-profile    a compliance  mobile,
               screens,        highlighting,   flow logic, and  guideline     Admin, and
               drag-and-drop   occupant        evacuation       catalog with  the public
               canvas with     load/egress     visualization;   contextual    view-only
               grid alignment; calculators,    design mobile    filters;      shared
               design Admin's  compliance log  push             finalize UI   blueprint
               CRUD screens    export; design  notifications    consistency   viewer.
               for Assets and  Admin Select    and offline      across web,   
               Event Types.    Safety Metric.  blueprint sync.  mobile, and   
                                                                admin.        

  ------------ --------------- --------------- ---------------- ------------- -------------

Table 3.8

AGILE SPRINT PLAN cont'd

  ------------- ------------- -------------- --------------- ------------- ----------------
   **Develop**  Build Venue   Build          Build Crowd     Build the     Integrate all
                and Asset     Real-Time Code Density Mapping Regulatory    modules across
                Library,      Auditing, RA   and Evacuation  Reference     web, mobile, and
                Asset         9514           Modeling and    Knowledge     Admin, including
                Parameter     Validation     Bottleneck      Base;         blueprint
                Definition,   Ruleset, and   Analysis; build integrate all sharing; debug
                Interactive   Reporting      mobile push     modules       and refactor
                Canvas        Preparation;   notifications   across web    based on
                Controls, and build Admin's  and offline     and mobile,   integration test
                the Heuristic fire code rule blueprint       including     findings;
                Constraint    editing;       viewing.        Admin\'s full finalize
                Solver; build trigger Global                 action set;   configuration.
                Admin's CRUD  Rule Update                    debug and     
                Assets and    Across                         refactor      
                Event Types,  Compliance                     based on      
                build mobile  Engine. Build                  integration   
                heatmap,      a mobile                       testing.      
                viewe.r       compliance                                   
                              report viewer.                               

  ------------- ------------- -------------- --------------- ------------- ----------------

Table 3.9

AGILE SPRINT PLAN cont'd

  ------------ ---------------------- -------------- -------------- -------------- ---------------
    **Test**   Test asset placement   Validate       Validate       Conduct full   Conduct full
               accuracy,              compliance     heatmap        system         system
               drag-and-drop          calculations   accuracy and   integration    integration
               responsiveness, and    against known  evacuation     testing across testing across
               confirm                layouts; test  simulation;    all roles and  all roles and
               Admin-created/edited   that an        test offline   both           platforms; test
               assets and event types Admin's rule   sync and       platforms;     blueprint
               correctly appear in    change         notification   execute User   sharing
               the Planner\'s canvas  correctly      on mobile.     Acceptance     end-to-end
               library on both web    propagates and                Testing (UAT). (link/QR access
               and mobile.            updates live                                 from an
                                      validation on                                external,
                                      web and                                      non-logged-in
                                      mobile.                                      device,
                                                                                   passcode
                                                                                   enforcement,
                                                                                   view-only
                                                                                   restriction);
                                                                                   execute User
                                                                                   Acceptance
                                                                                   Testing (UAT).

   **Deploy**  Deploy layout design   Deploy         Deploy flow    Launch         Launch
               canvas and Admin asset compliance     analytics,     production     production
               type management to     module,        simulation,    version on web version on web
               staging                reporting      and mobile     and mobile;    and mobile;
                                      export, and    offline        monitor        monitor
                                      Admin rule     features to    performance.   performance,
                                      management to  staging.                      including
                                      staging.                                     shared-link
                                                                                   access load.
  ------------ ---------------------- -------------- -------------- -------------- ---------------

Table 3.10

AGILE SPRINT PLAN cont'd

  ------------ ------------ ------------ --------------- ---------- --------------
   **Review**  Screens for  Review rule  Review          Conduct    Confirm
               Assets and   accuracy,    simulation      final      system-wide
               Event Types. export       accuracy,       review,    stability,
               Screens for  quality, and bottleneck      approve    approve
               Assets and   confirm the  detection       release,   release, and
               Event Types. admin        reliability,    and        prepare for
                            validation   and mobile      prepare    defense.
                            pipeline     notification.   for        
                            works.                       defense    

  ------------ ------------ ------------ --------------- ---------- --------------

**Planning-Initiation Phase**

During this phase, the project\'s goals, scope, and requirements will be
defined and clarified. This involves creating a business model canvas to
evaluate the business concept, a program workflow to illustrate user
interactions with the VenFlo application, and a validation board to
identify the core problem and define a solution that addresses target
consumers\' needs. Additionally, a Gantt chart will be used to outline
tasks and their associated timeframes, and a functional decomposition
diagram will break down complex processes into more minor, more
manageable activities.

**Business Model Canvas**

The Business Model Canvas allows the researchers to visualize and
adequately assess the business concept of the study. By diving into the
Key Partners, Key Activities, Value Proposition, Customer Relationships,
Customer Segments, Key Resources, Channels, Revenue Streams, and Cost
Structure, the researchers will be able to gain comprehensive insights
into the study\'s potential, uncovering the factors that contribute to
its success and areas that need improvement, making room for more
informed decisions.

Table 4.1

BUSINESS MODEL CANVAS

+:------------:+:---------------:+:------------------:+:---------------:+:----------:+
| **Key        | **Key           | **Value            | **Customer      | **Customer |
| Partners**   | Activities**    | Proposition**      | Relationships** | Segments** |
+--------------+-----------------+--------------------+-----------------+------------+
| - Bureau of  | - Gather        | - AI/photo-based   | - Automated     | - Event    |
|   Fire       |   spatial data  |   venue capture    |   Self-Service  |   Planners |
|   Protection |   and program   |                    |                 |            |
|   (BFP) /    |   smart layout  | - Chatbot-assisted | - Dedicated     |            |
|   local fire |   algorithms.   |   layout           |   Technical     |            |
|   safety     |                 |   generation       |   Support       |            |
|   inspectors | - Integrate     |                    |                 |            |
|              |   Fire Code     | - Manual           | - Co-Creation / |            |
| - Event      |   compliance    |   drag-and-drop    |   Collaboration |            |
|   Planners   |   rules.        |   canvas           |                 |            |
|              |                 |                    | - Automated     |            |
| - Event      | - Design a      | - Constraint       |   Notifications |            |
|   Attendees  |   drag-and-drop |   Analytics &      |   & System      |            |
|              |   interface.    |   Safety           |   Alerts        |            |
|              |                 |   Verification     |                 |            |
|              | - Provide user  |                    |                 |            |
|              |   support and   | - 2D crowd density |                 |            |
|              |   training.     |   heatmaps         |                 |            |
|              |                 |                    |                 |            |
|              | - Manage        | - Agent-based      |                 |            |
|              |   marketing and |   evacuation       |                 |            |
|              |   venue         |   simulation       |                 |            |
|              |   partnerships. |                    |                 |            |
|              |                 | - Flow analytics & |                 |            |
|              | - Run crowd     |   logistical       |                 |            |
|              |   simulations   |   hotspot          |                 |            |
|              |   for safety    |   detection        |                 |            |
|              |   alerts.       |                    |                 |            |
|              |                 | - Exportable,      |                 |            |
|              |                 |   BFP-compliant    |                 |            |
|              |                 |   audit PDFs       |                 |            |
|              |                 |                    |                 |            |
|              |                 | - View-only        |                 |            |
|              |                 |   blueprint        |                 |            |
|              |                 |   sharing          |                 |            |
|              |                 |                    |                 |            |
|              |                 | - Using consistent |                 |            |
|              |                 |   data analytics   |                 |            |
|              |                 |   to verify        |                 |            |
|              |                 |   compliance for   |                 |            |
|              |                 |   FSIC audits.     |                 |            |
+--------------+-----------------+--------------------+-----------------+------------+

Table 4.2

BUSINESS MODEL CANVAS cont'd

+--------------+------------------+--------------+-------------+:--------------:+-------------+
|              | **Key            |                            | **Channels**   |             |
|              | Resources**      |                            |                |             |
|              +------------------+                            +----------------+             |
|              | - Generative AI  |                            | - Web-based    |             |
|              |   & Multimodal   |                            |   platform     |             |
|              |   Vision APIs    |                            |                |             |
|              |                  |                            | - Direct venue |             |
|              | - Cloud &        |                            |   outreach and |             |
|              |   Database       |                            |   pilot        |             |
|              |   Infrastructure |                            |   programs     |             |
|              |                  |                            |                |             |
|              | - Custom         |                            | - Google Play  |             |
|              |   Computational  |                            |   Store        |             |
|              |   Solvers        |                            |   (Android)    |             |
|              |                  |                            |                |             |
|              | - Regulatory     |                            | - BFP          |             |
|              |   Knowledge Base |                            |   engagement   |             |
|              |   Datasets (RA   |                            |                |             |
|              |   9514 & NFPA    |                            | - MICE         |             |
|              |   101 Fire Code  |                            |   association  |             |
|              |   Rulesets)      |                            |   partnerships |             |
|              |                  |                            |                |             |
|              | - Empirical      |                            |                |             |
|              |   Stakeholder    |                            |                |             |
|              |   Datasets       |                            |                |             |
+--------------+------------------+--------------+-------------+----------------+-------------+
| **Cost Structure**                             | **Revenue Streams**                        |
+------------------------------------------------+--------------------------------------------+
| - Cloud hosting & infrastructure maintenance   | - Premium subscription                     |
|                                                |                                            |
| - Algorithm development & regulatory-update    |                                            |
|   maintenance                                  |                                            |
|                                                |                                            |
| - Platform development & deployment            |                                            |
|                                                |                                            |
| - Marketing, support & training                |                                            |
|                                                |                                            |
| - Association/trade show fees                  |                                            |
|                                                |                                            |
| - BFP engagement costs                         |                                            |
|                                                |                                            |
| - Data-anonymization infrastructure            |                                            |
+------------------------------------------------+--------------------------------------------+

Table 4 visualizes the Business Model Canvas for the \"VenFlo\"
application, which serves two main customer segments: event
organizers/venue managers and regulatory authorities. For organizers, 2D
crowd-density heatmap visualization through a unified web-based
platform. Regulatory authorities benefit from a standardized,
data-driven tool for verifying safety compliance during Fire Safety
Inspection Certificate audits. The app, accessible via web browser, is
supported by partnerships with venue owners, the Bureau of Fire
Protection, and MICE industry associations and generates revenue through
tiered subscription plans. Key resources include the heuristic
constraint engine, the regulatory logic layer, and venue floor plan
datasets, with core activities involving algorithm development,
compliance rule maintenance, and direct venue outreach. These are
sustained by a cost structure that enables continuous platform updates
and scalable service delivery.

**Program Workflow**

This section highlights the program workflow for the \"VenFlo\"
application. It presents the structured sequence of logical steps and
computational transitions that define the process flow within the
platform. This serves as a detailed narrative and visual mapping of how
spatial configurations, automated asset placements, regulatory
compliance checks, and crowd simulations are executed from start to
finish. By establishing this logical progression of activities, the
workflow clearly identifies task dependencies, database transactions,
and error-handling loops. Such detailed system mapping is essential for
validating the software architecture, managing 2D coordinate
transformations, and ensuring safe, efficient, and compliance-driven
floor planning operations within high-density venues.

![](media/image2.png){width="6.0in" height="5.763888888888889in"}

Figure 3.1: **[Program Workflow (Event Planners)]{.underline}**

![](media/image3.png){width="5.98125in"
height="4.673611111111111in"}Figure 3.2: **[Program Workflow (Event
Planners) cont'd]{.underline}**

![](media/image4.png){width="6.0in" height="4.972222222222222in"}

Figure 3.3**: [Program Workflow (Event Planners) cont'd]{.underline}**

![](media/image5.png){width="6.0in" height="5.097222222222222in"}

Figure 3.4**: [Program Workflow (Event Planners) cont'd]{.underline}**

![](media/image6.png){width="6.0in" height="4.541666666666667in"}

Figure 3.5**: [Program Workflow (Event Planners) cont'd]{.underline}**

![](media/image7.png){width="6.0in" height="5.361111111111111in"}

Figure 3.6**: [Program Workflow (Event Planners) cont'd]{.underline}**

Figures 3.1 to 3.6 illustrate the program workflow for event planners
navigating the \"VenFlo\" platform, which begins with the system
verifying whether the user has an existing account. New users are
required to register and input their information before proceeding to
sign in. Upon authentication, the system checks the user\'s role,
directing system admins to the Admin Dashboard and event planners to the
main Dashboard. From this central hub, the user\'s actions are evaluated
sequentially. The planner may opt to see the overview, which triggers
the display of overview metrics and prompts the user to either create a
new project, view all projects, or display a recent project. If the
overview is bypassed, the user may view notifications---displaying
detailed messages, marking them as read, and reloading the display
notification panel. Alternatively, the user can navigate to the project
list to view existing projects, create a new custom layout, or utilize
the AI-generated layout tool. Once a new project is created or an
existing project is successfully selected, the workflow transitions to
the core design workspace. Within the workspace, the system presents a
sequence of operational decisions, beginning with the option to edit the
layout. If the planner chooses to edit the layout, they are routed to
the layout editor. Here, they can configure assets and define specific
properties such as asset identity, spatial geometry, behavior rules, and
safety-related constraints. After setting these parameters, the user can
interact directly with the edit canvas, which features an auto-save
function that continuously updates and saves the canvas layout to the
database. If the user opts not to edit the layout, they proceed to check
constraints. Enabling the real-time auditor within the constraints
analysis module triggers a comprehensive safety check. This sequence
begins with setting the occupancy classification, computing a safety
compliance score, and performing an AI rule lookup.

The system then validates path clearances and traces egress travel
distances, compiling these summary findings to export a BFP-compliant
audit. Conversely, if the user decides to check the venue flow, they
enter the flow analytics module. Planners can toggle the heatmap
overlay, evaluate core flow metrics, and generate crowd flow charts
before exporting a final simulation report. The final segment of the
workflow governs regulations and system configurations. Planners can
view Fire Code references and run a compliance check or access
compliance guidelines through a readiness panel, acknowledging and
applying standard details to their design. The workflow then routes to
the settings module, where users can manage their accounts. This
includes inputting and updating account details, revoking active login
sessions, or changing user passwords. Under the preferences branch,
planners can input and update localization and time settings or enable
monitoring alerts such as push notifications, email summaries, and
compliance criticality warnings. Finally, the user may enter the AI
configuration block to adjust the AI engine and system parameters.
Saving these updates finalizes the configuration, guiding the execution
path to its end.

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\820A25F.tmp](media/image8.png){width="5.9743055555555555in"
height="5.641025809273841in"}

Figure 4.1: **[Program Workflow (System Admin)]{.underline}**

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\E9817E1B.tmp](media/image9.png){width="5.958333333333333in"
height="4.244792213473316in"}

Figure 4.2**[: Program Workflow (System Admin) cont\'d]{.underline}**

![](media/image10.png){width="6.0in" height="4.223958880139983in"}

Figure 4.3: **[Program Workflow (System Admin) cont\'d]{.underline}**

Figures 4.1 to 4.3 illustrate the detailed program workflow for the
admin navigating the \"VenFlo\" platform. The execution path begins at
the login interface, where the system admin inputs their credentials. To
ensure platform security, the system evaluates whether Two-Factor
Authentication (2FA) is required. If enabled, the user must input and
verify a 2FA code before access is granted. Upon successful
authentication, the system admin is routed directly to the Admin
Dashboard, which serves as the primary system command center. From this
central hub, the system admin actions are evaluated sequentially through
various management and maintenance branches, with completed operations
continuously looping back to the dashboard for further actions.

The first operational branch evaluates whether the system admin chooses
to view system logs. If selected, the system displays a filterable audit
trail and monitor. Here, the system admins can apply presets to set
alert thresholds, open a detail modal to view specific log entries, or
export the raw log data as a CSV file. If the system admins bypass the
logs, the workflow evaluates whether they wish to manage accounts.
Accessing this module displays the user directory and metrics, granting
the system admin the authority to modify accounts by blocking,
unblocking, or reassigning roles, which instantly updates the database.
The system admins may also view specific account audit trails to trace
user activity before returning to the dashboard.

If the system admin proceeds to manage Fire Code rules, the system
displays the active safety metrics and regulations. If the admin chooses
to edit these parameters, they input the new values and enter a review
panel to observe the changes (diff) before committing. The system then
asks to commit and propagate; an affirmative choice propagates the new
regulatory rules to the global database, ensuring future layouts are
audited against the updated metrics. If an error is detected during
review, the admin can opt to execute a database rollback to revert to
the previous rule version. Alternatively, the system admins can navigate
to the display and assets management branch. In this module, the admin
can create or edit specific asset dimensions and venue types, saving
these physical templates directly to the global database for planners to
use.

The final segments of the workflow govern system maintenance, profile
settings, and session termination. If the system admins access the admin
settings, they are presented with a system preferences and maintenance
suite. Within this suite, they can run diagnostics to view engine health
or flush the system logs---the latter requiring a typed confirmation to
securely clear the logs database before terminating that specific
process path. Bypassing system settings allows the admin to view and
update their personal admin profile, saving new credentials or details
to the database. Finally, if the system admin chooses to log out, the
system securely terminates the active session, concluding the execution
path at the end node.

**Validation Board**

This section presents the validation board, which is a strategic tool
used in the development process to systematically test and validate
assumptions about a product or service. It helps teams identify the
riskiest assumptions, design experiments to test these assumptions, and
gather data to inform decision-making.

Table 5.1

VALIDATION BOARD

  ---------------- ----------------------------------------------------------
  **Experiment**                             **1**

  **User**                             **Event Planners**

  **Problem**        Planners face heavy workloads due to manual coordinate
                       calculations (58%) and suffer from time-consuming
                   revisions (46%) when layouts fail to meet client or safety
                                 needs during the design phase.

  **Solution**     Develop \"VenFlo\" to offer a heuristic-driven engine that
                    automates asset placement, reducing the iterative design
                       cycle and eliminating human error in spatial math.

  **Riskiest           Planners will trust an AI engine to handle precise
  Assumptions**     equipment positioning and adopt the platform as part of
                            their regular iterative design routine.

  **Method &       Conduct a survey with 50 industry participants to evaluate
  Success          whether AI acceleration is desired. Success is defined as
  Criteria**         at least 60% of participants agreeing that AI reduces
                                          human error.

  **Result &         The survey achieved 62% of respondents indicating high
  Destination**    agreement (Rating 4-5) that AI-powered engines can reduce
                       human error and accelerate complex design cycles.

  **Learnings**    Planners prefer \"Balanced Integration\" (45%), with AI to
                   suggest layouts that they can still refine, rather than a
                             fully \"black box\" automated system.
  ---------------- ----------------------------------------------------------

Experiment 1. Manual coordinate calculations are very labor-intensive
for event planners and also lead to time-consuming revisions if layouts
do not meet client needs and safety during the design phase. Manual
drafting and iterative changes are still common, leading to
inefficiencies and spatial errors. The proposed solution is the
development of "VenFlo", an AI-powered spatial optimization system that
uses a heuristic-driven engine to automate asset placement, thereby
reducing the iterative design cycle and removing human error in spatial
math. The evaluation program will include industry participants to
assess whether AI acceleration is desired. Success is defined as
participants agreeing that the AI engine helps them in their routine by
reducing human error. The results will help fine-tune the engine towards
a "Balanced Integration" model, where users can actively tweak and
refine AI-suggested layouts, rather than interact with a fully automated
"black box" system.

**Gantt Chart/PERT Chart**

This section presents the researchers\' Gantt chart for the VenFlo
project. It will visually represent the project timeline, showing the
start-to-finish dates of various tasks and activities. It consists of
horizontal bars, with each bar representing a task, positioned along a
weekly timeline from June to November 2026. Tasks are organized
sequentially by chapter and project phase, with dependencies clearly
marked, making it easier to see which tasks must be completed before
others can begin. The chart helps researchers track progress, allocate
resources, and ensure the project\'s timely completion.

Table 6.1

**GANTT CHART**

+:-------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+
| **Task  | **Task Name**  | **Task Lead**  | **Start Date** | **End Date**   | **JUN 2026**                                     | **JUL 2026**                                                      | **AUG 2026**                                                      | **SEPT 2026**                                                     | **OCT 2026**                                                      | **NOV 2026**                                                      |
| ID**    |                |                |                |                |                                                  |                                                                   |                                                                   |                                                                   |                                                                   |                                                                   |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
|         |                |                |                |                | **W2**         | **W3**         | **W4**         | **W1**         | **W2**         | **W3**         | **W4**         | **W1**         | **W2**         | **W3**         | **W4**         | **W1**         | **W2**         | **W3**         | **W4**         | **W1**         | **W2**         | **W3**         | **W4**         | **W1**         | **W2**         | **W3**         | **W4**         |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
|         | **Planning Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
+---------+--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| **1**   | **Chapter I**                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.1     | Introduction   | Bryce          | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.2     | Rationale of   | Dariel         | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | the Study      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.3     | Objectives of  | All            | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | the Study      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.4     | Scopes and     | Marc           | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Limitations of |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | the Study      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.5     | Significance   | Bryce          | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | of the Study   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.6     | Flow of the    | Han            | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Study          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 1.7     | Definition of  | Dar            | June 8         | June 21        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Terms          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **2**   | **Chapter 2**                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 2.1     | Theoretical    | Han            | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Background     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 2.2     | Review of      | Dariel         | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Related        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Literature     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 2.3     | Review of      | Bryce          | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Related        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Studies        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 2.4     | Comparative    | Marc           | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Matrix         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 2.5     | Data Gathering | All            | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
|         | **Design Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
+---------+--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| **3**   | **Chapter 3**                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 3.1     | Software       | Bryce          | June 22        | July 5         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Engineering    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Methodology    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **3.2** | **Planning Initiation Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                            |
+---------+--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+

Table 6.2

**GANTT CHART cont'd**

+:-------:+-------------------+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+:-----------------:+
| 3.2.1   | Business Model    | Han               | June 22           | July 5            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Canvas            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.2.2   | Program Workflow  | Dariel            | June 22           | July 5            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.2.3   | Validation Board  | Marc              | June 22           | July 5            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.2.4   | Gantt Chart       | Bryce             | June 22           | July 5            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.2.5   | Functional        | Han               | June 22           | July 5            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Decomposition     |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Diagram           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| **3.3** | **Analysis-Design Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.1   | Use Case          | Dariel            | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Diagram/DFD       |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.2   | User Interface    | Marc              | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Design            |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.3   | User Storyboard   | Bryce             | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.4   | Entity            | Han               | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Relationship      |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Diagram           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.5   | Data Dictionary   | Dariel            | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.6   | Network Model     | Marc              | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.3.7   | Network Topology  | Han               | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| **3.4** | **Development/Construction/Build Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.4.1   | Technology Stack  | Bryce             | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Diagram           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.4.2   | Software          | Marc              | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Specification     |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.4.3   | Hardware          | Dariel            | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Specification     |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.4.4   | Program           | Han               | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
|         | Specification     |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
| 3.4.5   | List of Modules   | Bryce             | July 6            | July 15           |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |                   |
+---------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+-------------------+
|         | **Development Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
+---------+-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| **4**   | **Implementation/Development Phase**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
+---------+-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+

Table 6.3

**GANTT CHART cont'd**

+:-------:+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+:---------------+
| **4.1** | **Web Application Development**                                                                                                                                                                                                                                                                                                                                                                                                                                          |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.1   | User           | Han            | Aug 03         | Aug 16         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Authentication |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Access     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Control        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.2   | Dashboard,     | Bryce          | Aug 17         | Aug 30         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Notifications, |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Project    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Management     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.3   | Generative     | Dariel         | Aug 31         | Sept 13        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Layout Design  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Canvas and     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Asset    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Management     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.4   | Compliance     | Marc           | Sept 14        | Sept 27        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Validation and |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Fire     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Code           |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Management     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.5   | Flow Analytics | Han            | Sept 28        | Oct 11         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Evacuation |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Simulation     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.6   | Regulatory     | Bryce          | Oct 12         | Oct 25         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Knowledge      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Base, Final    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Integration    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Deployment |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Readiness      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.1.7   | Final System   | Dariel         | Oct 26         | Nov 8          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Integration,   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | UAT, and       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Deployment     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Readiness      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **4.2** | **Mobile Application Development**                                                                                                                                                                                                                                                                                                                                                                                                                                       |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.1   | User           | Han            | Aug 03         | Aug 16         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Authentication |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Access     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Control        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+

Table 6.4

**GANTT CHART cont'd**

+:-------:+:-------------------+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+
| 4.2.2   | Mobile Dashboard   | Marc           | Aug 17         | Aug 30         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Project Access |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.3   | Mobile Canvas and  | Dariel         | Aug 31         | Sept 13        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Heatmap Viewer     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.4   | Mobile Compliance  | Bryce          | Sept 14        | Sept 27        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Report Viewing     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.5   | Push Notifications | Han            | Sept 28        | Oct 11         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Offline        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Blueprint Sync     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.6   | Blueprint Sharing  | Marc           | Oct 12         | Oct 25         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | (Link/QR/Passcode) |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.2.7   | Final Integration  | Dar            | Oct 26         | Nov 8          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Deployment     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Readiness          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **4.3** | **Testing**                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.1   | Test               | Dariel         | Aug 03         | Aug 16         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Authentication and |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Role Routing |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.2   | Test Dashboard and | Han            | Aug 17         | Aug 30         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Account      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Controls           |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.3   | Test Layout Canvas | Marc           | Aug 31         | Sept 13        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Admin Asset    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Sync               |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+

Table 6.5

**GANTT CHART cont'd**

+:-------:+:-------------------+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+
| 4.3.4   | Test Compliance    | Bryce          | Sept 14        | Sept 27        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Engine and Admin   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Rule Updates       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.5   | Test Heatmap,      | Dariel         | Sept 28        | Oct 11         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Simulation, and    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Mobile Sync        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.6   | Test Regulatory    | Han            | Oct 12         | Oct 25         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Search, Mobile     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Sync, and          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Blueprint Sharing  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | (Link/QR/passcode, |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | view -only         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | enforcement)       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.3.7   | Conduct System     | Dar            | Oct 26         | Nov 8          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Integration and    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | UAT                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **4.4** | **Deployment**                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.1   | Deploy             | Han            | Aug 03         | Aug 16         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Authentication and |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Panel        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.2   | Deploy Dashboard   | Marc           | Aug 17         | Aug 30         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Admin Account  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Module             |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.3   | Deploy Layout      | Dar            | Aug 31         | Sept 13        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Canvas and Admin   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Asset Module       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.4   | Deploy Compliance  | Han            | Sept 14        | Sept 27        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Admin Rule     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Module             |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+--------------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+

Table 6.6

**GANTT CHART cont'd**

+:-------:+:---------------+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+:--------------:+
| 4.4.5   | Deploy Flow    | Bryce          | Sept 28        | Oct 11         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Analytics and  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Mobile         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Features       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.6   | Deploy         | Marc           | Oct 12         | Oct 25         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Regulatory     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Knowledge      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Base, Mobile   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Features, and  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Blueprint      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Sharing Module |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.4.7   | Launch         | Dar            | Oct 26         | Nov 8          |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Production     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Version Web    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Mobile     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| **4.5** | **Review**                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.5.1   | Review         | Marc           | Aug 03         | Aug 16         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Authentication |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | and Admin      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Access Control |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.5.2   | Review         | Bryce          | Aug 17         | Aug 30         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Dashboard and  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Account  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Management     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.5.3   | Review Canvas  | Dar            | Aug 31         | Sept 13        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Usability and  |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Asset    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Accuracy       |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.5.4   | Review         | Han            | Sept 14        | Sept 27        |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Compliance     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Pipeline and   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Admin Rule     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Propagation    |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+
| 4.5.5   | Review         | Han            | Sept 28        | Oct 11         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Simulation     |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Accuracy and   |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Mobile         |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
|         | Stability      |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |                |
+---------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+----------------+

Table 6.7

**GANTT CHART cont'd**

  ------- ------------- ------- ----- ----- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --
   4.5.6  Review         Bryce   Oct   Oct                                                                    
          Regulatory             12    25                                                                     
          Search,                                                                                             
          Mobile                                                                                              
          Stability,                                                                                          
          and Blueprint                                                                                       
          Sharing                                                                                             
          Security                                                                                            

   4.5.7  Final Review    Dar    Oct  Nov 8                                                                   
          and Defense            26                                                                           
          Preparation                                                                                         
  ------- ------------- ------- ----- ----- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --

+:-----------+:--------------:+
| **LEGEND** | **COMPLETE**   |
|            +----------------+
|            | **ONGOING**    |
|            +----------------+
|            | **INCOMPLETE** |
+------------+----------------+

This section displays the tasks and their associated timeframes in a
horizontal bar format, enabling the researchers to organize, track, and
coordinate activities efficiently. It provides a thorough overview of
the project\'s progress, improves communication among team members, and
ensures that project requirements are completed on schedule. Using the
Agile Methodology, a Gantt chart is helpful due to its linear,
sequential nature, which allows each phase of the project to be clearly
represented and tracked.

**Functional Decomposition Diagram**

This section presents the functional decomposition diagram, which
illustrates the breakdown of various application processes into their
respective components for a comprehensive understanding of the
application.![](media/image11.png){width="6.307502187226596in"
height="1.0782053805774279in"}

Figure 5: **[Functional Decomposition Diagram]{.underline}**

Figure 5 illustrates the high-level functional decomposition diagram of
the \"VenFlo\" platform, establishing the overarching architectural
blueprint of the application. The system is structurally divided into
six primary functional modules: Account & System Settings, Project &
Layout Lifecycle, Generative Design Canvas, Constraint Analysis, Flow
Analytics, and the Regulatory Knowledge Base. This top-level
decomposition highlights how the platform seamlessly integrates
foundational administrative and project management operations with
advanced spatial intelligence capabilities. By breaking the system down
into these distinct core domains, the diagram provides a comprehensive
overview of how user data, AI-driven asset placement, real-time fire
safety validation, and dynamic crowd simulations interact within a
unified digital environment. This modular approach ensures an organized
software development phase, clear role-based access, and the efficient
execution of the platform's safety-compliant event planning objectives.

![](media/image12.png){width="6.0in" height="4.861111111111111in"}

Figure 5.1: **[Functional Decomposition Diagram cont'd]{.underline}**

Figure 5.1 illustrates the operational decomposition of the Account &
System Settings Management and Project & Layout Lifecycle Management
modules. Under Account & System Settings Management, Event Planners can
complete registration, authenticate, request password resets, view and
update profile details, change account passwords, configure preferences
and alert notifications, adjust engine defaults, revoke active login
sessions across devices, and log out securely. System Admins
authenticate using Two-Factor Authentication (2FA), manage admin
profiles, change admin passwords, oversee user account permissions
(blocking/unblocking), inspect account audit trails, monitor rule engine
health, revoke active admin sessions, and log out. Under Project &
Layout Lifecycle Management, Event Planners access dashboard health
metrics, filter project lists, create floor plans (manual, AI-assisted,
or snap-a-photo capture), track version history, export project reports,
and generate secure, passcode-protected project sharing links/QR codes.
System Admins monitor system activity logs, platform health, and export
raw log data.

![](media/image13.png){width="6.0in" height="4.666666666666667in"}

Figure 5.2: **[Functional Decomposition Diagram cont'd]{.underline}**

Figure 5.2 details the functional structures of the Generative Layout
Design Canvas, Constraint Analysis, and Flow Analytics & Simulation
modules. Within the Generative Layout Design Canvas module, Event
Planners select venue templates and asset libraries, perform
drag-and-drop coordinate asset placement, execute heuristic
auto-arrangements, view and edit individual asset spatial properties,
utilize interactive canvas controls, view mobile floor plans, and flag
on-site physical hazards using pin-drop annotations. System Admins
oversee this module by managing the shared global asset library and
configuring reusable venue type templates. The Constraint Analysis
module provides Event Planners with real-time fire code compliance
auditing, visual violation markers with plain-language explanations, an
AI chatbot for natural language fire code queries, path clearance
validation, egress travel distance tracing, an AI \"Auto-Fix\" layout
solver for automated violation resolution, and certified BFP-compliant
audit report exporting. Within the Flow Analytics & Simulation module,
Event Planners can configure simulation parameters, execute live
agent-based crowd evacuation simulations using the Social Force Model,
project 2D crowd density heatmaps onto the canvas, evaluate core flow
metrics (such as Required Safe Egress Time versus Available Safe Egress
Time), generate visual crowd flow charts, export simulation analytics
reports, synchronize offline blueprint data on mobile devices, and
receive real-time push ![](media/image14.png){width="6.0in"
height="3.783333333333333in"}notifications.

Figure 5.3: **[Functional Decomposition Diagram cont'd]{.underline}**

Figure 5.3 presents the functional decomposition of the Regulatory
Knowledge Base module, detailing how legal fire safety standards are
maintained and consulted across user roles. Event Planners utilize this
module to search and filter specific code references under Republic Act
No. 9514, view step-by-step submission checklist guidelines, and
acknowledge and apply regulatory updates to active floor plans. System
admins maintain authority over the legal knowledge base by managing
global fire code rules, reviewing parameter modifications in a review
staging panel prior to committing and propagating changes globally to
the database, and executing database rule version rollbacks to restore
prior safety thresholds whenever necessary.

**Analysis Design Phase**

During the analysis-design phase of \"VenFlo,\" the team focuses on
understanding project requirements and designing the system
architecture. This involves gathering and analyzing user needs, safety
objectives, and technical constraints through surveys, interviews, and
consultations with event planners and fire safety experts. This
information helps determine essential features, such as heuristic-driven
spatial optimization for asset placement, real-time regulatory
compliance validation against the Philippine Fire Code (RA 9514), and
dynamic crowd density heatmapping. After gathering these requirements,
the team conducts a comprehensive system analysis to identify both
functional and non-functional components, assess computational
feasibility, and define the platform's scope. This phase culminates in
creating the Use Case Diagram, User Interface Design, Database Schema,
and overall System Architecture to support advanced spatial algorithms,
agent-based evacuation simulations, and seamless cross-platform
responsiveness.

**Use Case Diagram/DFD**

This section presents the use case diagram, which offers a visual
representation of the system's functional requirements and user
interactions. For \"VenFlo,\" the diagram outlines various scenarios
where users engage with the platform to perform intelligent spatial
optimization tasks, validate floor plans against mandatory fire safety
standards, and generate predictive crowd-density heatmaps. It
illustrates the interactions between event designers, venue managers,
and safety officials as they automate asset placement, monitor
logistical hotspots, and oversee administrative configurations to ensure
a secure and efficient high-density event environment.

![](media/image15.jpg){width="4.291666666666667in" height="8.525in"}

Figure 6.1: **[VenFlo Use Case Diagram]{.underline}**

Figure 6.1. Illustrates the use case diagram for VenFlo, detailing the
core interactions between the Event Planner and System Admins actors and
the system\'s account, authentication, and floor-planning functions.
Event Planners can register for a new account, log in, manage their
profile, and log out, and once inside the system they can manage floor
plans, analyze a floor plan\'s constraints, ask a fire code question in
plain language, and simulate a floor plan\'s peak-hour dynamics to see
how it performs under crowd load, event planners can also capture the
venue or upload a file to generate auto layout. System Admin, meanwhile,
logs in through the same authentication use case but must additionally
verify a two-factor authentication code before gaining access,
reflecting the stricter security requirements of the administrative
environment. Once authenticated, system admins manage system logs,
manage user accounts, view each account\'s audit trail, and manage the
display of shared assets available to planners. Both actor types share
the ability to manage their profile, log out, and manage preferences,
since these are account-level functions common to any authenticated user
of the system. This figure establishes the foundational authentication
and core planning/administration capabilities that the rest of the use
case diagram builds upon.

![](media/image16.jpg){width="4.441666666666666in"
height="8.466666666666667in"}

Figure 6.2: **[VenFlo Use Case Diagram cont\'d]{.underline}**

Figure 6.2. Details further interactions between the Event Planner and
System Admin actors and the system, continuing from Figure 6.1. Event
Planners can view flow analytics from a completed simulation run,
consult fire code references and compliance guidelines, generate project
reports, and view project statistics tracking how a floor plan has
improved across saved versions. They can also export a BFP-compliant
audit for submission to a fire inspector, manage their notification
preferences, and configure their simulation preferences to control how
new runs behave by default. Additionally, event planners can sync
offline blueprints captured while working without a connection, flag an
on-site issue while walking a venue so it can be resolved later in the
full editor, manage subscriptions both web and mobile, and share a link
to their project with a passcode. System Admins, for their part, can
manage venue types available to planners, configure rule engine settings
that govern how strictly every project is checked, monitor overall
system health, and back up the system to protect against data loss. Both
actor types share the ability to change their password, a security
action common to any account regardless of role. This figure expands on
Figure 6.1 by detailing the event planner\'s reporting, compliance, and
offline capabilities, while highlighting the system admin\'s role in
configuring the platform\'s rule engine and safeguarding system-wide
data.

**User Interface Design**

The following figures presented here are the user interface design of
"VenFlo", showing the initial design of how the application would look
and its functionalities. The User Interface's layout, color scheme, and
experience are tailored to provide the best user experience.

![](media/image17.jpg){width="5.802083333333333in"
height="4.46875in"}Figure 7: **[Landing Screen (Web)]{.underline}**

The Landing screen is the public entry point for VenFlo, introducing
prospective event planners and venue managers to the platform before
they create an account. It presents the four-step workflow---Design,
Analyze, Simulate, Export---alongside a trust section highlighting the
platform\'s rule-based compliance engine (RA 9514, NFPA 101) and a Flow
Analytics preview showing a sample congestion heatmap. Calls to action
route visitors to registration or login. This page establishes the
platform\'s value proposition and safety credibility before a planner
commits to using it.

![](media/image18.jpg){width="6.229166666666667in"
height="5.15625in"}Figure 8**: [Login Screen (Web)]{.underline}**

The Login screen authenticates existing planners, accessed via the \"Log
In\" tab of the combined Login/Register interface. It accepts an email
and password, with a \"Remember Me\" checkbox to persist the session and
a \"Forgot Password\" link for account recovery, plus a redirect to
Register for users without an account yet. This screen is the
gatekeeping step for all planner-side functionality, ensuring only
verified users reach the dashboard.

![](media/image19.jpg){width="6.005208880139983in"
height="5.010416666666667in"}Figure 9: **[Register Screen
(Web)]{.underline}**

The Register screen onboards new planners, accessed via the \"Register\"
tab of the combined Login/Register interface. It collects full name (as
separate first and last name fields), company/organization, email, and a
confirmed password, with role automatically set to Event Planner and a
Terms-of-Service checkbox required before an account can be created.
Submitting the form triggers an email verification step that must be
completed before the new account\'s first login, and a \"Back to Login\"
link is available for users who already have an account.

![](media/image20.jpg){width="6.0in" height="5.0in"}

Figure 10: **[Overview / Dashboard Screen (Web)]{.underline}**

The Dashboard is the planner\'s landing screen after login, giving a
quick health check across their entire portfolio of projects. Stat cards
summarize Active Projects, Safety Compliance percentage, and Average
Optimization; an Active Floor Plans grid shows blueprint thumbnails with
occupancy and stability status; an AI Insight Feed surfaces violation
alerts and optimization suggestions with direct \"View Proposal\" or
\"Remediate Now\" actions; and a Recent Activity strip logs the last
actions taken across all projects. From here, planners can also launch a
new project, choosing between a blank manual canvas and an AI-assisted
starting layout.

![](media/image21.jpg){width="6.0in" height="4.138888888888889in"}

Figure 11: **[Dashboard --- Start a New Project Modal Screen
(Web)]{.underline}**

On this screen, the planner clicks \"Create New Project\" from the
dashboard welcome banner, which opens a modal offering two setup paths.
They can choose \"AI --- Capture Venue Photos,\" marked \"Recommended,\"
to photograph the four corners of the space and let VenFlo generate a
starting layout, or select \"Manual Setup\" to begin from a blank canvas
and place walls, structures, and furniture themselves. Behind the modal,
the dashboard shows the planner\'s active floor plans with occupancy
stats, an AI Insight Feed surfacing optimization suggestions and
fire-code violations (with a \"Remediate Now\" action for urgent
issues), and a recent activity log tracking actions like compliance
report generation and constraint analysis flags.

![](media/image22.jpg){width="6.0in" height="5.0in"}

Figure 12: **[Upload Venue Images Screen (Web)]{.underline}**

On this screen, the planner selects their Venue Type, then provides a
one-time calibration reference by tapping the top and bottom of a
visible, known-length object (e.g., a standard door) in their camera
view --- either confirming a suggested default length or entering the
object\'s actual measurement. They then upload photos for each of the
four corners (Front-Left, Front-Right, Back-Right, Back-Left) by tapping
the corresponding tile, with a live counter tracking how many of the
four are complete. On the right, they can follow the Capture Guide\'s
numbered diagram and instructions to shoot the corners in the correct
clockwise order, keeping the floor and ceiling line visible and avoiding
wide-angle distortion. Once all four corners are captured, they click
\"Generate 2D Layout\" to proceed, or they can choose \"Skip, start
blank instead\" to bypass AI capture and build the floor plan manually,
or \"Back\" to return to the previous step.

![](media/image23.jpg){width="6.0in" height="4.069444444444445in"}

Figure 13: **[Generate Layout Canvas with Chat Assistant Screen
(Web)]{.underline}**

On this screen, the planner lands on the generated room outline right
after AI capture completes, with a status message confirming the layout
was built from 4 photos. They can inspect the room outline on the grid
canvas, zooming in or out as needed, and use the Chat panel on the right
to tell VenFlo what furniture or fixtures to add to the space. If the
outline itself looks wrong, they can click \"Regenerate\" in the top
toolbar to re-run detection rather than redoing the photo capture. Once
ready, they choose between \"Adjust Manually\" to switch into direct
manipulation of the canvas, \"Back to Capture\" to return to the
previous step, or \"Continue to Review\" to move forward with the layout
as populated.

![](media/image24.jpg){width="6.0in" height="4.083333333333333in"}

Figure 14: **[Review & Confirm Screen (Web)]{.underline}**

On this screen, the planner reviews the AI-generated layout before
committing to the project. They can scan the Venue Summary card to
confirm the estimated dimensions, area, and room shape derived from
their four corner photos, and check the Placed Assets card to see
anything they added via the AI chatbot in the previous step. If nothing
looks right, they can click \"Back to Layout\" to return and regenerate
or adjust the canvas. If they want to make manual adjustments before
finalizing, \"Continue to Layout Editor\" takes them directly into the
editor without yet creating the project. Once satisfied, clicking
\"Confirm & Create Project\" finalizes the draft, with the info banner
reassuring them that placement and compliance checks can still be
revisited later in the Layout Editor.

![](media/image25.jpg){width="6.0in" height="5.0in"}

Figure 15: **[Project List Screen (Web)]{.underline}**

The Project List screen gives planners a sortable, filterable table of
every project. Each row shows compliance status (Safe, Warning,
Violation), project name, venue location, event date, and safety score,
with quick actions to duplicate or delete a project. Filters for status,
date range, and venue type let planners narrow a large portfolio down to
what needs attention. This screen functions as the organization-wide
inventory view that the dashboard\'s project grid summarizes.

![](media/image26.jpg){width="6.0in" height="5.0in"}

Figure 16: **[Notifications Screen (Web)]{.underline}**

The Notifications screen centralizes system-generated alerts across all
of a planner\'s active projects, categorized as Critical, Warning, or
Info. Each notification --- such as a blocked emergency exit, an
occupancy threshold being reached, or a regulatory rule update ---
includes a direct action like \"View on Map,\" \"Apply Auto Fix,\" or
\"See Regulation,\" letting planners act on a flagged issue without
leaving the notification panel. This screen keeps time-sensitive
compliance issues visible and actionable rather than buried inside
individual project views.

![](media/image27.jpg){width="6.0in" height="5.0in"}

Figure 17: **[Layout Editor / Canvas Screen (Web)]{.underline}**

The Layout Editor is the core design surface where planners build a
venue\'s floor plan by dragging furniture, structures, and signage onto
a scaled canvas. A left-hand asset library organizes items by category
(Furniture & Seating, Structures) and by venue type template; a layers
panel lists placed groups (e.g., Round Tables, Stage, Buffet Line); and
a right-hand Properties panel lets planners fine-tune a selected
asset\'s dimensions, position, rotation, and floor-plan notes.
Auto-Arrange and Clear Canvas utilities support rapid iteration, with an
irreversible-action confirmation modal protecting against accidental
resets. This is where a floor plan is authored before it is checked for
compliance.

![](media/image28.jpg){width="6.0in" height="5.0in"}

Figure 18: **[Constraint Analysis Screen (Web)]{.underline}**

Constraint analysis validates a completed layout against fire code and
safety rules in real time. The screen displays an overall safety
compliance score, summary findings (total exits, occupant load, and
obstructions), a rules panel explaining the specific thresholds being
enforced (exit clearance, aisle width, occupant load per exit, and
egress obstruction), and a violation history log tracking flags over
time. The floor plan itself is shown with markers only --- red pins at
violation points --- rather than a live overlay, so planners can
pinpoint exactly where and why a rule is being broken and jump to the
relevant code reference.

![](media/image29.jpg){width="6.0in" height="5.0in"}

Figure 19: **[Simulation Screen (Web)]{.underline}**

The simulation screen runs a live crowd-movement simulation over a
chosen event phase (e.g., Registration, Lunch Break, Keynote Rush, Event
Close). Planners configure crowd distribution across zones, a speed
multiplier for how quickly people move during that phase, and spawn
points where attendees originate or exit toward, then watch moving dots
traverse the clean floor plan in real time via an event timeline with
adjustable playback speed. This is the \"what\'s happening right now\"
view, distinct from Flow Analytics, which reviews a completed run after
the fact.

![](media/image30.jpg){width="6.0in" height="5.0in"}

Figure 20: **[Flow Analytics (Web)]{.underline}**

Flow Analytics freezes a completed simulation run into a post-run
snapshot for analysis. The floor plan renders as a heatmap overlay (low
to high congestion), paired with Stats and Charts tabs summarizing
metrics such as average time to reach a zone, percentage of the crowd
that reached it, maximum crowd count in a single zone, and distance to
the nearest exit. Planners use this screen to identify exactly where and
why congestion formed during a specific event phase, informing revisions
back in the layout editor.

![](media/image31.jpg){width="6.0in" height="5.0in"}

Figure 21: **[Fire Code References Screen (Web)]{.underline}**

This regulations sub-screen presents the specific RA 9514 and NFPA 101
code sections that VenFlo checks against, organized by chapter (Building
Design, Fire Systems, Clearance). Each entry states the rule in plain
language, cites its section number, flags its compliance level
(mandatory vs. recommended), and includes a quick-reference table of
occupancy load factors and exit widths by venue type. A live compliance
score for the planner\'s current project is shown alongside the
reference material, tying the abstract code directly back to their own
layout.

![](media/image32.jpg){width="6.0in" height="5.0in"}

Figure 22: **[Compliance Guidelines Screen (Web)]{.underline}**

The Compliance Guidelines screen is a step-by-step submission checklist
guiding a planner from initial layout through final fire marshal
sign-off. Progress is tracked stage by stage (pre-event planning, floor
plan submission, fire safety systems review, emergency evacuation plan,
and final sign-off & filing), with a running completion percentage and a
target filing date. Planners can download the full checklist as a PDF or
jump directly to the RA 9514 reference guide, making this the
operational bridge between passing an internal compliance check and
actually filing with regulators.

![](media/image33.jpg){width="6.0in" height="5.236111111111111in"}

Figure 23: **[Account Settings Screen (Web)]{.underline}**

Account Settings lets planners manage their personal profile, password,
and account security. It includes a profile photo and name/email fields,
a password-update flow, a two-factor authentication toggle, and a list
of active sessions across devices (with location and last-active time),
plus a \"Revoke All Sessions\" option for suspected unauthorized access.
This screen keeps personal account hygiene separate from the
platform-wide configuration found in Preferences and the Simulation &
Compliance Engine settings.

![](media/image34.jpg){width="6.0in" height="5.0in"}

Figure 24: **[Preferences Screen (Web)]{.underline}**

Preferences control how VenFlo behaves and communicates for an
individual planner. Localization settings (language, timezone, date
format, and units) affect how data is displayed across all their
projects; a Monitoring Alerts section lets them choose push, email, or
SMS notification channels and set a digest frequency, with critical
compliance SMS alerts locked \"always on\" for safety; a Real-Time
Auditor toggle controls whether the layout is continuously re-checked as
they edit; and a per-project muting list silences alerts for completed
or archived projects.

![](media/image35.jpg){width="6.0in" height="5.0in"}

Figure 25: **[Simulation & Compliance Engine Configuration Screen
(Web)]{.underline}**

This settings screen lets planners tune how strictly VenFlo checks their
layouts and how new simulations start by default. A Rule Sensitivity
section offers a lenient/standard/strict segmented control plus an
adjustable occupancy threshold buffer; a Simulation Defaults section
sets a baseline speed multiplier and a default zone-distribution
template for new runs; and a read-only Engine Status panel reports the
active rule engine version, last rule update, and total active rule
count. An in-page banner reiterates that VenFlo v1 uses a deterministic,
rule-based engine rather than machine learning for explainability.

![](media/image36.jpg){width="6.0in" height="5.0in"}

Figure 26: **[Project Statistics & Reports Screen (Web)]{.underline}**

Project Statistics & Reports gives planners a historical view of how a
single project\'s floor plan has improved across saved versions.
Headline metrics (layout accuracy, safety compliance, and optimization)
are shown with their change since the initial version, alongside a
version-by-version comparison table summarizing what changed at each
save (e.g., \"widened dead-end corridor, added extinguisher near Zone
C\"). Planners can export the underlying data as CSV or generate a
formatted PDF report, supporting both internal review and external audit
submission.

![](media/image37.jpg){width="6.0in" height="5.0in"}Figure 27: **[Admin
Dashboard / System Command Center (Web)]{.underline}**

The System Command Center is the system admins landing page, surfacing
platform-wide health at a glance: active users and how many are online,
active fire-code rules, critical logs needing review, overall system
status, uptime, API latency, and queued jobs. A \"Jump to a Module\"
section links directly into System Logs, Manage Accounts, Fire Code
Rules, and Display Management, each annotated with a live count of
pending items, while a Recent Critical Logs table lists the most urgent
events for immediate triage.

![](media/image38.jpg){width="6.0in" height="5.0in"}Figure 28: **[System
Logs Screen (Web)]{.underline}**

System Logs is the full audit trail of administrative and system-level
activity across VenFlo. System admin can filter by severity
(Critical/Warning/Info), module (Auth Service, Manage Accounts, Fire
Code Module, Display Management), and date range, or use saved filters
like \"Failed Logins\" or \"Critical Only.\" Each entry records a
timestamp, event description, severity, responsible user, and IP
address, with a detail view available per log. This screen supports both
security monitoring and regulatory accountability, since actions
affecting live fire-code rules and user access must be traceable.

![](media/image39.jpg){width="6.0in" height="5.0in"}Figure 29: **[Manage
Accounts Screen (Web)]{.underline}**

Manage Accounts is the system admins control surface for platform-wide
user access. It lists every account with role, status (active, flagged,
or blocked), and last-active time and supports bulk actions---block,
unblock, or reassign role---across multiple selected accounts. Flagged
entries surface the reason for review (e.g., repeated failed 2FA
attempts, login from an unrecognized location), and a \"New Account\"
flow lets admins provision accounts directly with a temporary password.
This screen gives system admin the ability to respond quickly to
suspicious activity without needing database-level access.

![](media/image40.jpg){width="6.0in" height="5.0in"}Figure 30: **[Fire
Code Rules Management Screen (Web)]{.underline}**

Fire Code Rules Management is where system admin configure the
occupancy, clearance, and egress thresholds enforced across every live
project --- the parameters that power the planner-facing Constraint
Analysis and Simulation & Compliance Engine screens. Changes to values
like Exit Clearance Minimum, Aisle Width Minimum, or Occupant Load
Factor stage in a review area showing an old-vs-new diff before they can
be committed, and a committed change automatically re-validates every
live project against the new ruleset. Version history and rollback are
available, reflecting the fact that this screen edits safety-critical,
system-wide parameters rather than a single project.

![](media/image41.jpg){width="6.0in" height="5.125in"}Figure 31:
**[Display Management Screen (Web)]{.underline}**

Display Management controls the shared library of furniture, structures,
and signage assets available to planners in the Layout Editor as well as
the pre-built venue-type templates they choose from when starting a new
project. Each asset entry lists its category, dimensions, and how many
venue types currently use it, with edit/delete actions; venue types
similarly list their included asset count and last-modified date, with
duplicate/edit/delete actions. This screen is the administrative backend
for the content planners to see in the Layout Editor\'s asset panel and
\"Create New Project\" venue-type picker.

![](media/image42.jpg){width="6.0in" height="6.138888888888889in"}Figure
32: **[Admin Settings / Configuration Suite (Web)]{.underline}**

Admin Settings is a system-wide configuration suite covering defaults,
engine health, and safeguards that apply across every planner and admin
session---not just one system admins personal preferences. It sets
platform defaults (measurement units, time zone, export format, session
timeout), toggles system-wide behaviors like maintenance-mode banners
and constraint-violation email alerts, and reports the health of each
rule category in the compliance engine (Fire Code Constraint Rules,
Capacity & Occupancy Rules, Egress Path Simulation Rules, Signage &
Display Placement Rules). A Security & Access section lets admins
enforce mandatory 2FA and IP allowlisting for all system admin accounts.

![](media/image43.jpg){width="6.0in" height="5.013888888888889in"}Figure
33: **[Admin Profile Screen (Web)]{.underline}**

Admin Profile holds the individual system admins personal account
details, deliberately separated from the system-wide configuration in
Admin Settings. It includes profile fields (name, email) and a
password-change flow that requires the current password and
automatically signs out all other active sessions once a new password is
set, alongside read-only account metadata (creation date, last login,
two-factor status). This separation ensures that changing one\'s own
login credentials is a distinct, lower-risk action from editing
platform-wide fire code rules or user access.

![](media/image44.jpg){width="3.04374343832021in"
height="6.807292213473316in"}

Figure 34: **[Landing Screen (Mobile)]{.underline}**

The mobile landing screen mirrors the web platform\'s value proposition
in a compact, scrollable format for prospective users on a phone: a hero
introduction to VenFlo\'s spatial optimization and compliance-checking
capability, a four-step workflow summary, a trust card citing RA 9514
and NFPA 101, and a Flow Analytics heatmap preview. Primary and
secondary buttons route to the mobile login/register screen, making this
the mobile entry point for new users evaluating the platform.

![](media/image45.jpg){width="3.15625in" height="7.037722003499563in"}

Figure 35: **[Login Screen (Mobile)]{.underline}**

The mobile login screen authenticates planners on their phones, accessed
via the \"Log In\" tab of the combined login/register interface.
Alongside the standard email/password fields, \"Remember Me,\" and a
\"Forgot password?\" link, it offers Face ID as a biometric alternative
to typing a password. It is the mobile equivalent of the web login
screen, letting planners access their existing projects on the go.

![](media/image46.jpg){width="3.088542213473316in"
height="6.969538495188101in"}

Figure 36: **[Register Screen (Mobile)]{.underline}**

The mobile register screen onboards new planners on their phones,
accessed via the \"Register\" tab of the combined login/register
interface. It collects full name, organization, email, and a confirmed
password, with a Terms-of-Service acknowledgment required before the
account is created and a \"Log In\" link for users who already have an
account. This mirrors the web register screen\'s fields in a
single-column, touch-friendly layout.

![](media/image47.jpg){width="3.0833333333333335in"
height="7.009378827646544in"}

Figure 37: **[Forgot Password Screen (Mobile)]{.underline}**

The Forgot Password screen lets a planner recover account access from
their phone by entering the email on file and requesting a reset link.
On submission, it transitions into a confirmation state showing the
destination email and a 30-minute expiry window, with a \"Resend Email\"
option under a cooldown. This screen exists as a lightweight,
self-service recovery path so a locked-out planner isn\'t dependent on
web access to regain entry.

![](media/image48.jpg){width="2.9281299212598424in"
height="6.578125546806649in"}

Figure 38: **[Dashboard / Project List Screen (Mobile)]{.underline}**

The mobile dashboard combines the web dashboard and project list into a
single condensed view suited to quick, on-the-go checks. It greets the
planner by name and shows portfolio-wide counts (create project, active
projects, critical issues, needs review, and compliant); a filterable
list of projects by status; and per-project cards showing venue,
capacity, and compliance flag. An offline indicator shows when data is
from a last sync rather than live, reflecting that mobile is a viewing
and light-annotation surface rather than a full editing environment.

![](media/image49.png){width="2.475214348206474in"
height="5.558814523184602in"}

Figure 39: **[New Project --- AI Capture / Manual Setup Modal
Screen(Mobile)]{.underline}**

This bottom sheet is the entry point into project creation from the
mobile dashboard, triggered by the \"Create New Project\" button on the
welcome banner. Rather than dropping the planner straight into a blank
canvas, it presents two setup paths side by side: an AI-assisted option
that walks them through photographing the four corners of a venue so
VenFlo can estimate the room outline and generate a starting layout, and
a manual option for planners who prefer to build the floor plan
themselves from an empty canvas. The AI path is marked \"Recommended\"
to nudge less experienced users toward the faster, guided setup, while
still preserving manual control for planners with precise existing floor
plans. Presenting this choice as a lightweight sheet --- rather than a
full-screen interstitial --- keeps the decision quick and reversible,
consistent with mobile\'s role as a fast, on-the-go complement to the
full desktop editing environment.

![](media/image50.png){width="2.5002165354330708in"
height="5.558814523184602in"}

Figure 40: **[Capture/Upload Venue Corner Images Screen
(Mobile)]{.underline}**

This screen is step 2 of the AI-assisted setup flow, guiding the planner
to photograph all four corners of the venue (Front-Left, Front-Right,
Back-Right, Back-Left) so VenFlo can estimate the room outline and
dimensions. A progress tracker orients the user within the three-step
setup sequence, an info banner clarifies that the generated layout is
only an estimate and can be adjusted manually afterward, and a capture
guide reinforces the recommended shooting order for the most accurate
reconstruction. The primary \"Generate 2D Layout\" action stays disabled
until all four corners are captured, with a live counter (0/4) tracking
progress, while a persistent \"Skip, start blank instead\" link lets the
planner abandon the AI path at any point and fall back to manual setup
without needing to back out of the flow.

![](media/image51.jpg){width="2.451832895888014in"
height="5.576649168853893in"}

Figure 41: **[Camera Capture Screen (Mobile)]{.underline}**

This full-screen camera view opens when the planner taps a corner tile
on the Capture Your Space screen, showing a live viewfinder with
corner-bracket guides to help frame the shot. The header tracks progress
(\"Corner 1 of 4\"), while on-screen instructions tell the planner to
stand at the entrance and photograph each corner in turn, filling the
frame with where the wall meets the floor. A shutter button lets them
capture the photo, with options to import from the gallery or retake,
and a tip reminds them to keep the phone level for the sharpest scan
across all four corners.

![](media/image52.png){width="2.475214348206474in"
height="5.642155511811024in"}

Figure 42: **[Generating Layout --- Processing State Screen
(Mobile)]{.underline}**

This screen appears after all four corner photos are captured, showing
VenFlo processing the images into a room layout. A spinning loader and
status line (\"Generating Your Layout\...\") reassure the planner that
the app is actively working, while a four-step checklist --- Analyzing
corner photos, Detecting wall boundaries, Estimating room dimensions,
and Preparing your canvas --- breaks the process into legible stages
with completed, in-progress, and pending states clearly differentiated.
This staged feedback keeps the wait from feeling like a black box,
giving the planner a sense of what the AI is doing before the generated
layout is handed off for review.

![](media/image53.png){width="2.4668799212598427in"
height="5.59215113735783in"}

Figure 43: **[Generated Venue Canvas Screen (Mobile)]{.underline}**

On this screen, the planner lands on the generated room outline right
after AI capture completes, with the \"Layout ready\" status confirming
the process has finished. They can view the room outline on the canvas,
tapping the Chat or Assets tabs at the top to switch between viewing the
space and adding items to it, and can pinch or use the +/- controls to
zoom in and out. Since the room is empty, a hint prompts them to use the
Chat tab to tell VenFlo what to add. If the outline looks wrong, they
can tap \"Regenerate from same photos\" to re-run detection without
recapturing the corners. Once ready, they tap \"Open Editor\" to make
manual adjustments, or \"Continue to Review\" to move forward with the
layout as-is.

![](media/image54.png){width="2.7958508311461068in"
height="6.184760498687664in"}

Figure 44: **[Review & Confirm --- Project Summary Screen
(Mobile)]{.underline}**

On this screen, the planner reviews the AI-generated layout before
saving it as a project. The Venue Summary card displays the estimated
dimensions, area, and room shape generated from the uploaded corner
photos, while the Placed Assets section lists the items added through
the AI assistant in the previous step. If changes are needed, the
planner can tap Back to Layout to regenerate or modify the layout.
Selecting Continue to Layout Editor opens the mobile editor for manual
adjustments before creating the project. Once everything is
satisfactory, tapping Confirm & Create Project saves the project, while
the information banner reminds the planner that the layout, asset
placement, and compliance checks can still be edited later within the
Layout Editor.

![](media/image55.jpg){width="2.825974409448819in"
height="6.338542213473316in"}

Figure 45: **[Floor Plan Viewer Screen (Mobile)]{.underline}**

The Floor Plan Viewer lets a planner inspect a frozen simulation
snapshot---including its heatmap overlay---while physically walking the
venue. Pinch-to-zoom and tap-to-inspect let them drill into a specific
marker (e.g., peak crowd count, distance to nearest exit, or the exact
rule reference) without needing a laptop on site. Because mobile is
read-only for layout data, any on-site issue the planner spots is
captured through \"Flag Issue,\" which drops a pin and optional photo
that syncs back to the Layout Editor on the web for
resolution---dimension and asset editing remain a web-only capability.

![](media/image56.jpg){width="3.528940288713911in"
height="7.119792213473316in"}

Figure 46: **[Compliance Report Viewing (Mobile)]{.underline}**

This screen presents a project\'s compliance report in a mobile-friendly
format: an overall score, a breakdown of Critical, Moderate, and Passed
checks, and a scrollable list of individual violations with severity,
description, and the specific code section violated. A share sheet lets
the planner export or send the audit summary PDF directly from their
phone---for example, handing it to a fire inspector on site---without
needing to return to a desktop.

![](media/image57.jpg){width="3.0792443132108485in"
height="6.807292213473316in"}

Figure 47: **[Notifications Screen (Mobile)]{.underline}**

Mobile Notifications mirrors the web Notifications screen in a tabbed
(All/Critical/Compliance/Sync), scrollable feed grouped by day. Each
entry --- a critical violation, a sync conflict, a compliance score
improvement, or a floor-plan update --- is tappable to open the relevant
project or settings screen, with unread items visually marked and a
\"Mark all read\" action. This keeps planners aware of urgent compliance
and sync events even when they\'re away from their desk.

![](media/image58.jpg){width="2.8588746719160105in"
height="6.848958880139983in"}

Figure 48: **[Offline Blueprint Sync (Mobile)]{.underline}**

Offline Blueprint Sync manages blueprints cached locally for use without
an internet connection, showing each one\'s sync state (Synced, Pending
Sync, or Conflict) and size. When the same project has been edited both
offline on mobile and online on the web, this screen surfaces a
side-by-side conflict resolution flow---showing what changed in each
version and who made it---so the planner explicitly chooses which
version to keep rather than having either version silently overwritten.

![](media/image59.jpg){width="2.9734142607174103in"
height="6.640625546806649in"}

Figure 49: **[Regulations Screen (Mobile)]{.underline}**

The mobile regulations screen gives planners quick, searchable access to
the RA 9514 and NFPA 101 rules VenFlo enforces, filterable by category
(Building Design, Fire Systems, Clearance) and by rules they\'ve pinned
for quick reference. Each rule states its requirement,
mandatory/best-practice classification, and code citation, with a
detailed view giving the full classification and applicable capacity
rule. Full editing of the underlying validation rules remains a
web-only, system admin capability; this screen is reference-only for
planners in the field.

![](media/image60.jpg){width="2.944006999125109in"
height="6.692708880139983in"}

Figure 50: **[Account Settings Screen (Mobile)]{.underline}**

The mobile account settings screen lets a planner manage their profile
and security from their phone: name/email fields, a change-password
flow, a two-factor authentication toggle, and a \"Revoke All Sessions\"
option for suspected unauthorized access. An Alerts & Data section links
to push notification preferences and offline blueprint sync status. This
mirrors the web account settings screen\'s scope, giving planners the
same account-security control regardless of which device they\'re using.

**Storyboard**

The storyboard is a powerful tool that summarizes the flow of the user
experience in order. It provides a visual representation of the logical
flow of the system to identify potential problems and ensure your app or
website functions as intended.

![](media/image61.jpg){width="6.0in" height="4.722222222222222in"}

Figure 51: **[Event Planner Storyboard (Web - Free Tier)]{.underline}**

This storyboard illustrates the \"Drafting-Only\" workflow for users
utilizing VenFlo's standard features. The sequence begins at the Public
Landing Page, where the user selects the Free version. After
Registration and Login, the user is granted access to the Overview
Dashboard, where they can view a summary of their activity, though
historical optimization trends and advanced analytics charts are locked.
The user is restricted to a maximum of two (2) active floor plan
projects. When moving to the Start a New Project Modal, the user cannot
access the AI Venue Capture feature; they are forced to select Manual
Setup, which opens a blank Layout Editor.

In the editor, the user can access the Standard Asset Library (basic
furniture) but is denied access to the Pro Asset Library (specialized
exhibition and fire-safety equipment). The user manually draws the venue
walls and positions assets. During the Constraint Analysis phase, the
user can trigger the Real-Time Auditor, which places red pins on the
canvas to identify RA 9514 violations. However, the user cannot use the
\"AI Auto-Fix\" button and must manually reposition every flagged item.
While the user can search the Fire Code References, they are completely
blocked from the Simulation and Flow Analytics modules; they cannot run
crowd movement trials or view 2D density heatmaps. Finally, while they
can view their safety score on-screen, the Export BFP-Compliant Audit
button is disabled, preventing them from downloading the legal
documentation required for actual permit submissions.

![](media/image62.jpg){width="6.0in" height="5.458333333333333in"}

Figure 52: **[Event Planner Storyboard (Web - Premium
Tier)]{.underline}**

This storyboard details the \"Professional Engineering\" workflow for
Premium subscribers. The journey begins with a secure login that grants
unlimited project storage and access to the System Command Center (if
the user is an Admin). At the Start a New Project Modal, the user has
full access to the AI --- Capture Venue Photos feature, allowing them to
upload site images. The sequence follows the AI Generation Flow, where
the system automatically calculates room geometry. Once the outline is
ready, the user opens the Generate Layout with Chat Assistant page.
Here, they can input natural language commands to have the Heuristic
Solver automatically arrange hundreds of assets from the Pro Asset
Library according to strict RA 9514 clearances.

The workflow then moves into high-fidelity analysis. Unlike free users,
Premium users have full access to the Simulation module, where they can
configure attendee spawn points and run Agent-Based Modeling (ABM) to
watch live crowd movement. This leads to the Flow Analytics page, where
the user can toggle 2D Density Heatmaps and view calculated RSET vs.
ASET evacuation data. If bottlenecks are found, the user uses the AI
Auto-Fix solver to resolve all spatial violations with one click. The
sequence concludes at the Project Statistics & Reports page, where the
user analyzes version history before utilizing the most critical
feature: the Export BFP-Compliant Audit. This generates a
high-resolution, multi-page PDF/DXF report containing technical
blueprints and legal citations for immediate submission to the Bureau of
Fire Protection.

![](media/image63.jpg){width="4.4691229221347335in"
height="6.958914041994751in"}

Figure 53: **[Event Planner Storyboard (Mobile - Free
Tier)]{.underline}**

The Mobile Free Tier storyboard illustrates a \"Portable Reference\"
workflow. The sequence begins at the Mobile Landing Page, followed by a
standard login. On the Mobile Dashboard, the user can see their two
allowed projects but notices that Offline Mode is unavailable, requiring
a constant internet connection to view data. When the user attempts to
create a New Project, the Camera Capture and AI Scanning features are
strictly locked. The app provides an info-tip directing the user back to
the web application to perform a manual setup.

The user primarily uses the Floor Plan Viewer while walking through the
physical venue. In this tier, the viewer is Read-Only; the user can
pinch and zoom to see their manual design, but they cannot interact with
markers, toggle heatmaps, or view simulation data. The Mobile Compliance
Report allows the user to see their safety score (e.g., 85%) and a list
of violations, but they cannot share, email, or export the report.
Furthermore, the user cannot use the \"Flag Issue\" feature to report
on-site obstructions. This storyboard ends with the user accessing the
Mobile Regulations tab to search for fire code rules, serving as a basic
digital handbook without any interactive field-to-office
synchronization.

![](media/image64.jpg){width="6.0in" height="6.375in"}

Figure 54: **[Event Planner Storyboard (Mobile - Premium
Tier)]{.underline}**

This storyboard highlights the \"Advanced Field Utility\" workflow for
professional users on-site. The sequence begins with biometric login,
leading to a dashboard where Offline Blueprint Sync is fully enabled,
allowing the user to work in convention halls without Wi-Fi. The user
immediately enters the AI Venue Capture flow. Following the Capture
Guide, they use the Camera Capture interface to shoot the venue\'s four
corners. They monitor the Generating Layout screen as the AI identifies
walls and doors in real time. After the Review & Confirm screen, the
newly scanned digital twin is saved to the cloud.

The sequence continues as the user walks the floor using the Interactive
Floor Plan Viewer. They can overlay 2D Density Heatmaps on the map to
visualize where crowds will cluster in the actual physical space. A
major inclusion in this tier is the Flag On-Site Issue action: the user
spots a physical pillar not in the plan, takes a photo, drops a pin at
the exact coordinate, and syncs it to the web editor for the office team
to adjust. Finally, the user meets with a fire safety inspector and
opens the Mobile Compliance Report. Because they have full access, they
use the Share Sheet to immediately export and send the official BFP
Audit PDF via email or messaging. This completes the workflow by turning
the mobile device into a powerful tool for on-the-spot legal
certification and field-to-office collaboration.

![](media/image65.png){width="6.0in" height="5.427083333333333in"}

Figure 55: **[System Admin Storyboard (Web)]{.underline}**

Figure 55 illustrates the storyboard for VenFlo\'s system admin user
workflow. The journey begins at the public web landing page, from which
a system admin navigates to the restricted admin login screen. Unlike
the planner-facing login, this screen enforces a mandatory two-step
process: after entering an system admin email and password, the admin
must also verify their identity with a one-time code sent to a
registered device before being granted access, reinforcing that every
session entering this environment is authenticated and logged.

Once authenticated, the system admin lands on the System Command Center,
a central hub summarizing platform-wide health---active users, active
fire code rules, critical logs needing review, system uptime, API
latency, and queued jobs---alongside a \"Jump to a Module\" panel and a
table of the most recent critical events. From this hub, the system
admin can branch out to any of VenFlo\'s core administrative modules.
System Logs provides the full, filterable audit trail of administrative
and system-level activity, including failed logins, rule overrides, and
account changes, each traceable to a user, timestamp, and IP address.
Manage Accounts lets the system admin review flagged activity --- such
as repeated failed two-factor attempts or logins from unrecognized
locations --- and take bulk action to block, unblock, or reassign the
role of any account across the platform.

The storyboard continues into Fire Code Rules Management, where the
system admin configures the occupancy, clearance, and egress thresholds
enforced across every live project, staging each change in a review area
that shows an old-versus-new diff before it can be committed and
propagated. From there, the flow proceeds to display management, where
the system admin maintains the shared library of furniture, structures,
and signage assets, as well as the pre-built venue-type templates
planners choose from when starting a new project. Separately, the
Command Center also branches into Admin Settings, a configuration suite
covering system-wide defaults, rule-engine health diagnostics, and
security policies such as mandatory two-factor authentication and IP
allowlisting for all system admin; from Admin Settings, the system admin
can proceed to their own Admin Profile to update personal account
details or change their password, a deliberately separate, lower-risk
action from editing platform-wide rules.

Through this sequence, VenFlo\'s administrative web application gives
the system admin full oversight of the platform\'s safety-critical
configuration---user access, fire code parameters, shared content, and
system health---with every action logged and every irreversible change
gated behind explicit confirmation.

**Database Design**

This section refers to the process of creating a detailed data structure
for storing, managing, and organizing data in a database management
system (DBMS). It involves designing the layout, relationships, and
rules that govern how data is stored and accessed within the database.

![](media/image66.png){width="6.0in" height="5.291666666666667in"}Figure
56: **[Entity Relationship Diagram]{.underline}**

Figure 56 presents the Entity Relationship Diagram (ERD) of the
\"VenFlo\" platform, illustrating the structural relationships between
its primary entities, designed to support event floor planning,
fire-safety compliance validation, and crowd-flow simulation.

At the heart of the system lies the User entity, which stores crucial
account details such as name, email, password, and user type (Planner or
Admin). Planners interact with the platform by creating projects, which
are captured in the project entity, containing metadata like venue type,
event date, safety score, and optimization score.

Additionally, each Project may be associated with a VenueCapture record,
representing the outcome of the four-corner photo capture process. A
VenueCapture is composed of four individual CapturePhoto entries, each
corresponding to one corner of the venue, allowing the system to track
per-photo confidence alongside the final reconciled room geometry.

The Project entity is directly linked to the AssetPlacement entity,
which records the exact coordinates, rotation, and asset type placed
within each layout. AssetPlacements reference items from the Asset
entity, which stores furniture, booth, and stage definitions managed by
admins.

The FireCodeRule entity stores versioned RA 9514 compliance thresholds
maintained by admins. These rules are directly linked to the
ComplianceViolation entity, which logs each instance where a layout
breaches a specific rule, including its location and description.

Simulation runs are created when planners execute a crowd-movement
simulation for a project. These runs are tracked in the SimulationRun
entity, which stores the event phase, zone distribution, and spawn point
configuration. The FlowAnalyticsReport entity records the resulting
heatmap and summary statistics, including average time to zone and peak
crowd count, confirming the outcome of each simulation run.

The Notification entity plays a crucial role in keeping users informed
of key events such as compliance violations, threshold breaches, and
regulatory updates. Each notification is connected to a specific user
and is timestamped for easy tracking.

The SharedLink entity enables secure, view-only sharing of project
blueprints through unique encrypted links or QR codes. It belongs to a
Project and can optionally reference a FlowAnalyticsReport, allowing
stakeholders and inspectors to view a specific simulation snapshot
without a VenFlo account. Security is provided through optional passcode
protection and an active status that allows shared links to be revoked
without deleting records.

This ERD emphasizes the modular and interconnected nature of the VenFlo
platform, where projects, assets, compliance rules, and simulations are
closely integrated. This structure ensures efficient management and
traceability of all activities across the platform, enhancing the user
experience and ensuring safety compliance in event planning services.

**Data Dictionary**

This section presents the data dictionary for the \"VenFlo\" application
that documents all the data elements used within the system, providing
detailed descriptions of each element, its attributes, and other
relevant information.

Table 7

USER

  ---------------- ------------ -------------- ------------ -----------------
  **Column Name**     **Data    **Field Size**   **Null**    **Description**
                      Type**                                

    User_ID (PK)       INT            \-         NOT NULL    Primary key, a
                                                            unique identifier
                                                              for the user

   User_FirstName    VARCHAR         100         NOT NULL     User\'s first
                                                                  name

   User_LastName     VARCHAR         100         NOT NULL   User\'s last name

     User_Email      VARCHAR         150         NOT NULL     User\'s email
                                                                 address

   User_Password     VARCHAR         255         NOT NULL    Hashed password
                                                               credential

     User_Type         ENUM           \-         NOT NULL     User\'s role
                                                            (Planner, Admin)

    User_Status      VARCHAR          50         NOT NULL    Account status
                                                            (active, blocked)

   User_CreatedAt   TIMESTAMP         \-         NOT NULL     Timestamp of
                                                            account creation
  ---------------- ------------ -------------- ------------ -----------------

Table 7 outlines the structure of the User table, which stores account
information for both Event Planners and Admins. The User_Type field
distinguishes role-based access, while User_2FA_Enabled reflects the
mandatory two-factor step required for Admin accounts. The User_ID field
serves as the primary key, uniquely identifying each user.

Table 8

PROJECT

  ------------------------ ------------ -------------- ------------ -----------------
      **Column Name**         **Data    **Field Size**   **Null**    **Description**
                              Type**                                

        Proj_ID (PK)           INT            \-         NOT NULL   Unique identifier
                                                                     for the project

       Owner_ID (FK)           INT            \-         NOT NULL     Refers to the
                                                                     User (Planner)
                                                                      who owns this
                                                                         project

         Proj_Name           VARCHAR         150         NOT NULL   Name of the event
                                                                         project

       Proj_VenueType        VARCHAR         100         NOT NULL     Type of venue
                                                                    selected (baquet,
                                                                    exhibition, etc.)

       Proj_EventDate          DATE           \-           YES      Schedule the date
                                                                      of the event

        Proj_Status            ENUM           \-         NOT NULL     Layout status
                                                                     (Safe, Warning,
                                                                       Violation)

      Proj_SafetyScore        FLOAT           \-           YES           Overall
                                                                       compliance
                                                                       percentage

   Proj_OptimizationScore     FLOAT           \-           YES           Layout
                                                                      optimization
                                                                       percentage

       Proj_CreatedAt       TIMESTAMP         \-         NOT NULL     Timestamp of
                                                                    project creation
  ------------------------ ------------ -------------- ------------ -----------------

Table 8 outlines the structure of the Project table, which stores the
core record for each event floor plan created within the \"VenFlo\"
system. Every Project is linked to the Planner who created it through
the Owner_ID foreign key, tying the record back to the User table.

Table 9

SHAREDLINK

  -------------------- ------------- -------------- ----------- ---------------
  Column Name          Data Type     Field Size     Null        Description

  Shrlk_ID (PK)        INT           \-             NOT NULL    Unique
                                                                identifier for
                                                                the shared link

  Proj_ID (FK)         INT           \-             NOT NULL    Project ID for
                                                                view-only
                                                                access.

  Far_ID (FK)          INT           \-             YES         Snapshot of
                                                                Flow Analytics
                                                                Report
                                                                (optional).

  Shrlk_Token          VARCHAR       64             NOT NULL    Token for
                                                                URL/QR code.

  Shrlk_PasscodeHash   VARCHAR       255            YES         Optional access
                                                                passcode.

  Shrlk_IsActive       BOOLEAN       \-             NOT NULL    Link validity
                                                                status.

  Shrlk_CreatedAt      TIMESTAMP     \-             NOT NULL    Generation
                                                                timestamp.
  -------------------- ------------- -------------- ----------- ---------------

Table 9 outlines the SharedLink table, which manages secure, view-only
project sharing via tokenized URLs and scannable QR codes for external
stakeholders. It supports hashed passcodes for restricted viewer
authorization. When linked to a specific FlowAnalyticsReport, the record
displays a frozen simulation snapshot rather than the planner\'s live,
editable canvas to ensure layout consistency during on-site inspections.

Table 10

ASSET

  --------------------- ------------ -------------- ------------ -----------------------
     **Column Name**       **Data    **Field Size**   **Null**       **Description**
                           Type**                                

      Asset_ID (PK)         INT            \-         NOT NULL    Unique identifier for
                                                                        the asset
                                                                  (furniture/structure)

       Asset_Name         VARCHAR         150         NOT NULL     Display name of the
                                                                          asset

     Asset_Category       VARCHAR         100         NOT NULL   Category (table, booth,
                                                                    stage, structure)

       Asset_Width        DECIMAL          \-         NOT NULL       Width in meters

      Asset_Length        DECIMAL          \-         NOT NULL      Length in meters

   Asset_BehaviorRules      TEXT           \-           YES       Interaction/proximity
                                                                  rules for the solver

    Asset_Constraints       TEXT           \-           YES          Safety-related
                                                                  placement constraints

   Asset_CreatedBy(FK)      INT            \-         NOT NULL   Refers to the Admin who
                                                                    created the asset
  --------------------- ------------ -------------- ------------ -----------------------

Table 10 defines the Asset table, which is managed by Admins through
Display Management and consumed by Planners in the Layout Editor. It
stores each asset\'s dimensions. The Asset_ID field is referenced by
every placed instance of that asset across all projects.

Table 11

ASSET PLACEMENT

  ----------------- ------------ -------------- ------------ -----------------
   **Column Name**     **Data    **Field Size**   **Null**    **Description**
                       Type**                                

    AsstP_ID (PK)       INT            \-         NOT NULL   Unique identifier
                                                              for the placed
                                                              asset instance

    Proj_ID (FK)        INT            \-         NOT NULL     Refers to the
                                                               project this
                                                             placement belongs
                                                                    to

    Asset_ID (FK)       INT            \-         NOT NULL     Refers to the
                                                             asset type being
                                                                  placed

       AsstP_X        DECIMAL          \-         NOT NULL    X-coordinate on
                                                                the canvas

       AsstP_Y        DECIMAL          \-         NOT NULL    Y-coordinate on
                                                                the canvas

   AsstP_Rotation       INT            \-           YES      Rotation angle in
                                                                  degrees

   AsstP_UpdatedAt   TIMESTAMP         \-         NOT NULL   Timestamp of last
                                                              position update
  ----------------- ------------ -------------- ------------ -----------------

Table 11 outlines the AssetPlacement table, which records the exact
coordinates, rotation, and project association of each individual asset
instance placed on a floor plan. This table is what the heuristic
constraint solver reads from and writes to when auto-arranging or
validating a layout.

Table 12

VENUE TYPE

  ---------------------- -------------- -------------- -------------- ------------------
     **Column Name**     **Data Type**  **Field Size**    **Null**     **Description**

      Vntyp_ID (PK)           INT             \-          NOT NULL    Unique identifier
                                                                        for the venue
                                                                           template

        Vntyp_Name          VARCHAR          150          NOT NULL    Name of the venue
                                                                           template

   Vntyp_StructuralData       TEXT            \-            YES            Encoded
                                                                       wall/column/door
                                                                         layout data

    Vntyp_MaxCapacity         INT             \-            YES        Maximum occupant
                                                                      capacity for this
                                                                          venue type

   Vntyp_CreatedBy (FK)       INT             \-          NOT NULL      Refers to the
                                                                      Admin who created
                                                                         the template
  ---------------------- -------------- -------------- -------------- ------------------

Table 12 describes the VenueType table, which stores reusable venue
floor-plan templates managed by Admins through Display Management.
Planners select from these templates when starting a new project, rather
than defining venue structure from scratch each time.

Table 13

VENUE CAPTURE

  --------------------------- -------------- -------------- -------------- -----------------
        **Column Name**       **Data Type**  **Field Size**    **Null**     **Description**

        Capture_ID (PK)            INT             \-          NOT NULL    Unique identifier
                                                                            for the capture
                                                                                session

         Proj_ID (FK)              INT             \-          NOT NULL      Refers to the
                                                                             project this
                                                                            capture belongs
                                                                                  to

        Capture_Method             ENUM            \-          NOT NULL     Capture method
                                                                              used (Snap,
                                                                                Upload)

   Capture_DefaultHeightUsed     DECIMAL           \-            YES          Venue-type
                                                                            default ceiling
                                                                           height applied as
                                                                            scale reference

   Capture_GeneratedPolygon        TEXT            \-            YES            Encoded
                                                                              coordinate
                                                                                polygon
                                                                           representing the
                                                                            estimated room
                                                                                outline

   Capture_OverallConfidence       ENUM            \-            YES        System-computed
                                                                           confidence level
                                                                            (High, Medium,
                                                                                 Low)

        Capture_Status             ENUM            \-          NOT NULL      Review status
                                                                           (Pending Review,
                                                                              Confirmed,
                                                                               Adjusted)

       Capture_CreatedAt        TIMESTAMP          \-          NOT NULL     Timestamp when
                                                                            the capture was
                                                                              generated.
  --------------------------- -------------- -------------- -------------- -----------------

Table 13 defines the VenueCapture table, which stores the outcome of a
planner\'s four corner photo capture session, distinct from the reusable
VenueType templates managed by Admins. It records the generated room
polygon, the confidence level of the estimate, and whether the planner
has reviewed and confirmed the layout before it becomes usable for
compliance validation.

Table 14

CAPTURED PHOTO

  ----------------------- ------------- ------------- ------------- -----------------
      **Column Name**     **Data Type**    **Field      **Null**     **Description**
                                           Size**                   

       Photo_ID (PK)           INT           \-         NOT NULL    Unique identifier
                                                                         for the
                                                                    individual corner
                                                                          photo

      Capture_ID (FK)          INT           150        NOT NULL      Refers to the
                                                                     capture session
                                                                       this photo
                                                                       belongs to

     Photo_CornerLabel        ENUM           \-         NOT NULL     Corner position
                                                                      (Front-Left,
                                                                      Front-Right,
                                                                       Back-Right,
                                                                       Back-Left)

         Photo_URL            TEXT           \-         NOT NULL       Path to the
                                                                     stored image in
                                                                      Cloud Storage

   Photo_ConfidenceScore      FLOAT          \-            YES      Confidence score
                                                                       of geometry
                                                                      detection for
                                                                       this photo

    Photo_ReferenceUsed      VARCHAR         100           YES       Reference basis
                                                                    applied (Default
                                                                     Ceiling Height,
                                                                     Detected Door,
                                                                          etc.)

     Photo_UploadedAt       TIMESTAMP        \-         NOT NULL      Timestamp the
                                                                        photo was
                                                                        uploaded.
  ----------------------- ------------- ------------- ------------- -----------------

Table 14 outlines the CapturePhoto table, which stores each of the four
individual corner photographs associated with a capture session, along
with the per-photo confidence score and reference basis used for scale
estimation. Low-confidence entries in this table drive the system\'s
prompt for the planner to retake a specific corner rather than the
entire sequence.

Table 15

FIRECODE RULE

  ------------------ -------------- -------------- -------------- -----------------
   **Column Name**   **Data Type**  **Field Size**    **Null**     **Description**

    Frcode_ID (PK)        INT             \-          NOT NULL    Unique identifier
                                                                       for the
                                                                   compliance rule

    Frcode_Metric       VARCHAR          100          NOT NULL     Metric governed
                                                                   (occupant load,
                                                                    aisle width,
                                                                        etc.)

     Frcode_Value       DECIMAL           \-          NOT NULL     Threshold value
                                                                   for the metric

    Frcode_Version        INT             \-          NOT NULL    Version number of
                                                                      this rule

   Frcode_UpdatedBy       INT             \-          NOT NULL      Refers to the
         (FK)                                                      Admin who last
                                                                  modified the rule

   Frcode_UpdatedAt    TIMESTAMP          \-          NOT NULL    Timestamp of last
                                                                     rule update
  ------------------ -------------- -------------- -------------- -----------------

Table 15 defines the FireCodeRule table, which stores the RA
9514-derived compliance thresholds Admins manage through Fire Code Rules
Management. Each rule change is versioned, supporting the rollback
capability described in the UI specification, and is the source of truth
that the Constraint Analytics engine validates layouts against.

Table 16

COMPLIANCE VIOLATION

  ------------------- ------------- ------------- ------------- -----------------
    **Column Name**   **Data Type**    **Field      **Null**     **Description**
                                       Size**                   

     Vltn_ID (PK)          INT           \-         NOT NULL    Unique identifier
                                                                for the violation
                                                                     record

     Proj_ID (FK)          INT           \-         NOT NULL      Refers to the
                                                                project where the
                                                                    violation
                                                                    occurred

    Frcode_ID (FK)         INT           \-            YES        Refers to the
                                                                  rule that was
                                                                    violated

        Vltn_X           DECIMAL         \-            YES       X-coordinate of
                                                                  the violation
                                                                     marker

        Vltn_Y           DECIMAL         \-         NOT NULL     Y-coordinate of
                                                                  the violation
                                                                     marker

   Vltn_Description       TEXT           \-         NOT NULL     Plain-language
                                                                 explanation of
                                                                  the violation

   Vltn_ResolvedFlag     BOOLEAN         \-         NOT NULL       Whether the
                                                                  violation has
                                                                  been resolved

    Vltn_DetectedAt     TIMESTAMP        \-         NOT NULL      Timestamp the
                                                                  violation was
                                                                     flagged
  ------------------- ------------- ------------- ------------- -----------------

Table 16 presents the ComplianceViolation table, which logs each
individual rule violation detected by the Real-Time Code Auditing
engine, including its location on the canvas and the specific rule
breached. This table feeds both the red-pin markers in Constraint
Analytics and the exportable audit PDF.

Table 17

SIMULATION RUN

  ---------------------- ------------- ------------- ------------- -----------------
     **Column Name**     **Data Type**    **Field      **Null**     **Description**
                                          Size**                   

       Sim_ID (PK)            INT           \-         NOT NULL    Unique identifier
                                                                        for the
                                                                    simulation run

       Proj_ID (FK)           INT           \-         NOT NULL      Refers to the
                                                                     project being
                                                                       simulated

      Sim_EventPhase        VARCHAR         100        NOT NULL    Event phase label
                                                                     (e.g., \"1:30
                                                                       Lunch\")

   Sim_ZoneDistribution      TEXT           \-         NOT NULL      Encoded zone
                                                                     distribution
                                                                      percentages

   Sim_SpeedMultiplier       FLOAT          \-         NOT NULL     Crowd movement
                                                                   speed multiplier

     Sim_SpawnPoints         TEXT           \-         NOT NULL      Encoded spawn
                                                                   point coordinates

        Sim_RunAt          TIMESTAMP        \-         NOT NULL      Timestamp the
                                                                    simulation was
                                                                       executed
  ---------------------- ------------- ------------- ------------- -----------------

Table 17 outlines the SimulationRun table, which stores the
configuration and metadata of each live crowd-movement simulation a
Planner executes, including the event phase, zone distribution, and
spawn point settings defined in the Simulation screen.

Table 18

FLOW ANALYTICS REPORT

  --------------------- ------------- ------------- ------------- -----------------
     **Column Name**    **Data Type**    **Field      **Null**     **Description**
                                         Size**                   

       Far_ID (PK)           INT           \-         NOT NULL    Unique identifier
                                                                  for the analytics
                                                                       report

       Sim_ID (FK)           INT           \-         NOT NULL      Refers to the
                                                                   simulation run
                                                                  that this report
                                                                     summarizes

     Far_HeatmapURL         TEXT           \-         NOT NULL       Path to the
                                                                  generated heatmap
                                                                     image/data

    Far_AvgTimeToZone       FLOAT          \-            YES       Average time to
                                                                    reach a zone
                                                                      (seconds)

    Far_MaxCrowdCount        INT           \-            YES      Peak crowd count
                                                                      recorded

   Far_NearestExitDist      FLOAT          \-            YES       Distance to the
                                                                    nearest exit

     Far_GeneratedAt      TIMESTAMP        \-         NOT NULL      Timestamp the
                                                                     report was
                                                                      generated
  --------------------- ------------- ------------- ------------- -----------------

Table 18 defines the FlowAnalyticsReport table, which stores the frozen,
post-run statistics and heatmap reference generated after a Simulation
completes. This is the record viewed in the Flow Analytics screen and
exported for reports or defense material.

Table 19

NOTIFICATION

  ----------------- ------------- ------------- ------------- -----------------
   **Column Name**  **Data Type**    **Field      **Null**     **Description**
                                     Size**                   

    Notif_ID (PK)        INT           \-         NOT NULL    Unique identifier
                                                                   for the
                                                                notification

    User_ID (FK)         INT           \-         NOT NULL      Refers to the
                                                               recipient user

     Notif_Type        VARCHAR         150        NOT NULL      Type (Spatial
                                                                 Violation,
                                                                 Compliance
                                                                 Threshold,
                                                                 Regulatory
                                                               Guidance, etc.)

   Notif_Severity       ENUM           \-         NOT NULL     Severity level
                                                                 (Critical,
                                                               Warning, Info)

    Notif_Message       TEXT           \-         NOT NULL      Notification
                                                                   content

   Notif_ReadFlag      BOOLEAN         \-         NOT NULL       Whether the
                                                              notification has
                                                                  been read

   Notif_CreatedAt    TIMESTAMP        \-         NOT NULL      Timestamp the
                                                              notification was
                                                                  generated
  ----------------- ------------- ------------- ------------- -----------------

Table 19 presents the Notification table, which stores system-generated
alerts delivered to Planners, covering spatial violations, compliance
threshold breaches, and regulatory guidance updates, mirrored across
both web and mobile.

Table 20

SYSTEM LOG

  ------------------ -------------- -------------- -------------- -----------------
   **Column Name**   **Data Type**  **Field Size**    **Null**     **Description**

    SysLog_ID (PK)        INT             \-          NOT NULL    Unique identifier
                                                                  for the log entry

     SysLog_Type        VARCHAR           \-          NOT NULL     Log type (info,
                                                                   warning, error,
                                                                      critical)

    SysLog_Message        TEXT            \-          NOT NULL       Log message
                                                                       content

  SysLog_Source (FK)      INT             \-            YES         Refers to the
                                                                  User/source that
                                                                  triggered the log

   SysLog_IPAddress     VARCHAR           \-            YES          IP address
                                                                   associated with
                                                                      the event

   SysLog_Timestamp    TIMESTAMP          \-            YES       Timestamp of the
                                                                    logged event
  ------------------ -------------- -------------- -------------- -----------------

Table 20 describes the SystemLog table, which records platform-wide
activity for Admin review through the System Logs screen, supporting
filtering by severity, type, and time, as well as CSV export for
external handoff.

Table 21

REPORT

  ------------------ -------------- -------------- -------------- -----------------
   **Column Name**   **Data Type**  **Field Size**    **Null**     **Description**

     Rprt_ID (PK)         INT             \-          NOT NULL    Unique identifier
                                                                  for the generated
                                                                       report

     Proj_ID (FK)         INT             \-          NOT NULL      Refers to the
                                                                     project the
                                                                    report covers

      Rprt_Type           ENUM            \-          NOT NULL       Report type
                                                                     (Compliance
                                                                     Audit, Flow
                                                                     Analytics,
                                                                       Project
                                                                     Statistics)

     Rprt_Format          ENUM            \-          NOT NULL      Export format
                                                                     (PDF, CSV)

     Rprt_FileURL         TEXT            \-          NOT NULL       Path to the
                                                                   generated file

   Rprt_GeneratedAt    TIMESTAMP          \-          NOT NULL      Timestamp the
                                                                     report was
                                                                      generated
  ------------------ -------------- -------------- -------------- -----------------

Table 21 outlines the Report table, which consolidates all exportable
outputs across the system, including BFP-compliant compliance audits,
Flow Analytics summaries, and Project Statistics reports, in either PDF
or CSV format depending on their use case.

**Network Design**

This section includes the planning and implementation of "VenFlo's"
computer network infrastructure. It involves evaluating, analyzing, and
sizing the network to ensure it meets the needs of the application and
its users. A well-structured network diagram representing the overall
network architecture serves as a roadmap for physically assembling the
network.

**Network Model**

A network model is a conceptual framework that describes the
architecture, components, and interactions within a computer network. It
outlines how different devices and services communicate with each other
to achieve seamless connectivity and efficient data transfer.

![](media/image67.jpg){width="6.0in" height="5.069444444444445in"}

Figure 57: **[Venflo Network Model]{.underline}**

The network model for \"VenFlo\" utilizes a cloud-centric architecture
designed to facilitate real-time spatial optimization and collaborative
event planning. The system consists of a cloud-hosted application
server, a dedicated AI heuristic optimization engine, and a database
containing venue geometries, physical asset specifications, and fire
safety regulatory codes. These core components are connected via a
high-speed ISP gateway, enabling secure and rapid data transfer over the
internet.

Event planners gain access to the platform through a separate ISP or
high-bandwidth cellular connections linked to the internet. This
distributed setup ensures efficient data flow between the client-side 2D
visualization interface and the backend processing modules. This
connectivity allows users to generate automated, safety-compliant floor
plans; perform real-time regulatory validation; and visualize predictive
density heatmaps, ensuring optimal safety and operational flow for
high-density mass gatherings.

**Network Topology**

This section presents a visual illustration of network topology, which
represents how devices and components are integrated into a computer
network. The topology diagram shows the different links between network
nodes and helps in understanding the data flow, addressing mechanism,
and protocols for efficient data transfer.

![](media/image68.jpg){width="5.029951881014873in"
height="5.838103674540682in"}

Figure 58: **[VenFlo Network Topology]{.underline}**

The network topology of the \"VenFlo\" platform centers around a
centralized database and spatial computing server hosted in the cloud,
ensuring efficient data storage and the high-speed transmission required
for real-time heuristic optimizations. Users access the platform through
two primary channels: via an ISP router for desktop-based web interfaces
used in designing complex layouts and running density simulations, and
through mobile or tablet devices using WiFi or cellular data for on-site
venue management and immediate safety inspections. This dual-access
setup provides both the computational power needed for AI-driven design
and the portable accessibility required for field-based compliance
verification across various locations. The utilization of cloud services
enhances system scalability and reliability, supporting the platform's
core functions such as automated asset placement, real-time fire safety
validation, and predictive crowd flow heatmapping in high-density event
environments.

**Development/Construction/Build Phase**

During the development phase, everything required to implement the
project is organized. Regulatory authorities have issued verification, a
timeline is developed, materials and tools are ordered, and instructions
are given.

**Technology Stack Diagram**

The table shown below is the technology stack diagram, which includes
the needed requirements and technology for the proposed system and is
categorized into four sections: mobile application, web development,
server, and future development

Table 22

TECHNOLOGY STACK

+:------------:+:------------:+:------------:+:-------------:+:------------:+
| MOBILE       | WEB          | SERVER/      | AI MODEL/     | FUTURE       |
| APPLICATION  | DEVELOPMENT  |              |               | DEVELOP-MENT |
|              |              | DATABASE     | ALGORITHMS    |              |
+--------------+--------------+--------------+---------------+--------------+
| - JavaScript | - CSS        | - PostgreSQL | - Heuristic   | - iOS        |
|              |              |              |   Constraint  |   Platform   |
| - React      | - Python     | - PostGIS    |   Solver      |              |
|   Native     |              |              |               | - COLMAP     |
|              | - JavaScript | - FastAPI    | - Social      |              |
| - Expo       |              |              |   Force Model | - ARKit /    |
|              | - React JS   | - Google     |   Engine      |   ARCore     |
| - Redux JS   |              |   Firebase   |               |              |
|              | - FastAPI    |              | - Space       |              |
|              |              | - Google     |   Syntax      |              |
|              | - Python     |   Firebase   |   Engine      |              |
|              |              |   Functions  |               |              |
|              | - Konva JS   |              | - RA 9514     |              |
|              |              | - Google     |   Regulatory  |              |
|              | - Redux JS   |   Cloud      |   Logic       |              |
|              |              |   Storage    |   Engine      |              |
|              | - Socket.io  |              |               |              |
|              |              |              | - OpenCV      |              |
|              |              |              |               |              |
|              |              |              | - Gemini API  |              |
+--------------+--------------+--------------+---------------+--------------+

\"VenFlo\", an AI-powered spatial optimization and regulatory compliance
platform for event floor planning, is built on a structured, scalable
technology stack tailored for high-density venue management. The web
application, which serves as the primary workspace for complex layout
generation, is built with React.js and leverages CSS and JavaScript to
create a responsive interface. To handle the mathematically intensive
interactive drafting workspace, Konva JS is utilized, allowing event
planners to manipulate 2D vector coordinates smoothly. Redux.js is used
to manage the application\'s shared state, while Socket.io enables
real-time synchronization during active canvas edits. For on-site
coordinators, the companion mobile application is developed using React
Native and the Expo framework, providing a seamless, cross-platform
interface tailored for rapid field inspections, guided venue photo
capture, and real-time safety alerts.

The core spatial intelligence and analytical functionalities are powered
by advanced computational algorithms running on a unified,
high-performance Python backend built on FastAPI. Consolidating all
server-side logic into a single Python-based framework --- rather than
maintaining separate Node.js and Python services --- eliminates
cross-service integration overhead and allows the system\'s
computational and AI components to be called directly within the same
API layer. A custom Heuristic Constraint Solver is utilized to
automatically calculate optimal asset placements based on venue
geometry, target capacity, and spatial boundaries. To predict crowd
dynamics and evaluate venue evacuation safety, the system features an
agent-based crowd simulation module utilizing a vector-based Social
Force Model (SFM). This module is empirically calibrated with localized
behavioral data from the Event Attendees Survey to simulate realistic
pedestrian routing and accurately predict structural bottlenecks,
ultimately calculating the Required Safe Egress Time (RSET).
Furthermore, a Space Syntax Engine is incorporated to evaluate
topological accessibility and pinpoint logistical bottlenecks.

For the four-corner venue capture feature applicable to simple,
single-room, rectangular venue layouts, the system employs a hybrid
computer vision approach. The Gemini API is used to classify and segment
captured photographs, identifying wall, door, and window regions through
distinct color-coded annotations. Additionally, Gemini serves as the
core intelligence engine for the system\'s interactive chat interface.
Operating under a strict system prompt, the AI references the generated
visual segmentation data to answer user queries, explain detected
architectural elements, and provide context-aware recommendations for
room modifications. OpenCV then extracts the precise geometric
boundaries of these classified regions, accounting for perspective
distortion, to reconstruct each wall\'s true shape. Since a photograph
alone contains no inherent real-world scale, the system anchors its
measurements to a planner-confirmed reference, a known-length object
indicated during capture, rather than relying on assumed or
automatically detected values, ensuring the resulting dimension
estimates are grounded in a verified measurement. All generated layouts
are presented to the planner for visual review and adjustment prior to
use in any compliance validation, reflecting the system\'s role as a
decision-support tool rather than an autonomous authority on spatial
measurement.

The backend infrastructure relies on PostgreSQL enhanced with the
PostGIS extension, providing robust, native database support for
handling spatial geometries, closed-polygon perimeters, and exact
coordinate mapping. Google Firebase and Google Firebase Functions are
integrated to handle secure user authentication, role-based session
control, and real-time push notifications. Additionally, Google Cloud
Storage supports the scalable hosting of generated venue templates,
captured venue photographs, and exported, scale-accurate blueprints.
Looking ahead, future development includes expanding native support for
the iOS Platform, integrating ARKit/ARCore for AR-assisted measurement
on compatible devices, exploring COLMAP-based 3D reconstruction for more
complex venue geometries.

**Software Specification**

This section presents the software that will be used, such as the
operating system, programming languages for both the front-end and
back-end of the application, platforms,s and database requirements that
will be used to develop the entire system of VenFlo. It is similar to
creating a blueprint or a set of instructions that researchers must
follow to develop the program correctly. Before the construction process
can commence, the researcher must create an accurate design that
includes the layout of the software specifications.

Table 23

SOFTWARE SPECIFICATIONS

  --------------------- -------------------------------------------------
  **Component**         **Specifications**

  **Operating System**  Windows, Android OS Version 5 and above

  **Text Editor/IDE**   Visual Studio Code

  **Programming         Python, JavaScript
  Language**            

  **Web Browser**       Microsoft Edge, Opera, Google Chrome

  **Mobile**            Android

  **Database**          Firebase, PostgreSQL

  **Framework**         ReactJS, Tailwind CSS, React Native, FastAPI
  --------------------- -------------------------------------------------

Table 23 outlines the software specifications for developing the
"VenFlo" platform. The researchers chose windows for compatibility with
a wide range of devices. Visual Studio is used as a text editor, and
Python, and JavaScript are the programming languages. Supported web
browsers include Microsoft Edge, Opera, and Google Chrome. The Mobile
platform specified is Android. Google Firebase and PostgreSQL serve as
the database, providing real-time data synchronization, hosting, and
database management. ReactJS is used for building the user interface,
and ExpressJS is implemented to handle robust API routing and middleware
integration. FastAPI for fast and high-performance backend. Tailwind CSS
is applied for responsive web design. Konva.js is applied for handling
canvas-based 2D graphics. These specifications ensure that the
application is developed using efficient tools and technologies to
support its core features and deliver a seamless user experience.

**Hardware Specification**

This section offers a comprehensive and detailed description of the
hardware's objectives, specifying the exact requirements and constraints
for each component essential to fulfill the specifications.

Table 24

HARDWARE SPECIFICATIONS

+:-----------------------------------:+:---------------------------------------------:+
| **PC**                                                                              |
+-------------------------------------+-----------------------------------------------+
| **CPU**                             | 64-bit support                                |
|                                     |                                               |
|                                     | 2.8 GHz or faster processor                   |
|                                     |                                               |
|                                     | Intel i7 12th Gen+ or AMD Ryzen 7 5000 series |
|                                     | or higher                                     |
+-------------------------------------+-----------------------------------------------+
| **Memory**                          | At least 16 GB RAM or above                   |
+-------------------------------------+-----------------------------------------------+
| **Storage**                         | 10 GB of available space or more              |
+-------------------------------------+-----------------------------------------------+
| **GPU**                             | Dedicated Graphics                            |
|                                     |                                               |
|                                     | NVIDIA GTX 1650 / AMD RX 5500 or higher       |
+-------------------------------------+-----------------------------------------------+
| **Mobile**                                                                          |
+-------------------------------------+-----------------------------------------------+
| **CPU**                             | Octa Core or more                             |
|                                     |                                               |
|                                     | 2.0 GHz or faster processor                   |
+-------------------------------------+-----------------------------------------------+
| **Memory**                          | 4 GB to 6 GB RAM or above                     |
+-------------------------------------+-----------------------------------------------+
| **Storage**                         | 6 GB of available space or more               |
+-------------------------------------+-----------------------------------------------+
| **Camera**                          | 12MP or higher                                |
+-------------------------------------+-----------------------------------------------+

Table 24 outlines the hardware specifications for \"VenFlo\", detailing
the minimum requirements for both personal computers (PCs) and Android
mobile devices to ensure smooth development and operation. For PC
development, the specifications include a CPU with 64-bit support and a
minimum clock speed of 2.8 GHz, such as Intel i7 12th generation or AMD
Ryzen 7 and above. A minimum of 16 GB RAM and at least 10 GB of
available storage are required, along with dedicated graphics like AMD
Graphics, or Nvidia Graphics. For Android smartphones, the requirements
include an octa-core processor with a minimum clock speed of 2.0 GHz, at
least 6 to 8 GB of RAM, and 8 GB of available storage. A camera with at
least 12MP resolution is also recommended to support image-based Floor
plan layouts. These specifications are intended to ensure optimal
performance and compatibility across both desktop and mobile platforms
for the \"VenFlo\" application.

**Program Specification**

The program specification outlines the expected goals of the system and
serves as a guideline for the development phase of the proposed system.
It divides the application's functionalities into modules, and team
members are assigned to work on these modules accordingly.

**List of Modules**

The modules and features required to run the \"Venflo\" application
efficiently are outlined in this section. Different programmers are
given the modules to build the different features.

Table 25.1

LIST OF MODULES

+:------------:+:-------------------------------:+:---------:+:---------:+
| **Programmer | **Modules**                     | **Program | **Admin** |
| / Process    |                                 | Planner** |           |
| Owner**      |                                 |           |           |
+--------------+---------------------------------+-----------+-----------+
| Mendez       | **Account & System Settings     |           |           |
|              | Management**                    |           |           |
+--------------+---------------------------------+-----------+-----------+
|              | 1.  Register Account            | \*        |           |
|              +---------------------------------+-----------+-----------+
|              | 2.  Login/Logout Account        | \*        | \*        |
|              +---------------------------------+-----------+-----------+
|              | 3.  Admin 2FA Verification      |           | \*        |
|              +---------------------------------+-----------+-----------+
|              | 4.  View/ Update Profile        | \*        | \*        |
+--------------+---------------------------------+-----------+-----------+

Table 25.2

LIST OF MODULES cont'd

+------------------------+---------------------------------+-----------+----------+
|                        | 5.  Change Password             | \*        | \*       |
|                        +---------------------------------+-----------+----------+
|                        | 6.  Manage Preferences          | \*        |          |
|                        +---------------------------------+-----------+----------+
|                        | 7.  Simulation & Compliance     | \*        |          |
|                        |     Engine Configuration        |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 8.  Manage User Accounts        |           | \*       |
|                        +---------------------------------+-----------+----------+
|                        | 9.  Admin Settings              |           | \*       |
+------------------------+---------------------------------+-----------+----------+
| No. of Points(*1 point per module per user*)             | 1         | 1        |
+------------------------+---------------------------------+-----------+----------+
| Malalay                | **Project & Layout Lifecycle    |           |          |
|                        | Management**                    |           |          |
+------------------------+---------------------------------+-----------+----------+
|                        | 1.  View Dashboard Overview     | \*        |          |
|                        +---------------------------------+-----------+----------+
|                        | 2.  Create Project (Custom,     | \*        |          |
|                        |     AI-Assisted, Snap-a-Photos) |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 3.  View, Filter, and Search    | \*        |          |
|                        |     Project List                |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 4.  View Project Statistics &   | \*        |          |
|                        |     Generate Report             |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 5.  View and Manage             | \*        |          |
|                        |     Notifications               |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 6.  View System Logs            |           | \*       |
+------------------------+---------------------------------+-----------+----------+
| No. of Points(*1 point per module per user*)             | 1         | 1        |
+------------------------+---------------------------------+-----------+----------+
| Flores                 | **Generative Layout Design      |           |          |
|                        | Canvas**                        |           |          |
+------------------------+---------------------------------+-----------+----------+
|                        | 1\. Select Venue Type/ Asset    | \*        |          |
|                        | Library                         |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 2\. Drag and Drop Asset         | \*        |          |
|                        | Placement                       |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 3\. Auto Arrange (Heuristic     | \*        |          |
|                        | Suggestion)                     |           |          |
+------------------------+---------------------------------+-----------+----------+

Table 25.3

LIST OF MODULES cont'd

+------------------------+---------------------------------+-----------+----------+
|                        | 4\. View/ Edit Asset Properties | \*        |          |
|                        +---------------------------------+-----------+----------+
|                        | 5\. View Floor Plan (Mobile,    | \*        |          |
|                        | view-only)                      |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 6\. Flag On-Site Issue          | \*        |          |
|                        +---------------------------------+-----------+----------+
|                        | 7\. Manage Assets               |           | \*       |
|                        +---------------------------------+-----------+----------+
|                        | 8\. Manage Venue Types          |           | \*       |
+------------------------+---------------------------------+-----------+----------+
| No. of Points(*1 point per module per user*)             | 1         | 1        |
+------------------------+---------------------------------+-----------+----------+
| Flores                 | **Constraint Analytics & Safety |           |          |
|                        | Verification**                  |           |          |
+------------------------+---------------------------------+-----------+----------+
|                        | 1\. Run Real-Time Compliance    | \*        |          |
|                        | Auditing                        |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 2\. View Violation Markers &    | \*        |          |
|                        | Explanations                    |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 3\. Query Compliance via NLP    | \*        |          |
|                        | Box                             |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 4\. Validate Path Clearances /  | \*        |          |
|                        | Trace Egress Distance           |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 5\. Export BFP-Compliant Audit  | \*        |          |
|                        | (PDF)                           |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 6\. View Compliance Report      | \*        |          |
|                        +---------------------------------+-----------+----------+
|                        | 7\. Edit Fire Code Rules/       |           | \*       |
|                        | Parameters                      |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 8\. Commit & Propagate Rule     |           | \*       |
|                        | Changes                         |           |          |
|                        +---------------------------------+-----------+----------+
|                        | 9\. Rollback Rule Version       |           | \*       |
+------------------------+---------------------------------+-----------+----------+
| No. of Points(*1 point per module per user*)             | 1         | 1        |
+------------------------+---------------------------------+-----------+----------+
| Flores                 | **Flow Analytics & Simulation** |           |          |
+------------------------+---------------------------------+-----------+----------+

Table 25.4

LIST OF MODULES cont'd

+------------------------+---------------------------------+-------------+-------------+
|                        | 1\. Run Live Simulation         | \*          |             |
|                        +---------------------------------+-------------+-------------+
|                        | 2\. View Flow Analytics Heatmap | \*          |             |
|                        | & Stats                         |             |             |
|                        +---------------------------------+-------------+-------------+
|                        | 3\. Export Flow Analytics       | \*          |             |
|                        | Report                          |             |             |
|                        +---------------------------------+-------------+-------------+
|                        | 4\. View Flow Analytics Heatmap | \*          |             |
|                        +---------------------------------+-------------+-------------+
|                        | 5\. Receive Push Notifications  | \*          |             |
|                        +---------------------------------+-------------+-------------+
|                        | 6\. Sync Offline Blueprint,     | \*          |             |
|                        | Data                            |             |             |
+------------------------+---------------------------------+-------------+-------------+
| No. of Points(*1 point per module per user*)             | 1           |             |
+------------------------+---------------------------------+-------------+-------------+
| Goco                   | **Regulatory Reference          |             |             |
|                        | Knowledge Base**                |             |             |
+------------------------+---------------------------------+-------------+-------------+
|                        | 1\. Search/ Filter Fire Code    | \*          |             |
|                        | References                      |             |             |
|                        +---------------------------------+-------------+-------------+
|                        | 2\. Pin/ Bookmark Codes         | \*          |             |
|                        +---------------------------------+-------------+-------------+
|                        | 3\. View Compliance Guidelines  | \*          |             |
|                        | & Acknowledge Updates           |             |             |
+------------------------+---------------------------------+-------------+-------------+
| No. of Points(*1 point per module per user*)             | 1           |             |
+----------------------------------------------------------+-------------+-------------+
| Total Number of Modules per user                         | 6           | 4           |
+----------------------------------------------------------+-------------+-------------+
| Total Number of Modules                                  | 10                        |
+----------------------------------------------------------+---------------------------+

**REFERENCES**

**Books**

Shneiderman, B. (2022). Human-centered AI. Oxford University Press.
https://doi.org/10.1093/oso/9780192845290.001.0001

Hillier, B., & Hanson, J. (1984). The social logic of space. Cambridge
University Press. https://doi.org/10.1017/CBO9780511597237

Newell, A., & Simon, H. A. (1972). Human problem solving. Prentice-Hall.

**Reports**

Sum, C. (2025). Exit configuration effects on evacuations at outdoor
mass gatherings: A simulation-based study on exit clustering and width
at Danish festivals (Master\'s thesis). Aalborg University.

Zhang, R. (2022). Intelligent code for automated code compliance
checking in construction \[Doctoral dissertation, University of Illinois
at Urbana-Champaign\]. IDEALS. https://hdl.handle.net/2142/115745

**Journals/Periodicals/Manuals**

Adrian, J., Schmutz, M., Teyssedre, C., Seyfried, A., & Sieben, A.
(2020). Crowds in front of bottlenecks at entrances from the perspective
of physics and social psychology. Journal of the Royal Society
Interface, 17(165), Article 20190871.
https://doi.org/10.1098/rsif.2019.0871

Al-Sadoon, N., Scherer, R., & Menzel, K. (2025). Dynamic building model
for interactive hazard and crowd evacuation simulations. Journal of
Information Technology in Construction (ITcon), 30, 1041-1058.

Bae, Y. S. (2025). Optimizing key evacuation features for safer egress
in complex buildings with underground connections: A simulation-based
approach to resilient and sustainable design. Sustainability, 17(8),
3731. https://doi.org/10.3390/su17083731

Bureau of Fire Protection. (2008). Revised implementing rules and
regulations of Republic Act No. 9514: The Fire Code of the Philippines
of 2008. Department of the Interior and Local Government.

Chang, K.-H., Cheng, C.-Y., Luo, J., Murata, S., Nourbakhsh, M., &
Tsuji, Y. (2021). Building-GAN: Graph-conditioned architectural
volumetric design generation. Proceedings of the IEEE/CVF International
Conference on Computer Vision (ICCV), 11936--11945.
https://doi.org/10.1109/ICCV48922.2021.01174

Haghani, M., & Ronchi, E. (2024). Revisiting the paper \"Simulating
dynamical features of escape panic\": What have we learnt since then?
Collective Dynamics, 9, Article 168.
https://doi.org/10.17815/CD.2024.168

Helbing, D., & Mukerji, P. (2012). Crowd disasters as systemic failures:
Analysis of the Love Parade disaster. EPJ Data Science, 1, Article 7.
https://doi.org/10.1140/epjds7

Helbing, D., & Molnár, P. (1995). Social force model for pedestrian
dynamics. Physical Review E, 51(5), 4282--4286.
https://doi.org/10.1103/PhysRevE.51.4282

System. arXiv.Org. https://arxiv.org/abs/2009.03934

Jain, A., Jyotibrat, B., Gogoi, A., Talukdar, R., Kushwaha, A., & Gill,
N. S. (2025). A state-of-art survey on generative AI techniques for
floor planning. Proceedings of the CHI 2025 Workshop on Generative AI
and HCI.

Kim, J., Maher, M. L., & Siddiqui, S. (2021). Collaborative ideation
partner: Design ideation in human-AI co-creativity. In Proceedings of
the International Conference on Computational Thinking and Design (pp.
47--54). SCItepress.

Li, Y., Zhang, J., & Yu, C. (2019). Intelligent multi-objective
optimization method for complex building layout based on pedestrian flow
organization. Proceedings of the 24th International Conference of the
Association for Computer-Aided Architectural Design Research in Asia
(CAADRIA), 1, 271-280.

Liao, Y., Das, M., Dao, T., Jung, P. C., & Leung, D. (2025). Creative
frontiers: The role of generative AI in transforming event and
exhibition design. IASDR 2025: Design Next.

Lügering, H., Üsten, E., & Sieben, A. (2022). Pushing and non-pushing
forward motion in crowds: A systematic psychological observation method
for rating individual behavior in pedestrian dynamics. Collective
Dynamics, 7, 1--16. https://doi.org/10.17815/CD.2022.138

Madhumitha, M., et al. (2026). Proactive crowd safety with agentic AI
and 3D spatial interface. Atlantis Press.

Madhumitha, S., Kumar, A., & Sharma, R. (2026). AI-powered spatial
optimization for smart building design. In Proceedings of the
International Conference on Artificial Intelligence and Secure Data
Analytics (ICAISDA) (pp. 45--52). Atlantis Press.

Mansouri, W., Alohali, M. A., Alqahtani, H., Alruwais, N., Alshammeri,
M., & Mahmud, A. (2025). Deep convolutional neural network-based
enhanced crowd density monitoring for intelligent urban planning in
smart cities. Scientific Reports, 15(1), 5759.

Nguyen, L. T. (2026). Limitations of indoor-only spatial planning tools
for event safety. Journal of Venue Safety and Design, 12(1), 45--53.

Sieben, A., & Postmes, T. (2025). Behavioural repertoires in moving
crowds: An observational approach. Royal Society Open Science, 12(2),
Article 241475. https://doi.org/10.1098/rsos.241475

Snohová, A., & Petr, K. (2024). Comparative study of SFPE and steering
modes in Pathfinder to optimize evacuation routes. Buildings, 14(8),
2361.

Sousa, et al. (2025). Saving lives with generative design and
agent-based modeling. CumInCAD.

Sudkhot, P., Wong, K. W., & Sombattheera, C. (2023). Collision avoidance
and path planning in crowd simulation. ICIC Express Letters, 17(1),
13--24.

Thompson, P. A., & Marchant, E. W. (1995a). A computer model for the
evacuation of large building populations. Fire Safety Journal, 24(2),
131--148. https://doi.org/10.1016/0379-7112(95)00020-T

Thompson, P. A., & Marchant, E. W. (1995b). Testing and application of
the computer model \'SIMULEX\'. Fire Safety Journal, 24(2), 149--166.
https://doi.org/10.1016/0379-7112(95)00020-T

Thunderhead Engineering. (2022). Pathfinder user manual (Version
2022-3).
https://support.thunderheadeng.com/docs/pathfinder/2022-3/user-manual/

Toprakli, A. Y., & Satır, M. S. (2025). Optimizing evacuation in densely
populated buildings: A simulation-based analysis of the Ordu Annex
Courthouse. Gazi University Journal of Science, 38(3), 1094--1125.

Üsten, E., Schumann, J., & Sieben, A. (2023). Exploring the dynamic
relationship between pushing behavior and crowd dynamics. Collective
Dynamics, 8, 1--29. https://doi.org/10.17815/CD.2023.143

Wang, S., & Pajarola, R. (2025). Eliminating rasterization: Direct
vector floor plan generation with DiffPlanner. IEEE Transactions on
Visualization and Computer Graphics, 31(10), 7906--7922.
https://doi.org/10.1109/TVCG.2025.3559682

Weber, R. E., Mueller, C., & Reinhart, C. (2022). Automated floorplan
generation in architectural design: A review of methods and
applications. Automation in Construction, 140, Article 104385.
https://doi.org/10.1016/j.autcon.2022.104385

Yakhou, N., Thompson, P., Siddiqui, A., Abualdenien, J., & Ronchi, E.
(2022). The integration of building information modelling and fire
evacuation models. Journal of Building Engineering, 105557.
https://doi.org/10.1016/j.jobe.2022.105557

Yasufuku, K. (2013). Visualization of crowd flow in a large-scale
facility using agent-based simulation. Proceedings of the 13th
International Conference on Construction Applications of Virtual
Reality.

**Online/Internet Sources**

Cvent. (2025, December 31). Spotlight: Two-way integration between Cvent
Event Registration and Event Diagramming. Cvent Product Blog.
https://release.cvent.com/eventmanagement/announcements/spotlight-two-way-integration-between-event-registration-and-diagramming

Cvent. (2026). Collaborative space management with Cvent Event
Diagramming (formerly Social Tables). Cvent Community Knowledge Base.
https://community.cvent.com/event-diagramming-basics

Li, Z., Li, S., Hinchcliffe, G., Maitless, N., & Birbilis, N. (2023).
Automated architectural space layout planning using a physics-inspired
generative design framework. arXiv preprint arXiv:2302.10035.

OrthoGraph. (2024). Digitalizing building surveys and operational BIM on
mobile and web. OrthoGraph Knowledge Center. https://www.orthograph.net

Paudel, A., Dhakal, R., & Bhattarai, S. (2024). Room classification on
floor plan graphs using graph neural networks. arXiv preprint
arXiv:2403.11401.

Philippine Information Agency. (2026, March 16). President Marcos
inaugurates PHP 1.5-billion Mactan Expo Center in Lapu-Lapu City \[Press
release\]. https://pia.gov.ph/news/2026/03/16/

Planner 5D. (2025). Transform your floor plan into 3D in minutes with
AI. Planner 5D Design Guides.
https://planner5d.com/blog/ai-floor-plan-converter

Planner 5D. (2026). Planner 5D: AI-powered room planner and interior
design platform. Google Play Store.
https://play.google.com/store/apps/details?id=com.planner5d.planner5d

Shen, et al. (2026). ArchSIBench: Benchmarking the architectural spatial
intelligence of vision-language models. arXiv preprint arXiv:2511.15722.

SunStar Cebu. (2023, June 15). Cebu MICE industry expansion drives venue
development. https://www.sunstar.com.ph/cebu/local-news/2023/06/15/

Wang, S., & Pajarola, R. (2026). Directly from alpha to omega:
Controllable end-to-end vector floor plan generation. arXiv preprint
arXiv:2510.21276.

**APPENDICES**

**APPENDIX A**

Transmittal Letter - Event Planner

![](media/image69.jpg){width="5.908333333333333in"
height="8.099305555555556in"}

**APPENDIX B**

Transmittal Letter - Event Attendees

![](media/image70.png){width="8.025in" height="5.968334426946631in"}

**APPENDIX C**

Transmittal Letter - Cebu City Fire Office

![](media/image71.png){width="5.933158355205599in"
height="7.704084645669291in"}

**APPENDIX D**

Transmittal Letter - Fire Safety Officials

![](media/image72.png){width="5.987420166229222in"
height="8.28935476815398in"}

**APPENDIX E**

Transmittal Letter - Dean of College of Computer Studies

![](media/image73.png){width="5.9455883639545055in"
height="8.043301618547682in"}

**APPENDIX F**

**Research Instrument**

Survey Questionnaire - Event Planner

1\. Before participating, please confirm your consent. Your responses
will remain anonymous and will be used for academic research purposes
only.

- I agree to participate and understand my data will be used
  confidentially.

- I do not agree to participate.

2\. Are you currently involved in the planning, design, or safety
management of events, exhibitions, or high-density facilities?

- Yes

- No

3\. Professional Role (Choose the one that best fits your experience)

- Event Organizer / Planner

- Venue Manager / Facility Operations

- Independent Coordinator (Weddings, Corporate, Private Events)

- Other (please specify: \_\_\_\_\_\_\_\_\_\_)

4\. Length of Experience in Event Planning or Facility Management

- Less than 1 year

- 1--3 years

- 4--6 years

- More than 6 years

5\. During the design phase, how frequently do you have to move assets
(tables, booths, etc.) to ensure the layout remains both functional and
safety-compliant?

- Continuously / Iteratively

- Several times per project

- Only once during initial planning

- Only when required by safety authorities

6\. Which primary tools do you currently rely on to draft floor plans
and confirm that they meet the technical requirements of the venue and
safety officials?

- Traditional CAD software (e.g., AutoCAD, SketchUp)

- Manual blueprints and hand-drawn diagrams

- Visual inspections and expert intuition

- None / No formal validation process

- Other: (please specify: \_\_\_\_\_\_\_\_\_\_)

7\. Have you ever managed an event where the physical layout resulted in
unplanned congestion or safety issues that were not visible on the
original drawing?

- Yes

- No

8\. What challenges do you experience most when creating event floor
plans? (Select all that apply.)

- Manual calculation of coordinates for tables, booths, or stages

- Difficulty ensuring every asset adheres to fire safety/aisle width
  codes

- Lack of tools to forecast where \"logistical hotspots\" or crowding
  will occur

- Time-consuming revisions when clients or safety inspectors request
  changes

- Static blueprints that cannot account for how people move in real-time

9\. I am confident that current manual floor planning methods can
reliably predict and prevent congestion in high-density scenarios.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

10\. AI-powered optimization engines can reduce human error and
accelerate the design cycle for complex layouts.

Strongly Disagree

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

11\. I would trust and use a platform that offers proactive density
heatmaps and automated regulatory validation (e.g., automatic fire code
checking).

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

12\. Which features of VenFlo would be most valuable to your workflow?
(Select up to three.)

- Automated fire safety/regulatory checking

- Real-time density heatmaps and congestion forecasting

- Heuristic-driven asset placement (booths, tables, stages)

- Immersive 2D digital twin visualization

- Exportable blueprints that are pre-certified for safety compliance

- Other (please specify: \_\_\_\_\_\_\_\_\_\_)

13\. In an automated floor planning system, which would you prioritize
more?

- Precision: High-resolution simulation and strict safety accuracy, even
  if it takes longer to generate.

- Efficiency: Rapid layout generation and ease of use, even if the
  safety simulation is simplified.

- Balanced Integration: A mix of both speed and safety accuracy.

**APPENDIX G**

**Research Instrument**

Survey Questionnaire - Fire Safety Officials

1\. Before participating, please confirm your consent. Your responses
will remain anonymous and will be used for academic research purposes
only.

- I agree to participate and understand my data will be used
  confidentially.

- I do not agree to participate.

2\. Are you currently involved in the fire safety inspection, regulatory
enforcement, or safety management of public assembly buildings and
events?

- Yes

- No

3\. Professional Role (Choose the one that best fits your experience)

- Fire Safety Consultant / Engineer

- BFP Fire Inspector / Enforcement Officer

- Building Official (LGU)

- Certified Safety Officer (OSH/Private Sector)

4\. Length of Experience in Fire Safety or Regulatory Enforcement\*

- Less than 1 year

- 1--3 years

- 4--6 years

- More than 6 years

5\. Which methods do you currently use to validate the safety of a
submitted event floor plan? (Select all that apply)

- Manual measurement/calculation using the Fire Code (RA 9514)

- Digital review using CAD software (AutoCAD, etc.)

- Physical on-site inspection and \"walk-through\"

- Checking against standard capacity templates provided by the venue

6\. According to standard safety regulations (RA 9514), what is the most
common minimum aisle width you enforce for temporary event layouts
(e.g., trade fairs/conventions)?

- 1.2 meters

- 1.5 meters

- Varies based on occupant load

7\. In your experience, what is the #1 \"red flag\" or violation that
causes an event floor plan to be rejected? (Select the most frequent.)

- Obstruction of Fire Hose Cabinets or Extinguishers

- \"Dead-end\" corridors that are too long

- Insufficient aisle width for the projected crowd size

- Tables/Booths placed too close to emergency exit discharge points

- Exceeding the venue\'s \"Occupant Load\" (Overcrowding)

8\. What is the required \"clearance radius\" (empty space) that must be
maintained around fire safety equipment (hose cabinets/extinguishers) in
a floor plan? \*

- 0.5 meters

- meter

- 1.5 meters

- No specific measurement, just \"visible and accessible\"

9\. I am confident that manual floor plan reviews (blueprints/PDFs) are
sufficient to identify all potential crowd bottlenecks before an event
starts.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

10\. AI-powered systems that automatically \"flag\" fire code violations
in a drawing can significantly improve public safety outcomes.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

11\. I would trust an automated system to pre-calculate the \"occupant
load factor\" if it were based strictly on the formulas in the fire
code.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

12\. Which automated features of VenFlo would be most helpful for your
inspection/review process? (Select up to three.)

- Automatic \"Violation Alerts\" (e.g., Aisle too narrow)

- Automated Occupant Load/Capacity calculation

- 2D Crowding Forecast (Heatmaps)

- Exportable \"Safety Compliance Report\" for every layout

- Visual markers for Fire Exit \"Clearance Zones\"

13\. In an automated floor planning system, which would you prioritize
more for safety officials?

- Precision: Strict mathematical accuracy to fire codes, even if the
  system is slower.

- Efficiency: Rapid visualization of the layout, even if the
  measurements are approximations.

- Balanced Integration: A mix of both speed and safety accuracy.

**APPENDIX H**

**Research Instrument**

Survey Questionnaire - Event Attendees

1\. Before participating, please confirm your consent. Your responses
will remain anonymous and will be used for academic research purposes
only.

- I agree to participate and understand my data will be used
  confidentially.

- I do not agree to participate.

2\. Have you attended an in-person event with a large number of other
people (e.g., a conference, convention, trade show, concert, wedding
reception, festival) in the past 12 months?

- Yes

- No

3\. Think of ONE specific large event you\'ve personally attended that
best matches one of the categories below, and answer every question
after this one based on THAT event only. Which category does it best
fit?

- Wedding Reception (indoor banquet/reception hall)

- Corporate Conference or Seminar

- Trade Show or Exhibition

- Other (please specify: \_\_\_\_\_\_\_\_\_\_\_\_)

4\. Roughly how many other attendees were present at that specific
event?

- Fewer than 50

- 50--200

- 200--500

- More than 500

5\. How often do you typically attend events in this same category?

- Rarely (once a year or less)

- A few times a year

- Monthly

- Weekly or more

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

6\. For the remaining questions, please answer based specifically on the
event you selected above---not events in general.

When you first arrive at an event venue, what do you usually do?

- Head straight to my seat/area

- Stop to socialize near the entrance

- Go to the registration desk first

- Look for restrooms or other stops first

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

7\. About how long do you usually spend in the entrance/registration
area before moving further into the venue?

- Less than 5 minutes

- 5--15 minutes

- 15--30 minutes

- More than 30 minutes

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

8\. When a meal or break is announced or begins, what do you usually do
first?\*

- Go straight to the food/refreshment area

- Stay in my seat or current spot

- Step outside or away from the venue

- Socialize where I am first, then eat

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

9\. Once you\'re at the food/refreshment area, about how long do you
usually stay before moving again?

- Less than 5 minutes

- 5--15 minutes

- 15--30 minutes

- More than 30 minutes

10\. When a keynote, program segment, or main announcement begins, what
do you usually do?

- Move toward the stage/screen right away

- Stay where I am and just turn to watch

- Continue what I was doing (not paying attention)

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

11\. About how long do you typically stay near the stage/main area
during a keynote or program segment?

- Less than 5 minutes

- 5--15 minutes

- 15--30 minutes

- More than 30 minutes (the full segment)

12\. When an event is ending or winding down, what do you usually do?

- Head straight for the nearest exit

- Head for the exit I originally came in through

- Wait for the crowd to thin out first

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

13\. In attending an event, how do you usually move around?

- As part of a group I stick with the whole time

- As a group, but we split up and regroup later

- Mostly on my own / individually

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

14\. At what point does an area start to feel \"too crowded\" to you?

- I can still walk through freely

- I have to weave around people

- I\'m shoulder-to-shoulder with others

- I actively avoid an area before it gets that crowded

15\. If you saw a long line or a crowd forming somewhere (e.g., at the
food area, an exit, a booth), what would you most likely do?

- Wait it out

- Take another route or come back later

- Leave the area entirely

- Other (please specify: \_\_\_\_\_\_\_\_\_\_).

16\. If an alarm or announcement asked everyone to evacuate, what would
you most likely do first?

- Look for the nearest exit

- Follow the crowd

- Look for staff or signage for direction

- Head for the exit I originally came in through

17\. I would feel safer at an event if I knew the venue layout had been
checked using a crowd movement simulation.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

18\. Crowded areas at an event make me want to avoid or change my
planned path.

- 1 (Strongly Disagree)

- 2

- 3

- 4

- 5 (Strongly Agree)

**APPENDIX I**

Results & Findings - Event Planner

![Forms response chart. Question title: Before participating, please
confirm your consent. Your responses will remain anonymous and will be
used for academic research purposes only.. Number of responses: 51
responses.](media/image74.png){width="6.0in"
height="3.0555555555555554in"}

![Forms response chart. Question title: Are you currently involved in
the planning, design, or safety management of events, exhibitions, or
high-density facilities?. Number of responses: 51
responses.](media/image75.png){width="5.954166666666667in"
height="2.7222222222222223in"}

![Forms response chart. Question title: Professional Role (Choose the
one that best fits your experience). Number of responses: 51
responses.](media/image76.png){width="5.929166666666666in"
height="2.5277777777777777in"}

![Forms response chart. Question title: Length of Experience in Event
Planning or Facility Management. Number of responses: 51
responses.](media/image77.png){width="5.929166666666666in"
height="2.5277777777777777in"}

![Forms response chart. Question title: During the design phase, how
frequently do you have to move assets (tables, booths, etc.) to ensure
the layout remains both functional and safety-compliant?. Number of
responses: 51 responses.](media/image78.png){width="5.929166666666666in"
height="2.7222222222222223in"}

![Forms response chart. Question title: Which primary tools do you
currently rely on to draft floor plans and confirm that they meet the
technical requirements of the venue and safety officials?. Number of
responses: 51 responses.](media/image79.png){width="5.979166666666667in"
height="3.0555555555555554in"}

![Forms response chart. Question title: Have you ever managed an event
where the physical layout resulted in unplanned congestion or safety
issues that were not visible on the original drawing?. Number of
responses: 51 responses.](media/image80.png){width="5.979166666666667in"
height="2.7222222222222223in"}

![Forms response chart. Question title: What challenges do you
experience most when creating event floor plans? (Select all that
apply). Number of responses: 51
responses.](media/image81.png){width="5.979166666666667in"
height="2.8472222222222223in"}

![Forms response chart. Question title: I am confident that current
manual floor planning methods can reliably predict and prevent
congestion in high-density scenarios.. Number of responses: 51
responses.](media/image82.png){width="5.979166666666667in"
height="3.0555555555555554in"}

![Forms response chart. Question title: AI-powered optimization engines
can reduce human error and accelerate the design cycle for complex
layouts. . Number of responses: 51
responses.](media/image83.png){width="5.979166666666667in"
height="3.0555555555555554in"}

![Forms response chart. Question title: I would trust and use a platform
that offers proactive density heatmaps and automated regulatory
validation (e.g., automatic fire code checking).. Number of responses:
51 responses.](media/image84.png){width="5.9125in"
height="3.0555555555555554in"}

![Forms response chart. Question title: Which features of VenFlo would
be most valuable to your workflow? (Select up to three). Number of
responses: 51 responses.](media/image85.png){width="5.9125in"
height="2.8472222222222223in"}

![Forms response chart. Question title: In an automated floor planning
system, which would you prioritize more?. Number of responses: 51
responses.](media/image86.png){width="5.9125in"
height="2.5277777777777777in"}

**APPENDIX J**

Results & Findings - Event Attendees

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\74A00032.tmp](media/image87.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\6BB7F10.tmp](media/image88.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\F0A079E.tmp](media/image89.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\6505355C.tmp](media/image90.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\7FD6AFCA.tmp](media/image91.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\26300A68.tmp](media/image92.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\184DA4B6.tmp](media/image93.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\545C8A34.tmp](media/image94.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\DA3B5262.tmp](media/image95.png){width="5.921211723534558in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\364E00C0.tmp](media/image96.png){width="5.921211723534558in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\4BDCE4CE.tmp](media/image97.png){width="5.920952537182852in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\6367A0C.tmp](media/image98.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\748C47FA.tmp](media/image99.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\8F42C218.tmp](media/image100.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\BDE664E4.tmp](media/image101.png){width="5.937619203849519in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\B753F092.tmp](media/image102.png){width="5.937878390201225in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\EEE7AE70.tmp](media/image103.png){width="5.938804680664917in"
height="3.0471970691163603in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\323BCDFE.tmp](media/image104.png){width="5.94672353455818in"
height="2.851120953630796in"}

**APPENDIX K**

Results & Findings - Fire Safety and Enforcement Officer

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\7C68AC2A.tmp](media/image105.png){width="5.920952537182852in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\2E4225C8.tmp](media/image106.png){width="5.920952537182852in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\8B183716.tmp](media/image107.png){width="5.9212106299212595in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\8DB1AB94.tmp](media/image108.png){width="5.912877296587927in"
height="2.522382983377078in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\386CDAC2.tmp](media/image109.png){width="5.913799212598425in"
height="3.0471970691163603in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\A7038820.tmp](media/image110.png){width="5.91261811023622in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\2D59C32E.tmp](media/image111.png){width="5.9292858705161855in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\68FC76C.tmp](media/image112.png){width="5.9292858705161855in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\544EDC5A.tmp](media/image113.png){width="5.930469160104987in"
height="3.0471970691163603in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\49093578.tmp](media/image114.png){width="5.895952537182852in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\A4D246.tmp](media/image115.png){width="5.895951443569554in"
height="2.7257491251093615in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\F1C95E44.tmp](media/image116.png){width="5.897128171478565in"
height="3.0471970691163603in"}

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\B6C910F2.tmp](media/image117.png){width="5.946212817147856in"
height="2.522382983377078in"}

**APPENDIX L**

Consultation Logs - Adviser

![](media/image118.jpg){width="4.082340332458442in"
height="5.781253280839895in"}![](media/image119.jpg){width="3.4866732283464565in"
height="5.95331583552056in"}

**APPENDIX M**

Consultation Logs - Censor

![](media/image120.jpg){width="4.067988845144357in"
height="5.934389763779528in"}

![](media/image121.jpg){width="3.351735564304462in"
height="6.0293788276465445in"}

**APPENDIX N**

Censor\'s Certificate

![](media/image122.jpg){width="5.834452099737533in"
height="8.413408792650918in"}

**APPENDIX O**

Grammarly Results---Chapter I and II

![](media/image123.png){width="5.619792213473316in"
height="8.197916666666666in"}

**APPENDIX P**

Grammarly Results---Chapter III

![](media/image124.png){width="5.96875in" height="8.239583333333334in"}

**TEAM COMPOSITION**![](media/image125.png){width="1.5777777777777777in"
height="1.5777777777777777in"}

**[Personal Information]{.underline}**

**Name :** Bryce P. Mendez

**Address :** Gun Ob Progress, Lapu Lapu City

**Contact Number :** 09685861110

**Email Address :** brycemendez570@gmail.com

**Date of Birth :** May 27, 2005

**Place of Birth :** Pajo, Lapu-Lapu City

**Civil Status :** Single

**Religion :** Roman Catholic

------------------------------------------------------------------------

------------------------------------------------------------------------

**[Educational Background]{.underline}**

**2023 - Present** College Education

University of Cebu - Banilad Campus

Bachelor of Science in Information Technology

Gov. M. Cuenco Ave, Cebu City, 6000 Cebu

**2021 - 2023** Secondary Education

Ganaan Christian Academy

Sagpuron, Subabasbas, Lapu-Lapu City

**2011 - 2017** Elementary Education

Basak Elementary School

Basak Lapu Lapu City

**[Personal
Information]{.underline}**![](media/image126.png){width="1.5777777777777777in"
height="1.5777777777777777in"}

**Name :** Marc Louise Goco

**Address :** Baas Pagsabungan, Mandaue City

**Contact Number :** 09919003880

**Email Address :** gocolouise@gmail.com

**Date of Birth :** March 2, 2004

**Place of Birth :** Cebu City, Cebu

**Civil Status :** Single

**Religion :** Roman Catholic

------------------------------------------------------------------------

------------------------------------------------------------------------

**[Educational Background]{.underline}**

**2023 - Present** College Education

University of Cebu - Banilad Campus

Bachelor of Science in Information Technology

Gov. M. Cuenco Ave, Cebu City, 6000 Cebu

**2021 - 2023** Secondary Education

University of Cebu - Banilad Campus

Gov. M. Cuenco Ave, Cebu City, 6000 Cebu

**2011 - 2017** Elementary Education

Luke Christian Institute Inc.

Baas Pagsabungan Mandaue City, Cebu

![](media/image127.jpg){width="1.6111111111111112in"
height="1.7527777777777778in"}**[Personal Information]{.underline}**

**Name :** Han Song Carl Malalay

**Address :** San Vicente Lilo-an Cebu

**Contact Number :** 09273658472

**Email Address :** malalayhansong14@gmail.com

**Date of Birth :** January 17, 2004

**Place of Birth :** Cebu City

**Civil Status :** Single

**Religion :** Roman Catholic

------------------------------------------------------------------------

------------------------------------------------------------------------

**[Educational Background]{.underline}**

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

![C:\\Users\\63915\\AppData\\Local\\Microsoft\\Windows\\INetCache\\Content.MSO\\DFEEFEB8.tmp](media/image128.png){width="1.4375in"
height="1.4166666666666667in"}**[Personal Information]{.underline}**

**Name                           :               ** Dariel V. Flores

**Address                       :               ** Apas, Cebu City

**Contact Number        :               ** 09636467573

**Email Address            :               **
darielflores@protonmail.com

**Date of Birth               :               ** October 15, 2005

**Place of Birth              :               ** Talisay, Santa Fe, Cebu

**Civil Status                  :               ** Single

**Religion                        :               ** Roman Catholic

------------------------------------------------------------------------

------------------------------------------------------------------------

**[Educational Background]{.underline}**

**2023 - Present             ** College Education

                                                University of Cebu -
Banilad Campus

                                                Bachelor of Science in
Information Technology

                                                Gov. M. Cuenco Ave, Cebu
City, 6000 Cebu

**2021 - 2023                  ** Secondary Education

                                                 Santa Fe National
Highschool

                                                 Poblacion, Santa Fe,
Cebu

**2011 - 2017                   ** Elementary Education

                                                 Santa Fe Central
Elementary School

                                                 Poblacion, Santa Fe,
Cebu
