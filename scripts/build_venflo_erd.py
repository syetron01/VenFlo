#!/usr/bin/env python3
"""Generate the presentation-ready VenFlo core ERD for draw.io.

The full schema has 30 application tables. This diagram deliberately shows the
16 core entities that carry the planner workflow (account -> project -> layout
-> compliance/simulation -> report/share). Billing, admin, quota and KB
checklist tables are appendix material, and `UserProjectMute` is unused.

Usage:
    python scripts/build_venflo_erd.py

Output:
    docs/erd/venflo-core-erd.drawio

The entity tables use a left-hand PK/FK column and deliberately omit SQL data
types so the diagram reads as a domain model, not a migration listing.
"""

from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "erd" / "venflo-core-erd.drawio"

# (name, x, y, width, [(key, field), ...])
ENTITIES = [
    ("User", 40, 40, 240, [
        ("PK", "User_ID"), ("", "User_FirstName"), ("", "User_LastName"),
        ("", "User_Email"), ("", "User_Tier"), ("", "User_Company"),
    ]),
    ("VenueType", 40, 300, 240, [
        ("PK", "Vntyp_ID"), ("", "Vntyp_Name"), ("", "Vntyp_Dimensions"),
        ("FK", "Vntyp_CreatedBy"),
    ]),
    ("Asset", 40, 480, 240, [
        ("PK", "Asset_ID"), ("", "Asset_Name"), ("", "Asset_Category"),
        ("", "Asset_IsPro"), ("FK", "Asset_CreatedBy"),
    ]),
    ("Notification", 40, 680, 240, [
        ("PK", "Notif_ID"), ("FK", "User_ID"), ("", "Notif_Type"),
        ("", "Notif_ReadFlag"),
    ]),
    ("ProjectVersion", 340, 40, 240, [
        ("PK", "ProjV_ID"), ("FK", "Proj_ID"), ("", "ProjV_Version"),
        ("", "ProjV_SafetyCompliance"),
    ]),
    ("Project", 340, 200, 250, [
        ("PK", "Proj_ID"), ("FK", "Owner_ID"), ("FK", "Vntyp_ID"),
        ("", "Proj_Name"), ("", "Proj_Status"), ("", "Proj_Occupancy"),
    ]),
    ("AssetPlacement", 340, 460, 240, [
        ("PK", "AsstP_ID"), ("FK", "Proj_ID"), ("FK", "Asset_ID"),
        ("", "AsstP_X"), ("", "AsstP_Y"), ("", "AsstP_Rotation"),
    ]),
    ("VenueCapture", 340, 700, 240, [
        ("PK", "Capture_ID"), ("FK", "Proj_ID"), ("", "Capture_Method"),
        ("", "Capture_Status"),
    ]),
    ("FireCodeRule", 660, 40, 250, [
        ("PK", "Frcode_ID"), ("", "Frcode_Title"), ("", "Frcode_Metric"),
        ("", "Frcode_Value"), ("", "Frcode_Unit"),
    ]),
    ("FireCodeArticle", 660, 300, 240, [
        ("PK", "FrcA_ID"), ("FK", "Frcode_ID"), ("", "FrcA_Section"),
        ("", "FrcA_Title"),
    ]),
    ("ComplianceViolation", 660, 480, 250, [
        ("PK", "Vltn_ID"), ("FK", "Proj_ID"), ("FK", "Frcode_ID"),
        ("", "Vltn_Severity"), ("", "Vltn_ResolvedFlag"),
    ]),
    ("CapturedPhoto", 660, 720, 240, [
        ("PK", "Photo_ID"), ("FK", "Capture_ID"), ("", "Photo_CornerLabel"),
        ("", "Photo_URL"),
    ]),
    ("SimulationRun", 980, 40, 240, [
        ("PK", "Sim_ID"), ("FK", "Proj_ID"), ("", "Sim_EventPhase"),
        ("", "Sim_RunAt"),
    ]),
    ("FlowAnalyticsReport", 980, 220, 250, [
        ("PK", "Far_ID"), ("FK", "Sim_ID"), ("", "Far_HeatmapURL"),
        ("", "Far_Rset"), ("", "Far_Aset"),
    ]),
    ("SharedLink", 980, 500, 240, [
        ("PK", "Shrlk_ID"), ("FK", "Proj_ID"), ("FK", "Far_ID"),
        ("", "Shrlk_IsActive"),
    ]),
    ("Report", 980, 680, 240, [
        ("PK", "Rprt_ID"), ("FK", "Proj_ID"), ("", "Rprt_Type"),
        ("", "Rprt_Format"), ("FK", "Rprt_SourceRun"),
    ]),
]

