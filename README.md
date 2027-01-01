<div align="center">
  <img src="venflo-web/public/logo.png" alt="VenFlo Logo" width="84" />
  <h1>VenFlo</h1>
  <p><strong>AI-Powered Spatial Optimization, Crowd Simulation &amp; RA 9514 Fire Code Compliance Platform</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20PostGIS-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI + PostGIS" />
    <img src="https://img.shields.io/badge/Web-React%2019%20%2B%20Konva-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19 + Konva" />
    <img src="https://img.shields.io/badge/Mobile-Expo%20%2B%20React%20Native-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo + React Native" />
    <img src="https://img.shields.io/badge/Simulation-JuPedSim%20%2B%20PedPy-38BDF8?style=flat-square" alt="JuPedSim + PedPy" />
    <img src="https://img.shields.io/badge/Compliance-RA%209514%20(2019%20RIRR)-10B981?style=flat-square" alt="RA 9514" />
  </p>
</div>

<p align="center">
  <img src="docs/images/readme/hero-showcase.jpg" alt="VenFlo Web and Mobile Platform Showcase" width="100%" />
</p>

VenFlo is a full-stack **Web + Mobile** platform that helps event planners, venue operators, and safety reviewers design event floor plans that are both logistically efficient and compliant with **Republic Act No. 9514 (Fire Code of the Philippines and its 2019 RIRR)**.

From capturing a venue with a phone camera to refining layouts via AI chat, auditing fire code violations in real time, and running empirically validated crowd simulations, VenFlo unifies the entire event spatial-planning workflow across **Web** (precision design, analysis & administration) and **Mobile** (on-site capture, field review & live monitoring).

---

## End-to-End Planner Workflow

```mermaid
flowchart LR
    A["1. Capture Venue<br/>4-Corner Photos or Blueprint"] --> B["2. Design Layout<br/>2D Canvas, Auto-Arrange & AI Chat"]
    B --> C["3. Audit Compliance<br/>RA 9514 Check & AI Auto-Fix"]
    C --> D["4. Simulate Crowd<br/>JuPedSim Flow & Density Heatmap"]
    D --> E["5. Export & Share<br/>BFP Audit PDF & QR Responder Brief"]
```

---

## Main Features

### 1. Camera-to-Floor-Plan & Blueprint Capture

<p align="center">
  <img src="docs/images/readme/feature-capture.jpg" alt="VenFlo Camera and Blueprint to 2D Floor Plan Pipeline" width="100%" />
</p>

Turn physical venues or existing architectural drawings into editable 2D floor plans in minutes:
- **4-Corner Venue Photo Capture (Mobile & Web):** Capture or upload four wall photos directly from the mobile camera (`expo-camera`) or web camera modal with automated photo quality checks.
- **AI Scale Calibration & Wall Measurement:** Uses **Gemini Vision** to detect known-size reference objects, segment walls, and identify doorways, paired with **OpenCV** pixel-span geometry extraction to compute room dimensions.
- **Blueprint Image Digitization:** Upload an existing blueprint photo or image, trace or fine-tune walls and scale in the **Blueprint Trace & Draft Editor**, and convert it directly into a live project canvas.
- **Offline / Manual Twin Guarantee:** Every AI vision step has a deterministic manual counterpart (tap-to-calibrate scale reference and manual corner tracing), ensuring accuracy and usability even without an API key or network connection.

---

### 2. Dual AI Chatbots & Assistants

VenFlo includes two specialized, layout-aware AI assistants designed for distinct stages of event planning:

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center">
        <img src="venflo-web/src/assets/layoutAIbot.png" alt="Layout AI Assistant" width="96" />
      </p>
      <h4 align="center">AI Layout Placement Assistant (Web)</h4>
      <ul>
        <li>Multi-turn conversational event planning (e.g., <em>"plan a board meeting for 12 officials"</em>, <em>"add four tables near the stage"</em>, <em>"move the buffet off the exit wall"</em>).</li>
        <li>Couples an LLM intent parser with the heuristic geometry constraint solver.</li>
        <li>Every placement is checked against RA 9514 rules in real time and supports one-click <strong>Undo</strong>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <p align="center">
        <img src="venflo-web/src/assets/AIfirecodebot.png" alt="Fire Code Compliance AI Chatbot" width="96" />
      </p>
      <h4 align="center">AI Fire Code Compliance Chatbot (Web &amp; Mobile)</h4>
      <ul>
        <li>Floating, layout-aware regulatory Q&amp;A assistant grounded in <strong>RA 9514 &amp; the 2019 RIRR</strong>.</li>
        <li>Explains active violations, occupant load limits, aisle clearances, and statutory citations in plain language.</li>
        <li>Contextually tied to the exact project layout and audit findings you are inspecting.</li>
      </ul>
    </td>
  </tr>
</table>

---

### 3. Interactive 2D Generative Layout Design Canvas
- **High-Performance Canvas (Web):** Built with **React + Konva**, featuring 60 fps viewport navigation, smart snap guides, live drag-distance measurements, marquee multi-selection, dynamic/custom furniture & equipment sprites, and floor plan editing.
- **Auto-Arrange Solver:** Generates compliant spatial arrangements automatically based on venue geometry, event type, and asset behavior rules.
- **Mobile Floor Plan Viewer:** Pinch-to-zoom interactive SVG floor plan viewer with asset property inspection and live compliance/heatmap overlays.

