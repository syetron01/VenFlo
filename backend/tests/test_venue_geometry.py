"""The same outline and fixed structure must constrain every consumer."""
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from shapely.geometry import Point, box

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.venue_geometry import (room_polygon, structural_floor, structural_placements,
                                placement_polygon, enrich_opening, opening_inside)
from app.venue_types import validate_venue_type, VenueTypeValidationError
from app.schemas import ProjectUpdate
from app.simulation.geometry import build_walkable_geometry, exit_stage_regions
from app.simulation.engine import _obb_corners
from app.canvas.solver import _fits
from app.compliance.router import _distance_field, _worst_reachable

BOUNDARY = {"kind": "polygon", "points": [[0,0],[12,0],[12,6],[6,6],[6,12],[0,12]],
            "edge_ids": [f"e{i}" for i in range(6)]}
PARTITION = {"id": "p1", "x1": 0, "y1": 4, "x2": 12, "y2": 4, "thickness": .2,
             "openings": [{"id": "gap", "position": 3, "width": 1.5}]}


def test_real_area_and_circle_and_partition_gaps():
    assert room_polygon(12, 12, BOUNDARY).area == 108
    floor = structural_floor(12, 12, BOUNDARY, [{"id":"c1","x":1,"y":1,"width":1,"height":1,"shape":"circle"}], [PARTITION])
    assert not floor.covers(Point(9,9))
    assert not floor.covers(Point(1.5,1.5))
    assert floor.covers(Point(1.01,1.01)), "A circular column must not become its bounding rectangle"
    assert floor.covers(Point(3,4))
    assert not floor.covers(Point(7,4))


def test_opening_on_recessed_edge_has_actual_span_and_inward_normal():
    door=enrich_opening({"id":"d1","edge_id":"e3","position":3,"width":1.2,"type":"exit"},12,12,BOUNDARY)
    assert door["edge"] == 3
    assert door["segment"] == pytest.approx([6,8.4,6,9.6])
    assert opening_inside(door,12,12) == pytest.approx([5.4,9])
    regions, obstructed=exit_stage_regions(door,12,12,room_polygon(12,12,BOUNDARY))
    assert regions and not obstructed
    assert all(room_polygon(12,12,BOUNDARY).contains(r) for r in regions)


def test_geometry_rejects_self_intersection_and_structure_outside_outline():
    for structure in ({"boundary":{"kind":"polygon","points":[[0,0],[10,10],[0,10],[10,0]]}},
                      {"boundary":BOUNDARY,"columns":[{"x":8,"y":8,"width":1,"height":1}]},
                      {"boundary":BOUNDARY,"partitions":[{**PARTITION,"openings":[{"position":1,"width":4}]}]}):
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Hall",{"width":12,"height":12},structure,"irregular",None)


def test_project_geometry_uses_same_validation_as_template():
    with pytest.raises(ValueError):
        ProjectUpdate(Proj_CustomDimensions={"width":12,"height":12,"boundary":BOUNDARY,
            "columns":[{"x":8,"y":8,"width":1,"height":1}]})
    data=ProjectUpdate(Proj_CustomDimensions={"width":12,"height":12,"boundary":BOUNDARY,"partitions":[PARTITION]})
    assert data.Proj_CustomDimensions["partitions"][0]["openings"][0]["width"] == 1.5


def test_solver_checks_the_entire_footprint_across_a_concave_corner():
    item={"w":4,"h":4,"category":"Structures"}
    assert not _fits(4,4,item,[],[],12,12,0,0,boundary=BOUNDARY)
    assert _fits(1,1,item,[],[],12,12,0,0,boundary=BOUNDARY)
    fixed=[placement_polygon(p) for p in structural_placements({"partitions":[PARTITION]})]
    assert not _fits(7,3,item,[],[],12,12,0,0,fixed=fixed,boundary=BOUNDARY)


def test_compliance_grid_never_measures_the_missing_corner():
    floor=structural_floor(12,12,BOUNDARY,partitions=[PARTITION])
    dist,blocked,gx,gy,cell=_distance_field(12,12,[(0,1,0,3)],[],floor=floor)
    assert blocked[int(9/cell)*gx+int(9/cell)]
    assert _worst_reachable(dist,blocked)[2] == 0, "The partition opening must connect both sides"


def test_solid_partition_blocks_simulation_but_opening_restores_connection():
    for openings, connected in (([],False),(PARTITION["openings"],True)):
        placements=structural_placements({"partitions":[{**PARTITION,"openings":openings}]})
        if connected:
            floor,_=build_walkable_geometry(12,12,placements,_obb_corners,BOUNDARY)
            assert floor.geom_type == "Polygon"
        else:
            with pytest.raises(ValueError,match="disconnected"):
                build_walkable_geometry(12,12,placements,_obb_corners,BOUNDARY)


def test_jupedsim_routes_in_the_actual_l_shaped_hall():
    pytest.importorskip("jupedsim")
    from app.simulation.engine_jupedsim import run_simulation
    door={"id":"exit","edge_id":"e3","position":3,"width":1.5,"type":"exit"}
    inputs={"width":12,"height":12,"boundary":BOUNDARY,"columns":[],"partitions":[PARTITION],
            "doors":[door],"placements":[],"occupancy":8}
    result=run_simulation(inputs,{"phase":"Evacuation","seed":42})
    assert result["engine"].startswith("jupedsim")
    floor=structural_floor(12,12,BOUNDARY,partitions=[PARTITION])
    for frame in result["timesteps"]["frames"]:
        assert all(floor.buffer(.025).covers(Point(frame[i:i+2])) for i in range(0,len(frame),2))
    assert result["metrics"]["ejected_count"] == 0
    assert result["metrics"]["exited_count"] == 8
    assert not any("rectangular envelope" in text for text in result["quality"]["warnings"])
