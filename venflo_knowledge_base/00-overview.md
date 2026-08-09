---
title: "VenFlo Manuscript — Knowledge Base Overview"
document: "VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics"
section: "Overview / Index"
source_pages: "cover-i"
tags: [venflo, overview, index, manifest, capstone-proposal]
summary: "Entry point for the VenFlo knowledge base: what VenFlo is, who wrote the manuscript, and an indexed manifest of all 35 files in this knowledge base."
---

# VenFlo Manuscript — Knowledge Base Overview

## About This Document

**Full title:** VenFlo: An AI-Powered Spatial Optimization System for Safety-Compliant Event Floor Planning Logistics Analytics

**Type:** Capstone Proposal, presented to the Faculty of the College of Computer Studies, University of Cebu, in partial fulfillment of the requirements for the degree of Bachelor of Science in Information Technology.

**Authors:** Dariel V. Flores, Marc Louise L. Goco, Han Song Carl C. Malalay, Bryce P. Mendez (group name "SlugCats")

**Adviser:** Engr. Joel A. Lasola

**Date:** July 2026

## What is VenFlo?

VenFlo is a proposed web-based, AI-powered spatial optimization and regulatory-compliance platform for event floor planning. It helps event planners design venue layouts that are both logistically efficient and compliant with Philippine fire safety law (Republic Act No. 9514, the Fire Code of the Philippines). The platform combines:

- **AI-assisted venue capture** — turning photographs of a venue into a scaled digital floor plan (via a Gemini-powered computer vision pipeline and OpenCV).
- **Heuristic-driven asset placement** — a constraint solver that helps position tables, booths, and stages.
- **Automated fire-code compliance checking** — a rule engine that validates layouts against RA 9514 (aisle widths, exit clearances, occupant load).
- **Crowd-flow simulation and analytics** — an agent-based model (using a Social Force Model) that forecasts congestion and calculates egress/evacuation time, visualized as 2D density heatmaps.
- **Companion mobile app** — for on-site venue capture and field verification by planners.

The target users are Event Planners (primary) and System Administrators (who manage fire-code rules, assets, and venue templates); Fire Safety and Enforcement Officials and Event Attendees were also surveyed to validate the problem and inform the system's design.

## How This Knowledge Base is Organized

This knowledge base splits the full manuscript into 35 topic-scoped Markdown files, each with YAML frontmatter (`title`, `document`, `chapter`, `section`, `source_pages`, `tags`, `summary`) so it can be indexed, filtered, and retrieved by an AI system. A few editorial notes on how the original manuscript maps to these files:

- Each file corresponds to one named section of the manuscript's Table of Contents (occasionally two short adjacent sub-sections are merged into one file, e.g. a phase's brief intro is folded into its first sub-section).
- Dense tables (Data Dictionary, Gantt chart, Business Model Canvas, Comparative Matrix, sprint plan, module list, tech/software/hardware specs) were re-extracted directly from the PDF's table structures and re-rendered as clean Markdown tables/lists, rather than relying on raw text extraction, which garbles multi-column layouts.
- Appendices A-E (transmittal letters) and L-O (consultation logs, censor's certificate, Grammarly results) are scanned/signed documents with no machine-readable body text in the source PDF; these are summarized by purpose rather than transcribed.
- Appendices F/G/H (survey instruments) and I/J/K (their results, which exist only as chart images in the source PDF) are each merged into one file per audience (Event Planners, Fire Safety Officials, Event Attendees) so each question sits next to its answer data.

## File Index

### Front Matter
| File | Contents |
|---|---|
| `01-acknowledgement.md` | Acknowledgement |
| `02-dedication.md` | Dedication |

### Chapter I — Introduction
| File | Contents |
|---|---|
| `03-chapter1-rationale-of-the-study.md` | Why VenFlo exists; the public-safety problem and RA 9514 context |
| `04-chapter1-objectives-of-the-study.md` | General and specific objectives |
| `05-chapter1-scope-and-limitations-of-the-study.md` | What the study covers and excludes |
| `06-chapter1-significance-of-the-study.md` | Who benefits and how |
| `07-chapter1-flow-of-the-study.md` | Input-Process-Output research framework |
| `08-chapter1-definition-of-terms.md` | Glossary of technical/domain terms |

### Chapter II — Review of Related Literature and Studies
| File | Contents |
|---|---|
| `09-chapter2-theoretical-background.md` | ABM, Space Syntax Theory, heuristic optimization foundations |
| `10-chapter2-review-of-related-literature.md` | Literature on crowd safety, fire code, AI layout tools |
| `11-chapter2-review-of-related-studies.md` | Prior studies/systems informing VenFlo |
| `12-chapter2-comparative-matrix.md` | VenFlo vs. Cvent, Pathfinder, Planner 5D, OrthoGraph |

### Chapter III — Research Methodology
| File | Contents |
|---|---|
| `13-chapter3-software-engineering-methodology.md` | Agile SDLC approach + full 10-sprint plan |
| `14-chapter3-business-model-canvas.md` | Business Model Canvas |
| `15-chapter3-program-workflow.md` | Event Planner & Admin navigation flows |
| `16-chapter3-validation-board.md` | Lean validation experiment & survey-based results |
| `17-chapter3-gantt-chart-pert-chart.md` | Full project task schedule (June-Nov 2026) |
| `18-chapter3-functional-decomposition-diagram.md` | System module breakdown |
| `19-chapter3-use-case-diagram-dfd.md` | Actors & use cases (Event Planner, Admin) |
| `20-chapter3-user-interface-design-web.md` | Web app screen-by-screen design |
| `21-chapter3-user-interface-design-mobile.md` | Mobile app screen-by-screen design |
| `22-chapter3-storyboard.md` | Free vs. Premium tier user journeys |
| `23-chapter3-database-design-erd.md` | Entity-relationship model narrative |
| `24-chapter3-data-dictionary.md` | Full column-level schema, all 15 tables |
| `25-chapter3-network-design.md` | Network model & topology |
| `26-chapter3-technology-stack-specifications.md` | Tech stack + software/hardware requirements |
| `27-chapter3-program-specification-list-of-modules.md` | 10 modules, ownership, Planner/Admin access |

### Back Matter
| File | Contents |
|---|---|
| `28-references.md` | Full bibliography |
| `29-appendix-a-e-transmittal-letters.md` | Permission letters (index only, scanned originals) |
| `30-appendix-f-i-survey-event-planners.md` | Event Planner survey questionnaire + results (n=51) |
| `31-appendix-g-k-survey-fire-safety-officials.md` | Fire Safety Official survey questionnaire + results (n=6) |
| `32-appendix-h-j-survey-event-attendees.md` | Event Attendee survey questionnaire + results (n=46) |
| `33-appendix-l-o-research-compliance-records.md` | Consultation logs, censor's certificate, Grammarly check (index only) |
| `34-team-composition.md` | Researcher biographical/educational profiles |