---

### 4. Real-Time RA 9514 Compliance Engine & Crowd Simulation Heatmaps

<p align="center">
  <img src="docs/images/readme/feature-compliance-sim.jpg" alt="VenFlo RA 9514 Compliance Analysis and Crowd Simulation Heatmap" width="100%" />
</p>

#### Real-Time RA 9514 Fire Code Auditing & AI "Auto-Fix"
- **Automated Regulatory Auditing (Web & Mobile):** Evaluates layouts against RA 9514 & 2019 RIRR requirements:
  - **Occupancy Classification & Occupant Load** calculation
  - **Egress Travel Distance Tracing** & exit count/width verification
  - **Aisle & Path Clearance** validation
  - **Dead-End Corridor** detection (distance-transform skeleton analysis)
  - **Seating Arrangement** rules & **Space Syntax** connectivity metrics
- **Interactive Violation Markers:** Inspect exact spatial markers, traced egress paths, and statutory explanations directly on the floor plan.
- **AI Auto-Resolve Solver:** Computes and previews layout fixes to resolve detected fire code violations with one-click application.
- **BFP-Ready Compliance Audit PDF:** Exports structured, traceable compliance audit reports using ReportLab.

#### Deterministic Crowd Simulation & Density Heatmaps
- **Academically Validated Physics Engine:** Powered by **JuPedSim 1.4.2** and **PedPy 1.5.1** with deterministic seeding for repeatable, explainable simulations across arrival, event, and evacuation phases.
- **Rich Flow Analytics (Web & Mobile):** Live animated crowd playback timeline, crowd density heatmaps, zone-by-zone congestion charts, arrival outcomes, reliability caveats, and exportable **Heat Map Simulation Reports**.

| Validation Benchmark | Scenario | Verified Result |
|---|---|---|
| **RiMEA Test 6** | 90° Corner Movement (20 agents) | All 20 agents navigated the corner and exited cleanly (`24.6 s` sim time) |
| **RiMEA Test 12** | Double Bottleneck (150 agents) | Congestion formed accurately at the first bottleneck only (`0.999` vs `0.723 p/m²`) |
| **Wuppertal 2018** | Empirical Bottleneck (75 pedestrians) | `66.24 s` experiment vs `69.04 s` simulation (N-t curve RMSE: `2.27` pedestrians) |

---

### 5. Project Lifecycle, Real-Time Sync & Stakeholder Sharing
- **WebSocket Live Sync:** Authenticated WebSocket streams (`/projects/{id}/events`) synchronize saved layout, compliance, and simulation updates across Web and Mobile in real time.
- **Version History & Statistics:** Save named project snapshots, compare compliance/flow trends over time, and restore previous versions.
- **Passcode-Protected Share Links & Responder Briefs:** Share read-only floor plans, QR codes, and emergency responder briefs with stakeholders without requiring them to create an account.
- **Multi-Format Reporting:** Generate and archive PDF and CSV reports for Compliance Audits, Flow Analytics, and Project Statistics.

---

### 6. Regulatory Knowledge Base & Admin Governance
- **RA 9514 Knowledge Base (Web & Mobile):** Searchable Fire Code references, interactive compliance guidelines, and regulatory update acknowledgement tracking.
- **Admin Portal (Web):** Protected by Two-Factor Authentication (2FA), providing dynamic Fire Code rule propagation, a Venue Template Canvas Editor, Asset Library/Behavior management, Platform Health monitoring, Gemini AI usage quotas, and System Activity Logs.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        Web["VenFlo Web<br/>React 19 · Vite · Konva"]
        Mobile["VenFlo Mobile<br/>Expo · React Native · Camera"]
    end

    subgraph API["VenFlo Backend (FastAPI + WebSockets)"]
        Router["REST API & Realtime Sync<br/>Auth · Projects · Share · Reports"]
        Vision["Capture Pipeline<br/>Gemini Vision + OpenCV"]
        Assistant["AI Assistants<br/>Layout Solver + Fire Code Q&A"]
        Compliance["RA 9514 Engine<br/>Shapely · SciPy · Auto-Resolve"]
        Sim["Crowd Simulation<br/>JuPedSim 1.4.2 + PedPy 1.5.1"]
    end

    subgraph Infra["Data & Identity"]
        DB[("Supabase PostgreSQL<br/>+ PostGIS")]
        Auth["Firebase Auth"]
    end

    Web <-->|HTTPS / WSS| Router
    Mobile <-->|HTTPS / WSS| Router
    Router --> Vision
    Router --> Assistant
    Router --> Compliance
    Router --> Sim
    Router --> DB
    Router --> Auth