# (source, target, label, source cardinality, target cardinality)
# Cardinalities use draw.io's ER arrow names.
RELATIONSHIPS = [
    ("User", "Project", "owns", "ERmandOne", "ERzeroToMany"),
    ("User", "VenueType", "creates", "ERmandOne", "ERzeroToMany"),
    ("User", "Asset", "creates", "ERmandOne", "ERzeroToMany"),
    ("User", "Notification", "receives", "ERmandOne", "ERzeroToMany"),
    ("VenueType", "Project", "templates", "ERzeroToOne", "ERzeroToMany"),
    ("Project", "ProjectVersion", "snapshots", "ERmandOne", "ERzeroToMany"),
    ("Project", "AssetPlacement", "contains", "ERmandOne", "ERzeroToMany"),
    ("Asset", "AssetPlacement", "placed as", "ERmandOne", "ERzeroToMany"),
    ("Project", "VenueCapture", "captures", "ERmandOne", "ERzeroToMany"),
    ("VenueCapture", "CapturedPhoto", "has", "ERmandOne", "ERzeroToMany"),
    ("Project", "ComplianceViolation", "flags", "ERmandOne", "ERzeroToMany"),
    ("FireCodeRule", "ComplianceViolation", "cites", "ERzeroToOne", "ERzeroToMany"),
    ("FireCodeRule", "FireCodeArticle", "explained by", "ERmandOne", "ERzeroToMany"),
    ("Project", "SimulationRun", "runs", "ERmandOne", "ERzeroToMany"),
    ("SimulationRun", "FlowAnalyticsReport", "produces", "ERmandOne", "ERzeroToMany"),
    ("Project", "SharedLink", "shares", "ERmandOne", "ERzeroToMany"),
    ("FlowAnalyticsReport", "SharedLink", "optional report", "ERzeroToOne", "ERzeroToMany"),
    ("Project", "Report", "exports", "ERmandOne", "ERzeroToMany"),
    ("SimulationRun", "Report", "source run", "ERzeroToOne", "ERzeroToMany"),
]

ENTITY_STYLE = (
    "rounded=0;whiteSpace=wrap;html=1;verticalAlign=top;align=left;"
    "spacing=0;fillColor=#FFFFFF;strokeColor=#1A2B6D;strokeWidth=2;"
)
EDGE_STYLE = (
    "edgeStyle=entityRelationEdgeStyle;html=1;endArrow={end};"
    "startArrow={start};endFill=0;startFill=0;strokeWidth=1.5;"
    "strokeColor=#1A2B6D;fontSize=10;labelBackgroundColor=#FFFFFF;"
)


def html_table(name, rows):
    """Entity box: dark header, left PK/FK column, field names on the right."""
    body = "".join(
        f"<tr><td width='28'>{key}</td><td>{field}</td></tr>"
        for key, field in rows
    )
    return (
        "<table border='1' cellspacing='0' cellpadding='3' width='100%'>"
        f"<tr><td colspan='2' bgcolor='#1A2B6D'>"
        f"<font color='#FFFFFF'><b>{name}</b></font></td></tr>"
        f"{body}</table>"
    )


def entity_xml(name, x, y, width, rows):
    height = 28 + len(rows) * 20 + 4
    label = escape(html_table(name, rows), quote=False)
    return (
        f'    <mxCell id="{name}" value="{label}" style="{ENTITY_STYLE}" '
        f'vertex="1" parent="1">'
        f'<mxGeometry x="{x}" y="{y}" width="{width}" height="{height}" '
        f'as="geometry"/></mxCell>'
    )


def edge_xml(index, source, target, label, start, end):
    style = EDGE_STYLE.format(start=start, end=end)
    return (
        f'    <mxCell id="rel{index}" value="{escape(label, quote=False)}" '
        f'style="{style}" edge="1" parent="1" source="{source}" target="{target}">'
        f'<mxGeometry relative="1" as="geometry"/></mxCell>'
    )


def build_xml():
    cells = [entity_xml(*entity) for entity in ENTITIES]
    edges = [
        edge_xml(index, source, target, label, start, end)
        for index, (source, target, label, start, end) in enumerate(RELATIONSHIPS, 1)
    ]
    return f'''<mxfile host="app.diagrams.net" type="device">
  <diagram id="venflo-core-erd" name="VenFlo Core ERD">
    <mxGraphModel dx="1400" dy="1000" grid="1" gridSize="10" guides="1"
      tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1"
      pageWidth="1300" pageHeight="1000" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
{chr(10).join(cells)}
{chr(10).join(edges)}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
'''


def main():
    xml = build_xml()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(xml, encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} ({len(xml):,} bytes)")
    print(f"{len(ENTITIES)} entities, {len(RELATIONSHIPS)} relationships")


if __name__ == "__main__":
    main()
