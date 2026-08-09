---
title: "Technology Stack, Software & Hardware Specifications"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
chapter: "Chapter III: Research Methodology"
section: "Development/Construction/Build Phase — Technology Stack, Software & Hardware Specifications"
source_pages: "136-139"
tags: [venflo, chapter-3, build-phase, technology-stack, software-specification, hardware-specification, react, fastapi, postgresql, firebase]
summary: "VenFlo's full technology stack (React/React Native, FastAPI, PostgreSQL+PostGIS, Firebase, Gemini API, OpenCV) plus the minimum software and hardware requirements for development and deployment."
---

# Technology Stack, Software & Hardware Specifications

During the development phase, everything required to implement the project is organized. Regulatory authorities have issued verification, a timeline is developed, materials and tools are ordered, and instructions are given.

The table shown below is the technology stack diagram, which includes the needed requirements and technology for the proposed system and is categorized into four sections: mobile application, web development, server, and future development

### Technology Stack

**Mobile Application**

- JavaScript
- Python
- React Native
- Expo
- Redux JS

**Web Development**

- CSS
- Python
- JavaScript
- React JS
- FastAPI
- Konva JS
- Redux JS
- Socket.io

**Server / Database**

- PostgreSQL
- PostGIS
- FastAPI
- Google Firebase
- Google Firebase Functions
- Google Cloud Storage

**AI Model / Algorithm**

- Heuristic Constraint Solver
- Agent-Based Solver
- Space Syntax Engine
- OpenCV
- Gemini API

**Future Development**

- iOS Platform
- COLMAP
- ARKit / ARCore

"VenFlo", an AI-powered spatial optimization and regulatory compliance platform for event floor planning, is built on a structured, scalable technology stack tailored for high-density venue management. The web application, which serves as the primary workspace for complex layout generation, is built with React.js and leverages CSS and JavaScript to create a responsive interface. To handle the mathematically intensive interactive drafting workspace, Konva JS is utilized, allowing event planners to manipulate 2D vector coordinates smoothly. Redux.js is used to manage the application's shared state, while Socket.io enables real-time synchronization during active canvas edits. For on-site coordinators, the companion mobile application is developed using React Native and the Expo framework, providing a seamless, cross-platform interface tailored for rapid field inspections, guided venue photo capture, and real-time safety alerts.

The core spatial intelligence and analytical functionalities are powered by advanced computational algorithms running on a unified, high-performance Python backend built on FastAPI. Consolidating all server-side logic into a single Python-based framework — rather than maintaining separate Node.js and Python services — eliminates cross-service integration overhead and allows the system's computational and AI components to be called directly within the same API layer. A custom Heuristic Constraint Solver is utilized to automatically calculate optimal asset placements based on venue geometry, target capacity, and spatial boundaries. To predict crowd dynamics and evaluate venue evacuation safety, the system features an agent-based crowd simulation module utilizing a vector-based Social Force Model (SFM). This module is empirically calibrated with localized behavioral data from the Event Attendees Survey to simulate realistic pedestrian routing and accurately predict structural bottlenecks, ultimately calculating the Required Safe Egress Time (RSET). Furthermore, a Space Syntax Engine is incorporated to evaluate topological accessibility and pinpoint logistical bottlenecks.

For the four-corner venue capture feature applicable to simple, single-room, rectangular venue layouts, the system employs a hybrid computer vision approach. The Gemini API is used to classify and segment captured photographs, identifying wall, door, and window regions through distinct color-coded annotations. Additionally, Gemini serves as the core intelligence engine for the system's interactive chat interface. Operating under a strict system prompt, the AI references the generated visual segmentation data to answer user queries, explain detected architectural elements, and provide context-aware recommendations for room modifications. OpenCV then extracts the precise geometric boundaries of these classified regions, accounting for perspective distortion, to reconstruct each wall's true shape. Since a photograph alone contains no inherent real-world scale, the system anchors its measurements to a planner-confirmed reference, a known-length object indicated during capture, rather than relying on assumed or automatically detected values, ensuring the resulting dimension estimates are grounded in a verified measurement. All generated layouts are presented to the planner for visual review and adjustment prior to use in any compliance validation, reflecting the system's role as a decision-support tool rather than an autonomous authority on spatial measurement.