```

---

## Platform Overview

| Capability | Web (`venflo-web`) | Mobile (`venflo-mobile`) |
|---|:---:|:---:|
| 4-Corner Venue Photo Capture | Yes (Camera / Upload) | Yes (Native Camera) |
| Blueprint Photo Upload & Trace Editor | Yes | — |
| Interactive 2D Layout Editor & Auto-Arrange | Yes | Viewer & Inspector |
| AI Layout Placement Assistant | Yes | — |
| Real-Time RA 9514 Compliance Check & Auto-Fix | Yes | Yes |
| AI Fire Code Compliance Chatbot | Yes | Yes |
| Crowd Simulation, Heatmaps & Flow Charts | Yes | Yes |
| Project Statistics, Version History & Reports | Yes | Yes |
| Shareable Links, Passcodes & QR Responder Brief | Yes | Yes |
| RA 9514 Knowledge Base & Guidelines | Yes | Yes |
| Admin Portal (Rules, Templates, Health, Logs, 2FA) | Yes | — |

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend API** | Python, FastAPI, Uvicorn, SQLAlchemy (async), PostgreSQL 15+ / PostGIS (Supabase), WebSockets |
| **AI & Computer Vision** | Google Gemini Vision & LLM, OpenCV (`opencv-python-headless`), NumPy, Pillow |
| **Compliance & Simulation** | JuPedSim 1.4.2, PedPy 1.5.1, Shapely, SciPy, ReportLab, svglib |
| **Web Frontend** | React 19, Vite 8, Tailwind CSS 4, Konva / React-Konva, Redux Toolkit, React Router 7, Vitest |
| **Mobile App** | Expo SDK 57, React Native 0.86, TypeScript, NativeWind, React Navigation 7, React Native SVG |
| **Auth & Infrastructure** | Firebase Authentication, DigitalOcean (Backend), Vercel (Web), Expo EAS (Mobile OTA & APK) |

---

## Repository Structure

```text
VenFlo/
├── backend/                # FastAPI API, PostGIS migrations, compliance & JuPedSim engines, pytest suite
├── venflo-web/             # React + Vite + Konva web application
├── venflo-mobile/          # Expo / React Native companion mobile app
├── docs/
│   ├── architecture/       # Compliance engine, simulation engine, geometry, capture & deep-dive specs
│   ├── guides/             # Local setup, dev commands, demo walkthrough & module list
│   ├── operations/         # Production deployment & DigitalOcean maintenance guides
│   ├── diagrams/           # ERDs, program workflows & UI assets
│   ├── images/readme/      # README visual highlights
│   └── archive/            # Historical planning specs, sprint goals & agent notes
├── scripts/                # ERD & planner avatar generator utilities
├── tools/                  # Asset artwork build pipeline
└── .github/                # CI/CD deployment workflows
```

---

## Quick Start

### 1. Backend (`backend/`)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Configure DATABASE_URL (PostgreSQL + PostGIS)
python init_db.py                # Apply SQL migrations & seed data
uvicorn app.main:app --reload --port 8000
```

### 2. Web Application (`venflo-web/`)
```bash
cd venflo-web
npm install
cp .env.example .env
npm run dev                      # Runs at http://localhost:5173
```

### 3. Mobile Application (`venflo-mobile/`)
```bash
cd venflo-mobile
npm install
cp .env.example .env             # Set EXPO_PUBLIC_API_URL
npx expo start
```

For full Windows/PowerShell commands, environment variables, and end-to-end walkthroughs, see [docs/guides/SETUP.md](docs/guides/SETUP.md) and [docs/guides/DEVELOPMENT-COMMANDS.md](docs/guides/DEVELOPMENT-COMMANDS.md).

---

## Documentation Index

- **System Deep Dive:** [docs/architecture/SYSTEM-DEEP-DIVE.md](docs/architecture/SYSTEM-DEEP-DIVE.md)
- **Compliance Engine (RA 9514):** [docs/architecture/COMPLIANCE-ENGINE.md](docs/architecture/COMPLIANCE-ENGINE.md) & [docs/architecture/VIOLATION-CHECK-LOGIC.md](docs/architecture/VIOLATION-CHECK-LOGIC.md)
- **Crowd Simulation & Validation:** [docs/architecture/SIMULATION-ENGINE.md](docs/architecture/SIMULATION-ENGINE.md) & [docs/architecture/SIMULATION-RELIABILITY.md](docs/architecture/SIMULATION-RELIABILITY.md)
- **Blueprint & Venue Capture:** [docs/architecture/BLUEPRINT-CAPTURE.md](docs/architecture/BLUEPRINT-CAPTURE.md) & [docs/architecture/VENUE-GEOMETRY.md](docs/architecture/VENUE-GEOMETRY.md)
- **Live Sync (WebSockets):** [docs/architecture/REALTIME.md](docs/architecture/REALTIME.md)
- **Demo Walkthrough:** [docs/guides/DEMO-FLOW.md](docs/guides/DEMO-FLOW.md)
- **Deployment & Ops:** [docs/operations/DEPLOYMENT.md](docs/operations/DEPLOYMENT.md) & [docs/operations/DIGITALOCEAN-OPERATIONS.md](docs/operations/DIGITALOCEAN-OPERATIONS.md)

---

## License

This project is licensed under the terms of the [LICENSE](LICENSE) file.
