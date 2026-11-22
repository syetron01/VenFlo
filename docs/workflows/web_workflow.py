"""Build the VenFlo workflow with the six requested symbols.

Run with Python 3.10+: python docs/workflows/web_workflow.py
The draw.io document and its per-page paste models come from the same graph.
"""

from collections import Counter, defaultdict
from dataclasses import dataclass
from html import escape
from pathlib import Path
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
STEP, LANE = 106, 235
SIZES = {"out": (160, 50), "in": (169, 50), "ask": (166, 70),
         "db": (156, 56), "start": (104, 42), "end": (104, 42),
         "from": (88, 46), "to": (88, 46)}
STYLES = {
    "out": "rounded=0;", "in": "shape=parallelogram;size=0.12;perimeter=parallelogramPerimeter;",
    "ask": "rhombus;perimeter=rhombusPerimeter;", "db": "shape=cylinder3;boundedLbl=1;size=10;spacingTop=7;",
    "start": "ellipse;perimeter=ellipsePerimeter;", "end": "ellipse;perimeter=ellipsePerimeter;",
    "from": "shape=offPageConnector;size=0.20;", "to": "shape=offPageConnector;size=0.20;",
}


def O(s): return ("out", s)
def I(s): return ("in", s)
def W(s): return ("db", s)
def Q(s, yes=(), no=()): return ("ask", s, yes, no)
def TO(code): return ("to", code)
def FROM(code): return ("from", code)
def AT(key): return ("at", key)
def BACK(key): return ("back", key)


TARGET = dict(A="3.2", B="3.1", C="3.3", L="3.4", V="3.5", S="3.6", F="3.7",
              R="3.7", H="3.8", U="3.8", N="3.9", T="4.1", E="3.1", K="3.4",
              M="4.2", P="4.3", D="4.4", W="4.5", G="4.1", J="3.1", Y="3.6")

