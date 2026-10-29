---
target: venflo-web/src/features/planner/UploadVenue.jsx
slug: venflo-web-src-features-planner-uploadvenue-jsx
date: 2026-10-11
method: dual-agent
scope: Source-based capture workflow review
---

User feedback: AI Venue Capture requires too many actions when capturing images.

Assessment A: /root/capture_ux_review. Assessment B: /root/capture_evidence.
Both reviewed independently. No live rendering was available. This report evaluates workflow effort from source; it does not claim observed user behavior or assign visual heuristic scores.

The feedback is supported by the implementation. The default presentation asks users to manage a surveying workflow and makes optional manual tracing look required.

Required inputs are four correctly framed corner photos and a saved scale reference. Generate then produces dimensions for review and explicit application. The backend automatically segments any untraced walls; manual outlining is a fallback, not a prerequisite during successful AI processing.

Priority findings:

- P1: Saving calibration routes users to walls (UploadVenue.jsx:488). Outline walls is numbered step 03, and its completion indicator requires four manual traces (:398). Walls 0/4 sits beside photo progress (:594). Together these imply a required task. Following it adds sixteen precise taps and four saves. Route the default flow through AI generation, showing manual tracing as correction or recovery.
- P1: Scale setup simultaneously exposes known-object detection, AI estimation, manual reference tapping, object choice, length entry, pixel spans and metres per pixel (:755 onward). Present one recommended scale confirmation and reveal alternatives only when needed. Preserve accurate calibration and estimate provenance.
- P2: Four independent upload controls require the user to manage corner assignment and framing (:665 onward). Upload leaves the just-completed corner active (:410). Guide one shot at a time, show the next missing corner, and preserve individual quality feedback. A direct camera flow would require implementation beyond the current file inputs.
- P2: Next is enabled after one photo (:713), while Generate requires all four. Clarify remaining required photos to avoid late backtracking.

Strengths: spatial shooting diagram, per-photo quality messages, prefilled detected-reference lengths, server-side capture persistence, review before applying dimensions, and manual fallback paths.

Recommended default: guided four-photo capture -> confirm one scale reference -> AI generation -> review and use dimensions. Keep manual tracing available as an advanced correction and targeted recovery path. Keep a known-dimensions shortcut for planners who already have measurements. Reducing photo requirements or changing the measurement model needs separate validation; hiding optional controls does not.

Run notes: target slug resolved using critique-storage.mjs. No ignore list existed. CLI detector ran once and returned [] (zero findings); it does not evaluate task burden. Browser inventory returned no enabled apps or browsers; live inspection and overlay injection were unavailable. Port inventory was denied. No server started, no temporary files created, and no application source changed.
