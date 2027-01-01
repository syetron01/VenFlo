# VenFlo — Admin Fire Code Rules Reference (RA 9514 RIRR 2019)

Complete table of the **16 built-in statutory Fire Code rules** stored in `FireCodeRule` and managed in **Admin → Fire Code Rules**, verified against the official 448-page BFP publication (`RA9514-RIRR-rev-2019.pdf`).

> **Statutory Legal Basis:** Republic Act No. 9514 (Fire Code of the Philippines of 2008) & its 2019 Revised Implementing Rules and Regulations (RIRR).  
> **Official BFP Source:** https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/

---

## Built-In Admin Fire Code Rules (16 Rules)

| # | Category | Rule Title | Metric Key | Operator & Value | Unit | Occupancy Scope | RA 9514 RIRR 2019 Citation | Compliance Level | Description / How Enforced |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | Building Design | Minimum Exit Width | `Exit_Width_Min` | `>= 0.91` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.5.3 para E` | `mandatory` | Door openings require at least `0.71 m` (`710 mm`) clear width at 90° open (`§10.2.5.3 para E.1`) and max `1.22 m` single leaf (`para E.2`). General means of egress minimum is `0.915 m` (`§10.2.5.2 para F`). |
| 2 | Building Design | Minimum Aisle Width | `Aisle_Width_Min` | `>= 1.12` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.8.2 para D` | `mandatory` | Exit access corridors serving `>= 50` persons require `>= 1.12 m` (`1,120 mm`) clear width (`§10.2.8.2 para D`). General means of egress minimum is `0.915 m` (`§10.2.5.2 para F`) when occupancy `< 50`. |
| 3 | Egress | Exit Doorway & Landing Clearance | `Exit_Clearance_Min` | `>= 0.71` | `meters` | All | `RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.3 para E.1, E.3` | `mandatory` | Exits must remain free and unobstructed at all times (`Div. 2 para 4` & `§10.2.5.2 para H.1`), with `>= 0.71 m` clear width (`§10.2.5.3 para E.1`) and level doorway landing clearance equal to the widest door leaf (`§10.2.5.3 para E.3`). |
| 4 | Occupancy | Occupant Load Factor — Assembly, Concentrated | `Occupant_Load_Factor` | `>= 0.65` | `sqm/person` | `A-1` | `RA 9514 RIRR 2019 § 10.2.8.1 para 1` | `mandatory` | Assembly area of concentrated use without fixed seats (auditorium, place of worship, dance floor, lodge room): `0.65 m²` of net floor area per person. |
| 5 | Occupancy | Occupant Load Factor — Assembly, Less Concentrated | `Occupant_Load_Factor` | `>= 1.40` | `sqm/person` | `A-2` | `RA 9514 RIRR 2019 § 10.2.8.1 para 2` | `mandatory` | Assembly area of less concentrated use (conference room, dining room, drinking establishment, exhibit room, gymnasium, lounge): `1.40 m²` of net floor area per person. |
| 6 | Egress | Maximum Travel Distance to Exit | `Travel_Dist_Max` | `<= 46.0` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.8.2 para E` | `mandatory` | Total walking travel distance from any point to the nearest exit shall not exceed `46 m` without an approved, supervised automatic sprinkler system (`61 m` when sprinklered), measured per `§10.2.5.2 para J`. |
| 7 | Fire Systems | Fire Extinguisher Travel Distance — RIRR Outer Ceiling | `Extinguisher_Spacing_Max` | `<= 15.0` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)` | `mandatory` | Outer travel-distance ceiling for portable extinguishers (`15/12/10 m` Class A low/moderate/high per Table 7; `10 m` Class B per Table 8, higher-rated up to `15 m`; `15 m` Class D). Within `15 m` warns for field rating/hazard verification. |
| 8 | Fire Systems | Fire Extinguisher Travel Distance — Strict Limit | `Extinguisher_Travel_Strict_Max` | `<= 10.0` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)` | `mandatory` | Strictest RIRR 2019 travel-distance limit (`10 m` for high-hazard Class A `4-A` and all Class B rows `5-B/10-B/40-B`). Used as the placement target by Auto Arrange / Auto Resolve. |
| 9 | Building Design | Dead-End Corridor Limit | `DeadEnd_Corridor_Max` | `<= 6.0` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.5.2 para I` | `mandatory` | No dead-end pocket, hallway, corridor, passageway, or court shall exceed `6.0 m` in depth (`§10.2.5.2 para I`); assembly dead-end aisles shall not exceed `6.1 m` (`§10.2.8.2 para H.2.d`). |
| 10 | Building Design | Seating Row Clear Accessway | `Seating_Row_Clearance_Min` | `>= 0.305` | `meters` | All | `RA 9514 RIRR 2019 § 10.2.8.2 para H.1.a` | `mandatory` | Clear aisle accessway between rows of seating shall be not less than `305 mm` (`0.305 m`), increased by `7.6 mm` for every seat over `14` up to `560 mm` max. |
| 11 | Egress | Egress Capacity Factor (Level Doors) | `Egress_Capacity_Per_Person` | `>= 5.0` | `mm/person` | All | `RA 9514 RIRR 2019 § 10.2.5.2 para C (Table 1)` | `mandatory` | Combined clear width of level exit doors/passageways must provide at least `5.0 mm/person`, with the main exit sized for `1/2` and other exits for `2/3` of total occupant load (`§10.2.8.2 para C`). |
| 12 | Egress | Outward Exit Door Swing Threshold | `Exit_Door_Swing_Min_Occ` | `>= 50` | `persons` | All | `RA 9514 RIRR 2019 § 10.2.5.3 para B.1` | `mandatory` | Exit and entrance doors serving a room or area with an occupant load of `50` or more persons must swing in the direction of egress travel. |
| 13 | Fire Systems | Automatic FDAS Occupancy Threshold | `FDAS_Auto_Occupancy_Max` | `<= 300` | `persons` | All | `RA 9514 RIRR 2019 § 10.2.8.8 para D.1` | `mandatory` | Places of assembly exceeding `300` occupants require automatic fire detection and alarm systems (FDAS) in addition to manual pull stations. |
| 14 | Fire Systems | Automatic Sprinkler Occupancy Threshold | `Sprinkler_Assembly_Occupancy_Max` | `<= 300` | `persons` | All | `RA 9514 RIRR 2019 § 10.2.8.8 para E.2` | `mandatory` | Assembly buildings or structures exceeding `300` occupants require an approved, supervised automatic sprinkler system (`150+` for live-entertainment bars, dance halls, or festival seating under `para E.1`). |
| 15 | Fire Systems | Exhibition Space Sprinkler Area Threshold | `Sprinkler_Exhibit_Area_Max` | `<= 1394` | `sqm` | All | `RA 9514 RIRR 2019 § 10.2.8.15 para C` | `mandatory` | Exhibition and display areas exceeding `1,394 m²` require an approved, supervised automatic sprinkler system. |
| 16 | Fire Systems | Wet Standpipe Occupancy Threshold | `Standpipe_Assembly_Occupancy_Max` | `<= 1000` | `persons` | All | `RA 9514 RIRR 2019 § 10.2.6.8 para B.1` | `mandatory` | Assembly occupancies exceeding `1,000` occupants require a wet standpipe system. |

---

## Additional Derived Statutory Checks (Engine-Evaluated, Formula-Based)

These two statutory checks are also evaluated automatically by the Compliance Engine on every run, based on multi-tier thresholds rather than a single DB threshold:

| Rule ID | Title | Statutory Thresholds | RA 9514 RIRR 2019 Citation |
|---|---|---|---|
| `d1` | Number of Exits | `>= 2` exits (`<= 500` occupants); `>= 3` exits (`501–1,000` occupants); `>= 4` exits (`> 1,000` occupants) | `RA 9514 RIRR 2019 § 10.2.8.2 para B & § 10.2.5.2 para G.1–G.2` |
| `d2` | Exit Separation (Remoteness) | Straight-line distance between nearest edges of exit doors: `>= 1/2` max overall diagonal (unsprinklered) or `>= 1/3` diagonal (approved, supervised sprinklered) | `RA 9514 RIRR 2019 § 10.2.5.2 para H.4 (b, c, e)` |