# Each top-level tuple within a page is a vertically arranged flow. Separate
# flows share a page only when they are alternative entrances from other pages.
PAGES = [
 ("3.1", "Web access and planner dashboard", [
  ([("start", "START"),
    Q("Shared link?", [TO("U")]),
    Q("Have account?", [], [
        AT("register"), I("Enter registration"), Q("Accepted?", [W("Save account")],
                                                    [O("Show error"), BACK("register")])]),
    Q("Already signed in?", [], [
        AT("login"), I("Enter credentials"), Q("Accepted?", [], [O("Show error"), BACK("login")])]),
    Q("Admin account?", [TO("T")]),
    AT("dashboard"), O("Show dashboard"),
    AT("menu"), I("Choose action"),
    Q("Open projects?", [TO("A")]),
    Q("Open utilities?", [TO("N")]),
    Q("Sign out?", [I("Click sign out"), O("Show landing page")], [BACK("menu")]),
    AT("end"), ("end", "END")], [("B", "dashboard"), ("E", "end"), ("J", "login")]),
 ]),
 ("3.2", "Projects and setup", [
  ([FROM("A"), AT("list"), O("Show projects"), I("Choose project action"),
    Q("Create project?", [
       AT("setup"), I("Enter project details"),
       Q("Custom setup?", [
          I("Choose optional template"), Q("Accepted?", [W("Save project and version"), TO("L")],
                                                    [O("Show form error"), BACK("setup")])]),
       Q("Premium?", [], [O("Show Premium gate"), BACK("setup")]),
       Q("AI setup?", [
          I("Choose optional template"),
          Q("Accepted?", [], [O("Show form error"), BACK("setup")]),
          W("Save project and version"),
          Q("Template chosen?", [
             Q("Solver succeeded?", [W("Save initial placements")],
                                      [O("Show solver error"), TO("L")])],
             [I("Describe room"), O("Show assistant draft")]),
          O("Show layout review"), TO("L")]),
       I("Choose capture source"), Q("Accepted?", [W("Save project and version"), TO("C")],
                                                  [O("Show form error"), BACK("setup")])]),
    Q("Open existing?", [I("Select project"), TO("L")]),
    Q("Edit details?", [
       I("Enter changes"), Q("Accepted?", [W("Update project"), O("Show saved details")],
                                          [O("Show form error")]), BACK("list")]),
    Q("Duplicate?", [
       I("Select source project"), Q("Copied?", [W("Save project copy"), O("Show copied project")],
                                              [O("Show copy error")]), BACK("list")]),
    Q("Remove project?", [
       I("Confirm removal"), Q("Accepted?", [W("Mark project deleted")], [O("Show removal error")]),
       BACK("list")]), TO("B")], []),
 ]),
 ("3.3", "Photo and blueprint capture", [
  ([FROM("C"), I("Select source"),
    Q("Venue photos?", [
       AT("photos"), I("Upload four photos"), Q("Photos usable?", [],
          [O("Show upload issue"), BACK("photos")]),
       AT("scale"), I("Set scale reference"), Q("Scale confirmed?", [W("Save calibration")],
          [O("Show scale issue"), BACK("scale")]),
       AT("generate"), I("Request floor plan"), Q("Draft usable?", [O("Show measured draft")], [
          O("Show capture issue"), Q("Trace walls?", [I("Mark wall outlines"), W("Save wall traces"),
                                                      BACK("generate")], [BACK("photos")])]),
       Q("Use dimensions?", [I("Confirm dimensions"), W("Save room dimensions"),
                             O("Show layout review"), TO("L")], [BACK("scale")])],
      [AT("blueprint"), I("Upload blueprint"),
       Q("Paper photo?", [I("Mark corners and size")]),
       Q("Analysis succeeded?", [W("Save blueprint draft")], [O("Show analysis error"), BACK("blueprint")]),
       AT("review"), O("Show draft and source"),
       Q("Draft blocked?", [I("Correct draft or labels"), W("Save draft revision"), BACK("review")]),
       Q("Approve draft?", [I("Confirm plan")], [I("Revise or replace"), BACK("blueprint")]),
       Q("Apply accepted?", [W("Save approved plan"), TO("L")],
                             [O("Show apply error"), BACK("review")])])], []),
 ]),
 ("3.4", "Layout editor and project tools", [
  ([FROM("L"), AT("editor"), O("Show layout editor"),
    AT("tools"), I("Choose project tool"),
    Q("Edit layout?", [
       AT("edit"), Q("Edit structure?", [I("Edit venue geometry")], [I("Place or move assets")]),
       Q("Autosave succeeded?", [W("Save layout edits")], [O("Show unsaved edit"), BACK("edit")]),
       BACK("tools")]),
    Q("Use layout assistance?", [
       AT("assist"), Q("Use Auto-Arrange?", [I("Request Auto-Arrange")], [I("Enter layout request")]),
       O("Show layout preview"),
       Q("Apply preview?", [
          Q("Preview current?", [], [O("Show updated preview"), BACK("assist")]),
          Q("Apply succeeded?", [W("Save layout changes"), O("Show saved checks"),
                                 Q("Undo changes?", [W("Restore previous layout")])],
                                [O("Show apply error")])]), BACK("tools")]),
    Q("Save version?", [
       O("Show version changes"), I("Name version"), Q("Saved?", [W("Save project version")],
                                                                    [O("Show save error")]), BACK("tools")]),
    Q("View history?", [O("Show saved versions"), Q("Export history?", [
       Q("Premium?", [O("Download version CSV")], [O("Show Premium gate")])]), BACK("tools")]),
    Q("Check compliance?", [TO("V")]),
    Q("Run simulation?", [TO("S")]),
    Q("View analytics?", [TO("F")]),
    Q("Open reports?", [TO("R")]),
    Q("Share layout?", [TO("H")]), TO("B")], [("K", "editor")]),
 ]),
 ("3.5", "Constraint analysis", [
  ([FROM("V"), AT("checks"), O("Show check inputs"),
    Q("Confirm occupancy?", [I("Set occupancy class"), W("Save classification")]),
    Q("Use live auditor?", [I("Enable auditor")], [I("Request check")]),
    Q("Check returned?", [W("Save check findings")], [O("Show check error"), BACK("checks")]),
    O("Show status and score"),
    Q("Review clearances?", [O("Show clearance results")]),
    Q("Trace egress?", [Q("Route available?", [O("Show egress trace")], [O("Show route issue")])]),
    Q("Ask about rules?", [I("Enter rule question"), O("Show cited answer")]),
    Q("Auto-resolve?", [
       Q("Premium?", [], [O("Show Premium gate"), BACK("checks")]),
       O("Show proposed fixes"), I("Select fixes"), Q("Apply fixes?", [
          Q("Apply succeeded?", [W("Save fixes"), O("Show updated findings"),
             Q("Undo fixes?", [W("Restore previous layout")]), BACK("checks")],
             [O("Show apply error"), BACK("checks")])])]),
    Q("Export audit?", [Q("Premium?", [O("Download preliminary PDF")], [O("Show Premium gate")])]),
    Q("Open reports?", [TO("R")]), TO("K")], []),
 ]),
 ("3.6", "Simulation and playback", [
  ([FROM("S"), Q("Premium?", [], [O("Show Premium gate"), TO("K")]),
    AT("config"), O("Show available scenarios"), I("Choose scenario"), I("Set crowd and timing"),
    Q("Valid setup?", [], [O("Show setup issue"), BACK("config")]),
    Q("Notify on finish?", [I("Enable notification")]),
    I("Start simulation"), AT("status"), O("Show job status"),
    Q("Cancel requested?", [I("Request cancellation")]),
    Q("Job finished?", [], [BACK("status")]),
    Q("Run succeeded?", [W("Save run and analytics"), O("Show replay and caveats")],
                       [O("Show failure or cancel"), Q("Retry?", [BACK("config")], [TO("K")])]),
    Q("View analytics?", [TO("F")], [TO("K")])], [("Y", "config")]),
 ]),
 ("3.7", "Analytics and reports", [
  ([FROM("F"), Q("Premium?", [], [O("Show Premium gate"), TO("K")]),
    Q("Saved run?", [], [O("Show layout only"),
                         Q("Open simulation?", [TO("Y")], [TO("K")])]), I("Select run"),
    Q("Layout matches?", [O("Show heatmap and charts")], [O("Show stale results")]),
    Q("Toggle heatmap?", [I("Set overlay visibility")]),
    Q("Export run CSV?", [O("Download run CSV")]),
    Q("Export Heat Map PDF?", [
       Q("Report generated?", [W("Save report record"), O("Download Heat Map PDF")],
                             [O("Show export error")])]), TO("K")], []),
  ([FROM("R"), AT("reports"), O("Show reports and history"),
    Q("Generate report?", [
       Q("Premium?", [I("Select report and format"),
                      Q("Report generated?", [W("Save report record"), O("Download report")],
                                            [O("Show report error")])],
                     [O("Show Premium gate")]), BACK("reports")]),
    Q("Open saved report?", [I("Select saved report"),
        Q("File available?", [O("Download saved file")], [O("Show download error")]), BACK("reports")]),
    TO("K")], []),
 ]),
 ("3.8", "Share Layout and responder brief", [
  ([FROM("H"), AT("share"), O("Show Share Layout"),
    Q("Active link?", [], [I("Set optional passcode"), Q("Link created?", [W("Save share link")],
                                                             [O("Show link error"), BACK("share")])]),
    O("Show URL and QR"),
    Q("Download poster?", [O("Download QR poster")]),
    Q("Edit passcode?", [I("Enter or clear passcode"), Q("Saved?", [W("Update passcode")],
                                                                  [O("Show save error")])]),
    Q("Replace link?", [I("Confirm replacement"), Q("Created?", [W("Replace active link"), BACK("share")],
                                                               [O("Show link error")])]),
    Q("Revoke link?", [I("Confirm revocation"), Q("Revoked?", [W("Revoke active link")],
                                                             [O("Show revoke error")])]), TO("K")], []),
  ([FROM("U"), I("Open link or QR"), Q("Link active?", [], [O("Show invalid link"), TO("E")]),
    Q("Passcode required?", [
       AT("pass"), I("Enter passcode"), Q("Passcode valid?", [],
          [O("Show access error"), Q("Retry allowed?", [BACK("pass")], [TO("E")])])]),
    O("Show responder brief"), TO("E")], []),
 ]),
 ("3.9", "Planner utilities", [
  ([FROM("N"), I("Choose utility"),
    Q("View notifications?", [
       O("Show notifications"), I("Select notice"),
       Q("Regulatory update?", [
          Q("Apply update?", [I("Select projects"), Q("Recheck succeeded?",
             [W("Save findings and receipt"), O("Show recheck results")], [O("Show recheck error")])])],
          [Q("Mark or dismiss?", [I("Choose notice action"), W("Update notifications")])]), TO("B")]),
    Q("View Fire Code?", [I("Search or select article"), O("Show reference"),
                         Q("Toggle pin?", [I("Toggle article pin"), W("Save article pin")]), TO("B")]),
    Q("View guidelines?", [O("Show filing checklist"),
                          Q("Toggle item?", [I("Select checklist item"), W("Save checklist status")]), TO("B")]),
    Q("Edit account?", [I("Enter profile details"), Q("Accepted?", [W("Save profile")],
                                                                   [O("Show profile error")]), TO("B")]),
    Q("Edit preferences?", [I("Set preferences"), Q("Accepted?", [W("Save preferences")],
                                                                 [O("Show save error")])]), TO("B")], []),
 ]),
 ("4.1", "Admin challenge and dashboard", [
  ([FROM("T"), Q("Challenge required?", [
     AT("code"), O("Show demo challenge"), I("Enter Manila code"),
     Q("Code accepted?", [],
        [Q("Challenge expired?", [O("Show sign-in"), TO("J")],
                                [O("Show code error"), BACK("code")])])]),
    AT("dashboard"), O("Show admin dashboard"), AT("menu"), I("Choose admin tool"),
    Q("Accounts or logs?", [TO("M")]),
    Q("Edit Fire Code?", [TO("P")]),
    Q("Manage catalog?", [TO("D")]),
    Q("Settings or profile?", [TO("W")]),
    Q("Sign out?", [I("Click sign out"), O("Show landing page"), TO("E")], [BACK("menu")])],
   [("G", "dashboard")]),
 ]),
 ("4.2", "Accounts and system logs", [
  ([FROM("M"), I("Choose admin module"), Q("Open accounts?", [
       O("Show account directory"), I("Select account action"),
       Q("View audit trail?", [O("Show account activity"), TO("G")]),
       Q("Create account?", [I("Enter name and role"), Q("Accepted?", [W("Save account")],
                                                                      [O("Show create error")]), TO("G")]),
       Q("Block or unblock?", [I("Select status"), Q("Accepted?", [W("Update account status")],
                                                                  [O("Show update error")]), TO("G")]),
       Q("Reassign role?", [I("Choose role"), O("Close without saving")]), TO("G")],
      [O("Show system logs"), I("Filter loaded logs"),
       Q("View details?", [O("Show log details")]),
       Q("Export CSV?", [O("Download filtered CSV")]),
       Q("Edit alert threshold?", [I("Set alert threshold"), O("Show local setting")]),
       Q("Flush logs?", [I("Type confirmation"), O("Keep logs unchanged")]), TO("G")])], []),
 ]),
 ("4.3", "Fire Code rule management", [
  ([FROM("P"), AT("rules"), O("Show current rules"),
    Q("Edit values?", [I("Enter rule values"), O("Show staged changes"),
       Q("Commit changes?", [I("Confirm commit"),
          Q("Commit accepted?", [W("Save rules and notices"), O("Show updated rules")],
                                [O("Show commit error"), BACK("rules")])])]),
    Q("View version summary?", [O("Show rule versions")]),
    Q("Roll back rule?", [I("Confirm first-rule rollback"),
       Q("Rollback succeeded?", [W("Restore previous value")], [O("Close rollback dialog")])]), TO("G")], []),
 ]),
 ("4.4", "Assets and venue templates", [
  ([FROM("D"), I("Select catalog tab"),
    Q("Manage assets?", [
       O("Show asset catalog"), I("Choose asset action"),
       Q("Create or edit?", [I("Enter asset properties"),
          Q("Accepted?", [W("Save catalog asset")], [O("Show asset error")]), TO("G")]),
       Q("Delete asset?", [I("Confirm deletion"),
          Q("Deletion accepted?", [W("Delete catalog asset")], [O("Show conflict or error")])]), TO("G")],
      [O("Show venue templates"), I("Choose template action"),
       Q("Create or edit?", [I("Set venue geometry"),
          Q("Accepted?", [W("Save venue template")], [O("Show venue error")]), TO("G")]),
       Q("Duplicate template?", [I("Select template"),
          Q("Copied?", [W("Save template copy")], [O("Show copy error")]), TO("G")]),
       Q("Delete template?", [I("Confirm deletion"),
          Q("Accepted?", [W("Delete venue template")], [O("Show delete error")])]), TO("G")])], []),
 ]),
 ("4.5", "Health, settings and profile", [
  ([FROM("W"), I("Select settings tool"),
    Q("View health?", [I("Refresh probes"), Q("Probes healthy?", [O("Show healthy probes")],
                                                              [O("Show probe issue")]), TO("G")]),
    Q("Edit profile?", [I("Enter profile details"), Q("Accepted?", [W("Save admin profile")],
                                                                   [O("Show profile error")]), TO("G")]),
    Q("View sign-in info?", [O("Show demo code info")], [I("Set system preferences"),
                                                       O("Show settings state")]), TO("G")], []),
 ]),
]