The backend infrastructure relies on PostgreSQL enhanced with the PostGIS extension, providing robust, native database support for handling spatial geometries, closed-polygon perimeters, and exact coordinate mapping. Google Firebase and Google Firebase Functions are integrated to handle secure user authentication, role-based session control, and real-time push notifications. Additionally, Google Cloud Storage supports the scalable hosting of generated venue templates, captured venue photographs, and exported, scale-accurate blueprints. Looking ahead, future development includes expanding native support for the iOS Platform, integrating ARKit/ARCore for AR-assisted measurement on compatible devices, exploring COLMAP-based 3D reconstruction for more complex venue geometries, and incorporating YOLOv8 as an optional feature to suggest reference objects during capture automatically.

This section presents the software that will be used, such as the operating system, programming languages for both the front-end and back-end of the application, platforms,s and database requirements that will be used to develop the entire system of VenFlo. It is similar to creating a blueprint or a set of instructions that researchers must follow to develop the program correctly. Before the construction process can commence, the researcher must create an accurate design that includes the layout of the software specifications.

Table 23 outlines the software specifications for developing the “VenFlo” platform. The researchers chose windows for compatibility with a wide range of devices. Visual Studio is used as a text editor, and Python, and JavaScript are the programming languages. Supported web browsers include Microsoft Edge, Opera, and Google Chrome. The Mobile platform specified is Android. Google Firebase and PostgreSQL serve as the database, providing real-time data synchronization, hosting, and database management. ReactJS is used for building the user interface, and ExpressJS is implemented to handle robust API routing and middleware integration. FastAPI for fast and high-performance backend. Tailwind CSS is applied for responsive web design. Konva.js is applied for handling canvas-based 2D graphics. These specifications ensure that the application is developed using efficient tools and technologies to support its core features and deliver a seamless user experience.

### Software Specification

| Component | Specifications |
|---|---|
| Operating System | Windows, Android OS Version 5 and above |
| Text Editor/IDE | Visual Studio Code |
| Programming Language | Python, JavaScript |
| Web Browser | Microsoft Edge, Opera, Google Chrome |
| Mobile | Android |
| Database | Firebase, PostgreSQL |
| Framework | ReactJS, Tailwind CSS, React Native, FastAPI |


This section offers a comprehensive and detailed description of the hardware’s objectives, specifying the exact requirements and constraints for each component essential to fulfill the specifications.

Table 24 outlines the hardware specifications for "VenFlo", detailing the minimum requirements for both personal computers (PCs) and Android mobile devices to ensure smooth development and operation. For PC development, the specifications include a CPU with 64-bit support and a minimum clock speed of 2.8 GHz, such as Intel i7 12th generation or AMD Ryzen 7 and above. A minimum of 16 GB RAM and at least 10 GB of available storage are required, along with dedicated graphics like AMD Graphics, or Nvidia Graphics. For Android smartphones, the requirements include an octa-core processor with a minimum clock speed of 2.0 GHz, at least 6 to 8 GB of RAM, and 8 GB of available storage. A camera with at least 12MP resolution is also recommended to support image-based Floor plan layouts. These specifications are intended to ensure optimal performance and compatibility across both desktop and mobile platforms for the "VenFlo" application.

### Hardware Specification

| Component | Specification |
|---|---|
| **PC** | |
| CPU | 64-bit support 2.8 GHz or faster processor Intel i7 12th Gen+ or AMD Ryzen 7 5000 series or higher |
| Memory | At least 16 GB RAM or above |
| Storage | 10 GB of available space or more |
| GPU | Dedicated Graphics NVIDIA GTX 1650 / AMD RX 5500 or higher |
| **Mobile** | |
| CPU | Octa Core or more 2.0 GHz or faster processor |
| Memory | 4 GB to 6 GB RAM or above |
| Storage | 6 GB of available space or more |
| Camera | 12MP or higher |