@dataclass
class Shape:
    id: str
    kind: str
    label: str
    x: int
    y: int
    code: str = ""

    @property
    def size(self): return SIZES[self.kind]

    def port(self, side):
        w, h = self.size
        return (self.x+(w//2 if side == "R" else -w//2 if side == "L" else 0),
                self.y+(h//2 if side == "B" else -h//2 if side == "T" else 0))


@dataclass
class Tip:
    xy: tuple
    shape: str = ""
    side: str = ""
    caption: str = ""
    via: int | None = None

    @property
    def key(self): return self.shape or self.xy


@dataclass
class Wire:
    source: Tip
    target: Tip
    points: list
    label_at: tuple | None


def simplify(points):
    result = []
    for p in points:
        if result and result[-1] == p:
            continue
        if len(result) >= 2:
            a, b = result[-2:]
            if ((a[0] == b[0] == p[0] and min(a[1], p[1]) <= b[1] <= max(a[1], p[1]))
                or (a[1] == b[1] == p[1] and min(a[0], p[0]) <= b[0] <= max(a[0], p[0]))):
                result.pop()
        result.append(p)
    return result


def terminal(seq):
    return bool(seq and (seq[-1][0] in {"back", "to", "end"} or
                         seq[-1][0] == "ask" and all(terminal(s) for s in seq[-1][2:])))


def arms(yes, no):
    # Keep the continuing trunk vertical when a branch exits the page or loops.
    if (terminal(yes) and not terminal(no)) or (not yes and no and not terminal(no)):
        return ("No", no), ("Yes", yes)
    return ("Yes", yes), ("No", no)


def lanes(seq):
    result = 1
    for node in seq:
        if node[0] == "ask":
            (_, down), (_, side) = arms(*node[2:])
            result = max(result, lanes(down) + lanes(side))
    return result


class Page:
    def __init__(self, figure, title, blocks):
        self.figure, self.title = figure, title
        self.shapes, self.wires = [], []
        self.xmax, self.ymax = 0, 0
        left = 42
        for seq, landings in blocks:
            self.anchors, self.returns, self.return_rows = {}, [], Counter()
            self.block_x = left + (250 if landings else 128)
            end, _ = self.flow(seq, self.block_x, 68, None)
            assert end is None, (figure, "unfinished branch")
            self.add_returns()
            for code, anchor in landings:
                target = self.anchors[anchor]
                incoming = self.place("from", code, self.block_x-204, target.xy[1])
                self.wire(self.tip(incoming, "R"), target)
            left = self.block_x + lanes(seq)*LANE
        self.w, self.h = self.xmax+38, self.ymax+43
        self.verify_geometry()

    def place(self, kind, label, x, y):
        code = label if kind in {"from", "to"} else ""
        if kind == "to":
            label = f"{code} · {TARGET[code]}"
        elif kind == "from":
            label = f"{code} · In"
        node = Shape(f"n{len(self.shapes)+1}", kind, label, x, y, code)
        self.shapes.append(node)
        self.xmax = max(self.xmax, node.port("R")[0])
        self.ymax = max(self.ymax, node.port("B")[1])
        return node

    @staticmethod
    def tip(node, side, caption="", via=None):
        return Tip(node.port(side), node.id, side, caption, via)

    def wire(self, a, b, route=None):
        if a.key == b.key and not route:
            return
        x, y = a.xy
        ex, ey = b.xy
        if route is None:
            if a.side == "R":
                vx = ex if a.via is None else a.via
                route = [(vx, y), (vx, ey)]
            elif x != ex and y != ey:
                # Join in the gap directly above the destination shape/rail.
                mid = ey-10 if b.shape else ey
                route = [(x, mid), (ex, mid)]
            else:
                route = []
        pts = simplify([a.xy, *route, b.xy])
        assert len(pts) >= 2, (self.figure, a, b)
        cap = None
        if a.caption:
            (x1, y1), (x2, y2) = pts[:2]
            cap = ((x1+x2)/2, y1-10) if y1 == y2 else (x1+14, y1+min(12, (y2-y1)/2))
        self.wires.append(Wire(a, b, pts, cap))
        self.xmax = max(self.xmax, *(x for x, _ in pts))
        self.ymax = max(self.ymax, *(y for _, y in pts))

    def flow(self, seq, x, y, tip):
        for index, data in enumerate(seq):
            kind, label, *detail = data
            if kind == "at":
                assert tip is not None and label not in self.anchors
                target = Tip((x, y-STEP//2))
                self.wire(tip, target)
                self.anchors[label] = target
                tip = target
                continue
            if kind == "back":
                assert tip is not None and index == len(seq)-1
                self.returns.append((tip, label))
                return None, y
            node = self.place(kind, label, x, y)
            if tip is not None:
                self.wire(tip, self.tip(node, "T"))
            else:
                assert kind in {"start", "from"}, (self.figure, node)
            if kind in {"to", "end"}:
                assert index == len(seq)-1
                return None, y+STEP
            if kind != "ask":
                tip, y = self.tip(node, "B"), y+STEP
                continue

            (down_label, down), (side_label, side) = arms(*detail)
            side_x = x+lanes(down)*LANE
            down_tip, down_y = self.flow(down, x, y+STEP, self.tip(node, "B", down_label))
            side_tip, side_y = self.flow(side, side_x, y+STEP, self.tip(node, "R", side_label, side_x))
            next_y = max(down_y, side_y)
            tips = [t for t in (down_tip, side_tip) if t is not None]
            if not tips:
                assert index == len(seq)-1, (self.figure, data, seq[index+1])
                return None, next_y
            if len(tips) == 1 and tips[0].xy[0] == x:
                tip = tips[0]
            else:
                tip = Tip((x, next_y-STEP//2))
                for branch in tips:
                    self.wire(branch, tip)
            y = next_y
        return tip, y

    def add_returns(self):
        anchor_rails = {key: self.block_x-104-index*13 for index, key in enumerate(
                        dict.fromkeys(key for _, key in self.returns))}
        for source, key in self.returns:
            dest = self.anchors[key]
            x, y = source.xy
            row = (y-68+STEP//2)//STEP*STEP+68
            # Leave the shape in the clear strip between rows.
            slot = self.return_rows[row]
            self.return_rows[row] += 1
            exit_y = max(y+5, row+40+slot*5)
            rail, vx = anchor_rails[key], source.via if source.via is not None else x
            self.wire(source, dest, [(vx, y), (vx, exit_y), (rail, exit_y), (rail, dest.xy[1])])

    def verify_geometry(self):
        for wire in self.wires:
            for (x1, y1), (x2, y2) in zip(wire.points, wire.points[1:]):
                assert x1 == x2 or y1 == y2, (self.figure, wire)
                for n in self.shapes:
                    if n.id in {wire.source.shape, wire.target.shape}:
                        continue
                    l, r, t, b = n.port("L")[0], n.port("R")[0], n.port("T")[1], n.port("B")[1]
                    hit = ((l < x1 < r and max(y1,y2) > t and min(y1,y2) < b) if x1 == x2 else
                           (t < y1 < b and max(x1,x2) > l and min(x1,x2) < r))
                    assert not hit, (self.figure, n.label, wire)


def validate(pages):
    by_code = {}
    crossed = []
    start = end = None
    graph = defaultdict(set)
    for page in pages:
        edges_in, edges_out = defaultdict(list), defaultdict(list)
        for wire in page.wires:
            if wire.target.shape:
                edges_in[wire.target.shape].append(wire)
            if wire.source.shape:
                edges_out[wire.source.shape].append(wire)
            graph[(page.figure, wire.source.key)].add((page.figure, wire.target.key))
        for n in page.shapes:
            key = (page.figure, n.id)
            incoming, outgoing = edges_in[n.id], edges_out[n.id]
            expected = {"ask": (1, 2), "start": (0, 1), "end": (1, 0),
                        "from": (0, 1), "to": (1, 0)}.get(n.kind, (1, 1))
            assert (len(incoming), len(outgoing)) == expected, (page.figure, n.label, expected)
            if n.kind == "ask":
                assert {edge.source.caption for edge in outgoing} == {"Yes", "No"}, (page.figure, n.label)
            elif n.kind == "start":
                assert start is None
                start = key
            elif n.kind == "end":
                assert end is None
                end = key
            elif n.kind == "from":
                assert n.code not in by_code and TARGET[n.code] == page.figure
                by_code[n.code] = key
            elif n.kind == "to":
                crossed.append((key, n.code))
            assert len(n.label.split()) <= 5, (page.figure, n.label)
    assert start and end and set(by_code) == {c for _, c in crossed} == set(TARGET)
    for key, code in crossed:
        target = by_code[code]
        assert key[0] != target[0]
        graph[key].add(target)
    reverse = defaultdict(set)
    for u, children in graph.items():
        for v in children:
            reverse[v].add(u)

    def reached(start, g):
        seen, stack = {start}, [start]
        while stack:
            for step in g.get(stack.pop(), ()):
                if step not in seen:
                    seen.add(step)
                    stack.append(step)
        return seen

    forward, backward = reached(start, graph), reached(end, reverse)
    assert forward == backward, (forward-backward, backward-forward)
    assert all((p.figure,n.id) in forward for p in pages for n in p.shapes)


def el(element, tag, **attrs):
    return ET.SubElement(element, tag, {k:str(v) for k,v in attrs.items()})


def geometry(cell, **attrs):
    return el(cell, "mxGeometry", **attrs, **{"as":"geometry"})


def midpoint(points):
    lengths = [abs(x2-x1)+abs(y2-y1) for (x1,y1),(x2,y2) in zip(points,points[1:])]
    rest = sum(lengths)/2
    for a,b,d in zip(points,points[1:],lengths):
        if rest <= d:
            return tuple(x+(y-x)*rest/d for x,y in zip(a,b))
        rest -= d
    return points[-1]


def diagram_model(p, linked=True):
    model = ET.Element("mxGraphModel", dict(dx=str(p.w),dy=str(p.h),grid="0",gridSize="10",
        guides="1",tooltips="1",connect="1",arrows="1",fold="1",page="0",pageScale="1",
        pageWidth=str(p.w),pageHeight=str(p.h),math="0",shadow="0"))
    root = el(model,"root")
    el(root,"mxCell",id=0)
    el(root,"mxCell",id=1,parent=0)
    ports = {"L":(0,.5),"R":(1,.5),"T":(.5,0),"B":(.5,1)}
    for index, wire in enumerate(p.wires):
        style = ("noEdgeStyle=1;rounded=0;html=1;fontFamily=Arial;fontSize=12;"
                 "strokeWidth=1.2;strokeColor=#242424;labelBackgroundColor=#ffffff;"
                 "jumpStyle=arc;jumpSize=5;"
                 + ("endArrow=block;endSize=6;" if wire.target.shape else "endArrow=none;"))
        args = {}
        for tip, attr, port in [(wire.source,"source","exit"),(wire.target,"target","entry")]:
            if tip.shape:
                args[attr] = tip.shape
                x,y = ports[tip.side]
                style += f"{port}X={x};{port}Y={y};{port}Perimeter=0;"
        edge = el(root,"mxCell",id=f"e{index+1}",parent=1,edge=1,value=wire.source.caption,style=style,**args)
        g = geometry(edge,relative=1)
        for tip, name in [(wire.source,"source"),(wire.target,"target")]:
            if not tip.shape:
                el(g,"mxPoint",x=tip.xy[0],y=tip.xy[1],**{"as":name+"Point"})
        if len(wire.points)>2:
            points = el(g,"Array",**{"as":"points"})
            for x,y in wire.points[1:-1]:
                el(points,"mxPoint",x=x,y=y)
        if wire.label_at:
            x,y = midpoint(wire.points)
            a,b = wire.label_at
            el(g,"mxPoint",x=a-x,y=b-y,**{"as":"offset"})
    for node in p.shapes:
        style = (STYLES[node.kind]+"whiteSpace=wrap;html=1;strokeWidth=1.25;fontFamily=Arial;"
                 "fontSize=14;fillColor=#ffffff;strokeColor=#242424;fontColor=#141414;")
        attrs = dict(id=node.id,value=node.label,vertex=1,parent=1,style=style)
        if linked and node.kind == "to":
            target = TARGET[node.code].replace(".","-")
            obj = el(root,"object",id=attrs.pop("id"),label=attrs.pop("value"),link=f"data:page/strict-{target}")
            cell = el(obj,"mxCell",**attrs)
        else:
            cell = el(root,"mxCell",**attrs)
        w,h = node.size
        geometry(cell,x=node.x-w//2,y=node.y-h//2,width=w,height=h)
    return model


def save_workflow(pages):
    root = ET.Element("mxfile",dict(host="app.diagrams.net",compressed="false"))
    zip_path = HERE/"VenFlo_Web_Workflow_Figure_XML.zip"
    with ZipFile(zip_path,"w") as archive:
        for p in pages:
            code = p.figure.replace(".","-")
            sheet = el(root,"diagram",id=f"strict-{code}",name=f"{p.figure} {p.title}")
            sheet.append(diagram_model(p))
            model = diagram_model(p,linked=False)
            ET.indent(model,space="  ")
            data = ET.tostring(model,encoding="utf-8")+b"\n"
            archive.writestr(ZipInfo(f"Figure-{code}.xml"),data,compress_type=ZIP_DEFLATED)
            if p.figure == "3.1":
                (HERE/"VenFlo_Web_Program_Workflow_Paste.xml").write_bytes(data)
    ET.indent(root,space="  ")
    ET.ElementTree(root).write(HERE/"VenFlo_Web_Program_Workflow.drawio",encoding="utf-8",xml_declaration=True)


def svg_node(n):
    w,h = n.size
    x,y = n.x-w//2,n.y-h//2
    if n.kind in {"start","end"}:
        shape = f'<ellipse cx="{n.x}" cy="{n.y}" rx="{w/2}" ry="{h/2}"/>'
    elif n.kind in {"in","ask","to","from"}:
        pts = {
            "in":[(x+18,y),(x+w,y),(x+w-18,y+h),(x,y+h)],
            "ask":[(n.x,y),(x+w,n.y),(n.x,y+h),(x,n.y)],
            "to":[(x,y),(x+w,y),(x+w,y+h-9),(n.x,y+h),(x,y+h-9)],
            "from":[(x,y),(x+w,y),(x+w,y+h-9),(n.x,y+h),(x,y+h-9)],
        }[n.kind]
        shape = '<polygon points="'+" ".join(f"{a},{b}" for a,b in pts)+'"/>'
    elif n.kind == "db":
        shape = (f'<path d="M{x},{y+9} a{w/2},9 0 0 1 {w},0 v{h-18} '
                 f'a{w/2},9 0 0 1 {-w},0 Z M{x},{y+9} a{w/2},9 0 0 0 {w},0"/>')
    else:
        shape = f'<rect x="{x}" y="{y}" width="{w}" height="{h}"/>'
    margin = {"ask":31,"in":19,"to":6,"from":6}.get(n.kind,8)
    top = 7 if n.kind == "db" else 0
    bottom = 6 if n.kind in {"to","from"} else 0
    label = (f'<foreignObject x="{x+margin}" y="{y+top}" width="{w-2*margin}" height="{h-top-bottom}">'
             f'<div class="label">{escape(n.label)}</div></foreignObject>')
    body = f'<g class="node">{shape}{label}</g>'
    return f'<a href="#figure-{TARGET[n.code]}">{body}</a>' if n.kind == "to" else body


def preview_wire(wire, vertical):
    points = wire.points
    path = [f"M{points[0][0]} {points[0][1]}"]
    for (x1,y1),(x2,y2) in zip(points,points[1:]):
        if y1 == y2:
            direction = 1 if x2>x1 else -1
            crossings = sorted({x for x,low,high in vertical
                                if min(x1,x2)+5 < x < max(x1,x2)-5 and low < y1 < high},
                               reverse=direction<0)
            last = x1
            for x in crossings:
                if abs(x-last) < 8:
                    continue
                path.append(f"L{x-3*direction} {y1} Q{x} {y1-7} {x+3*direction} {y1}")
                last = x
        path.append(f"L{x2} {y2}")
    return " ".join(path)


def write_preview(pages):
    sections, nav = [], []
    for p in pages:
        page_id, arrow = f"figure-{p.figure}", f"arrow-{p.figure}"
        nav.append(f'<option value="{page_id}">{p.figure} {escape(p.title)}</option>')
        bits = [f'<section id="{page_id}"><h2>{p.figure} {escape(p.title)}</h2>',
                f'<div class="canvas"><svg width="{p.w}" height="{p.h}" viewBox="0 0 {p.w} {p.h}">',
                f'<defs><marker id="{arrow}" markerWidth="7" markerHeight="7" refX="6" refY="3.5" '
                'orient="auto"><path d="M0 0L6 3.5L0 7Z" fill="#242424"/></marker></defs>']
        vertical = [(x1,min(y1,y2),max(y1,y2)) for w in p.wires
                    for (x1,y1),(x2,y2) in zip(w.points,w.points[1:]) if x1 == x2]
        for wire in p.wires:
            path = preview_wire(wire,vertical)
            marker = f' marker-end="url(#{arrow})"' if wire.target.shape else ""
            bits.append(f'<path class="wire" d="{path}"{marker}/>')
        for wire in p.wires:
            if wire.label_at:
                x,y = wire.label_at
                bits.append(f'<text class="branch" x="{x}" y="{y}">{wire.source.caption}</text>')
        bits.extend(svg_node(n) for n in p.shapes)
        bits.append("</svg></div></section>")
        sections.append("\n".join(bits))
    text = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VenFlo web program workflow</title>
<style>
body{margin:0;color:#141414;background:#f2f2f2;font:15px Arial,sans-serif}
header{position:sticky;z-index:2;top:0;background:white;border-bottom:1px solid #ccc;padding:16px 24px}
h1{font-size:22px;margin:0 0 10px}h2{font-size:17px;margin:0 0 12px}
nav{display:flex;gap:12px;flex-wrap:wrap;align-items:center}select{font:inherit;padding:5px}
main{margin:16px 24px}section{margin-bottom:24px}.canvas{overflow:auto;background:white}
svg{display:block}.node{fill:white;stroke:#242424;stroke-width:1.25}
.label{color:#141414;text-align:center;font:14px/1.17 Arial,sans-serif;height:100%;display:block;align-content:center}
.wire{fill:none;stroke:#242424;stroke-width:1.2}
.branch{font:12px Arial,sans-serif;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:white;stroke-width:3.5px;stroke-linejoin:round}
</style>
<header><h1>VenFlo web program workflow</h1><nav><label for="page">Figure</label><select id="page">""" + "\n".join(nav) + """</select>
<a href="VenFlo_Web_Program_Workflow.drawio" download>Editable draw.io</a>
<a href="VenFlo_Web_Workflow_Figure_XML.zip" download>Paste XML by figure</a></nav></header>
<main>""" + "\n".join(sections) + """</main>
<script>
const pick = document.querySelector('#page');
const pages = [...document.querySelectorAll('main section')];
function show(){
  const wanted = location.hash.slice(1);
  const selected = pages.find(page => page.id === wanted) || pages[0];
  pages.forEach(page => {page.hidden = page !== selected});
  pick.value = selected.id;
  window.scrollTo(0,0);
}
pick.addEventListener('change', () => {location.hash = pick.value});
addEventListener('hashchange', show);
show();
</script></html>
"""
    (HERE/"VenFlo_Web_Program_Workflow_Preview.html").write_text(text,encoding="utf-8")


if __name__ == "__main__":
    pages = [Page(*page) for page in PAGES]
    validate(pages)
    save_workflow(pages)
    write_preview(pages)
    print(f"{len(pages)} pages, {sum(len(p.shapes) for p in pages)} shapes, {sum(len(p.wires) for p in pages)} line segments")
