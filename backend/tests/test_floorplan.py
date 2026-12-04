import copy
import sys
from pathlib import Path
from types import SimpleNamespace
import pytest
from shapely.geometry import Point,shape
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from app.floorplan import compile_floorplan,adapt_legacy
from app.venue_types import resolve_geometry,validate_venue_type


def hall_graph():
    coords={'a':[0,0],'b':[14,0],'c':[28,0],'d':[28,16],'e':[28,20],'f':[0,20],'g':[0,16],'h':[14,16]}
    graph={'nodes':[{'id':key,'x':p[0],'y':p[1]} for key,p in coords.items()],
      'walls':[{'id':key,'start':a,'end':b,'thickness':.2,'kind':kind} for key,a,b,kind in
               [('top-a','a','b','fixed'),('top-b','b','c','fixed'),('right','c','e','fixed'),('bottom','e','f','fixed'),
                ('left','f','a','fixed'),('hall-a','g','h','fixed'),('hall-b','h','d','fixed'),('divider','b','h','movable')]],
      'openings':[{'id':'a-foyer','wall_id':'hall-a','position':7,'width':2,'kind':'door','style':'double'},
                  {'id':'b-foyer','wall_id':'hall-b','position':7,'width':2,'kind':'door'},
                  {'id':'outside','wall_id':'bottom','position':14,'width':2,'kind':'door','type':'exit'}],
      'spaces':[{'id':'hall-a','name':'Hall A','seed':[7,8],'use':'event','active':True},
                {'id':'hall-b','name':'Hall B','seed':[21,8],'use':'event','active':True},
                {'id':'foyer','name':'Foyer','seed':[14,18],'use':'foyer','active':True}],
      'features':[],'groups':[{'id':'ab','name':'A+B','members':['hall-a','hall-b']}],'dimensions':[]}
    return graph


def test_floor_color_defaults_white_and_survives_compilation():
    result=compile_floorplan(hall_graph(),28,20)
    assert result['floorplan']['floor_color']=='#FFFFFF'
    assert result['boundary']['architecture']['floor_color']=='#FFFFFF'
    graph=hall_graph();graph['floor_color']='#a0b1c2'
    result=compile_floorplan(graph,28,20)
    assert result['boundary']['architecture']['floor_color']=='#A0B1C2'
    assert compile_floorplan(result['floorplan'],28,20)==result
    graph['floor_color']='red; invalid'
    with pytest.raises(ValueError,match='floor color'):compile_floorplan(graph,28,20)


def test_wall_constraints_persist_and_reject_invalid_edits():
    graph=hall_graph();graph['walls'][0].update(length_locked=True,position_locked=True)
    saved=compile_floorplan(graph,28,20)['floorplan']
    locked=next(w for w in saved['walls'] if w['id']=='top-a')
    assert locked['locked_length']==14 and locked['locked_line']==[[0,0],[14,0]]
    assert compile_floorplan(saved,28,20)['floorplan']==saved
    changed=copy.deepcopy(saved);next(n for n in changed['nodes'] if n['id']=='b')['x']=13
    with pytest.raises(ValueError,match='wall length'):compile_floorplan(changed,28,20)
    changed=copy.deepcopy(saved);next(n for n in changed['nodes'] if n['id']=='b')['y']=1
    with pytest.raises(ValueError,match='wall length|wall position'):compile_floorplan(changed,28,20)


def test_position_lock_allows_endpoint_sliding_and_merges_duplicate_locks():
    graph=hall_graph();graph['walls'][0].update(position_locked=True,locked_line=[[0,0],[14,0]])
    next(n for n in graph['nodes'] if n['id']=='b')['x']=13
    graph['walls'].append({'id':'duplicate-top','start':'b','end':'a','thickness':.2,'length_locked':True})
    result=compile_floorplan(graph,28,20)
    wall=next(w for w in result['floorplan']['walls'] if w['id']=='top-a')
    assert wall['position_locked'] and wall['length_locked'] and wall['locked_length']==13


def test_length_locked_wall_requires_unlock_before_implicit_junction_split():
    graph=hall_graph();next(w for w in graph['walls'] if w['id']=='right')['length_locked']=True
    with pytest.raises(ValueError,match='adding a corner or junction'):compile_floorplan(graph,28,20)


def test_shared_walls_rooms_portals_and_true_external_exit():
    compiled=compile_floorplan(hall_graph(),28,20);architecture=compiled['boundary']['architecture']
    assert compiled['format']==3
    assert len(architecture['spaces'])==3
    assert [d['id'] for d in compiled['doors']]==['outside']
    assert next(o for o in architecture['openings'] if o['id']=='a-foyer')['external'] is False
    floor=shape(compiled['boundary']['walkable'])
    assert floor.geom_type=='Polygon' and floor.covers(Point(7,16))
    assert not floor.covers(Point(14,8))
    placement=shape(compiled['boundary']['placement'])
    assert not placement.covers(Point(14,18)) and placement.covers(Point(7,8))


def test_divider_retraction_connects_halls_without_duplicate_group_area():
    graph=hall_graph();graph['walls'][-1]['state']='retracted'
    result=compile_floorplan(graph,28,20)
    assert shape(result['boundary']['walkable']).covers(Point(14,8))
    assert len(result['boundary']['architecture']['spaces'])==3
    graph['target_space_id']='hall-b';result=compile_floorplan(graph,28,20)
    floor=shape(result['boundary']['placement'])
    assert floor.covers(Point(21,8)) and not floor.covers(Point(7,8))


def test_repeated_compile_stable_and_no_shared_wall_duplication():
    graph=hall_graph();graph['walls'].append({'id':'duplicate','start':'h','end':'b','thickness':.2,'kind':'movable'})
    result=compile_floorplan(graph,28,20)
    assert compile_floorplan(result['floorplan'],28,20)==result
    assert len([w for w in result['floorplan']['walls'] if {w['start'],w['end']}=={'b','h'}])==1


def test_legacy_dimensions_and_door_spans_survive_adapter():
    result=compile_floorplan(adapt_legacy({'width':20,'height':15,'doors':[{'id':'exit','wall':'bottom','position':8,'width':2,'type':'exit'}]}),20,15)
    assert shape(result['boundary']['walkable']).area==pytest.approx(300)
    assert result['doors'][0]['segment']==pytest.approx([9,15,7,15])


def test_project_and_template_validation_share_compiler():
    _,dims,structure,_,_=validate_venue_type('Real hall',{'width':28,'height':20},{'floorplan':hall_graph()},'rectangular',None)
    assert structure['format']==3
    project=SimpleNamespace(Proj_CustomDimensions={**dims,**structure})
    result=resolve_geometry(project,None)
    assert len(result['boundary']['architecture']['spaces'])==3


def test_invalid_openings_and_overlapping_space_labels_are_actionable():
    graph=hall_graph();graph['openings'][0]['position']=.1
    with pytest.raises(ValueError,match='fit fully'):compile_floorplan(graph,28,20)
    graph=hall_graph();graph['spaces'][1]['seed']=[6,8]
    with pytest.raises(ValueError,match='same room'):compile_floorplan(graph,28,20)


def test_closed_support_rooms_do_not_break_active_walkable_domain():
    graph=hall_graph();graph['spaces'][1].update(use='support',active=False)
    result=compile_floorplan(graph,28,20)
    floor=shape(result['boundary']['walkable'])
    assert not floor.covers(Point(21,8)) and floor.geom_type=='Polygon'


def test_internal_exit_label_never_becomes_final_exit_and_closed_door_blocks():
    graph=hall_graph();graph['openings'][0].update(type='exit',usable=False)
    result=compile_floorplan(graph,28,20)
    assert [d['id'] for d in result['doors']]==['outside']
    assert not shape(result['boundary']['walkable']).covers(Point(7,16))
    # It can be drawn without dropping the disconnected hall from analysis.
    assert shape(result['boundary']['walkable']).geom_type=='MultiPolygon'
    from app.simulation.geometry import build_walkable_geometry
    from app.simulation.quality import SimulationGeometryError
    with pytest.raises(SimulationGeometryError,match='disconnected'):
        build_walkable_geometry(28,20,[],None,result['boundary'])


def test_outdoor_and_support_area_still_visible_but_not_counted():
    graph=hall_graph();graph['spaces'][1].update(use='outdoor',active=False)
    result=compile_floorplan(graph,28,20);spaces=result['boundary']['architecture']['spaces']
    terrace=next(s for s in spaces if s['id']=='hall-b')
    assert terrace['area']>210 and terrace['active_area']==0
    assert not shape(result['boundary']['walkable']).covers(Point(21,8))
    assert next(o for o in result['boundary']['architecture']['openings'] if o['id']=='b-foyer')['external']


def test_diagonal_wall_opening_and_overlapping_piers_use_union_area():
    from shapely.geometry import Polygon
    graph={'nodes':[{'id':str(i),'x':p[0],'y':p[1]} for i,p in enumerate([[0,0],[10,0],[12,4],[8,10],[0,10]])],
           'walls':[{'id':f'w{i}','start':str(i),'end':str((i+1)%5),'thickness':.3} for i in range(5)],
           'openings':[{'id':'angled','wall_id':'w1','position':2,'width':1.2,'type':'exit'}],
           'features':[{'id':'pier1','points':[[4,4],[5,4],[5,5],[4,5]]},{'id':'pier2','points':[[4.5,4],[5.5,4],[5.5,5],[4.5,5]]}]}
    result=compile_floorplan(graph,12,10);floor=shape(result['boundary']['walkable'])
    without=copy.deepcopy(graph);without['features']=[]
    assert shape(compile_floorplan(without,12,10)['boundary']['walkable']).area-floor.area==pytest.approx(1.5)
    door=result['doors'][0];assert door['segment'][0]!=door['segment'][2] and door['segment'][1]!=door['segment'][3]
    assert floor.covers(Point((door['segment'][0]+door['segment'][2])/2+door['normal'][0]*.2,(door['segment'][1]+door['segment'][3])/2+door['normal'][1]*.2))


def test_compiled_mesh_is_rebuilt_on_api_validation_and_private_underlay_not_public():
    from app.schemas import ProjectUpdate
    graph=hall_graph();graph['reference']={'url':'/capture/media/private/blueprint.png'}
    result=compile_floorplan(graph,28,20)
    result['boundary']['walkable']={'type':'Polygon','coordinates':[[[0,0],[28,0],[28,20],[0,20],[0,0]]]}
    validated=ProjectUpdate(Proj_CustomDimensions=result).Proj_CustomDimensions
    assert not shape(validated['boundary']['walkable']).covers(Point(14,8))
    assert 'reference' not in str(validated['boundary'])
    assert validated['floorplan']['reference']['url'].startswith('/capture/media/')
    with pytest.raises(ValueError,match='width and height'):ProjectUpdate(Proj_CustomDimensions={'floorplan':graph})


def test_multispace_checks_are_explicitly_incomplete_and_internal_clearance_is_measured():
    from app.compliance.router import _evaluate
    from app.versions import build_snapshot,status_from_violations
    result=compile_floorplan(hall_graph(),28,20)
    rule=SimpleNamespace(Frcode_Value=2.1,Frcode_ComplianceLevel='mandatory',Frcode_ID=1,Frcode_Title='Configured aperture width',Frcode_Section='Configured test basis')
    inputs={**result,'rules':{'Exit_Width_Min':rule},'placements':[],'occupancy':30,
            'project':SimpleNamespace(Proj_Occupancy=30,Proj_OccupancyClass='A-2')}
    violations,summary=_evaluate(1,inputs)
    assert summary['floor_area']==pytest.approx(round(shape(result['boundary']['walkable']).area,2))
    assert summary['score'] is None and summary['max_occupant_load'] is None
    checks={c['rule_id']:c for c in summary['checks']}
    assert all(checks[key]['status']=='not_evaluated' for key in ('fr4','fr7','d1','d2'))
    assert summary['total_exits']==1 and len(violations)==3 # two internal, one final aperture
    assert status_from_violations([],summary)=='warning'


def test_placement_target_constrains_solver_to_chosen_hall():
    from app.canvas.solver import _fits
    graph=hall_graph();graph['target_space_id']='hall-b';result=compile_floorplan(graph,28,20)
    fits=lambda x,y:_fits(x,y,{'w':2,'h':2,'category':'Furniture & Seating'},[],[],28,20,1.12,1.5,boundary=result['boundary'])
    assert fits(20,5)
    assert not fits(6,5)
    assert not fits(20,17)


def test_multispace_export_contains_architecture_and_original_labels_without_source_image():
    from app.simulation.flow_canvas import flow_snapshot_drawing,layout_from_inputs
    from reportlab.graphics import renderPDF
    graph=hall_graph();graph['spaces'][0]['name']='宴会場 / Hall A';graph['reference']={'url':'/capture/media/private/source.png'}
    result=compile_floorplan(graph,28,20);snapshot=layout_from_inputs({**result,'placements':[]})
    assert '/capture/media/' not in str(snapshot)
    drawing=flow_snapshot_drawing(snapshot['geometry'])
    assert drawing and len(drawing.contents)>30
    data=renderPDF.drawToString(drawing)
    assert data.startswith(b'%PDF') and len(data)>4000


def test_native_jupedsim_routes_through_internal_doors_to_only_final_exit():
    pytest.importorskip('jupedsim')
    from app.simulation.engine_jupedsim import run_simulation
    from app.simulation.engine import resolve_zone_anchors
    result=compile_floorplan(hall_graph(),28,20);floor=shape(result['boundary']['walkable'])
    resolved=resolve_zone_anchors(28,20,result['doors'],[],[],result['boundary'])
    assert all(shape(result['boundary']['placement']).covers(Point(point)) for zone,point in resolved['zones'].items() if zone!='registration')
    run=run_simulation({**result,'placements':[],'occupancy':6},{'phase':'Evacuation','seed':42})
    assert run['engine'].startswith('jupedsim')
    assert run['usable_exit_count']==1 and run['metrics']['exited_count']==6
    assert run['metrics']['ejected_count']==0
    frames=run['timesteps']['frames']
    assert all(floor.buffer(.025).covers(Point(frame[i:i+2])) for frame in frames for i in range(0,len(frame),2))
    assert any(15.5<frame[i+1]<16.5 and 6<frame[i]<8 for frame in frames for i in range(0,len(frame),2))


def test_nearby_t_junctions_and_labels_crossed_by_new_walls_are_repaired_within_tolerance():
    graph=adapt_legacy({'width':20,'height':15,'doors':[]})
    initial=compile_floorplan(graph,20,15);graph=initial['floorplan']
    graph['nodes'] += [{'id':'p1','x':10,'y':.003},{'id':'p2','x':10,'y':14.997}]
    graph['walls'].append({'id':'new-divider','start':'p1','end':'p2','thickness':.2})
    result=compile_floorplan(graph,20,15)
    assert len(result['floorplan']['spaces'])==2
    assert compile_floorplan(result['floorplan'],20,15)==result


def test_separated_rooms_remain_editable_without_creating_floor_between_them():
    graph=adapt_legacy({'width':8,'height':6,'doors':[]})
    initial=compile_floorplan(graph,8,6)
    graph=initial['floorplan']
    graph['nodes'] += [{'id':f'b-{i}','x':x,'y':y} for i,(x,y) in enumerate([(12,0),(18,0),(18,6),(12,6)])]
    graph['walls'] += [{'id':f'b-wall-{i}','start':f'b-{i}','end':f'b-{(i+1)%4}','thickness':.2} for i in range(4)]
    graph['spaces'].append({'id':'room-b','name':'Conference B','seed':[15,3],'use':'event','active':True})
    graph['openings'].append({'id':'b-door','wall_id':'b-wall-0','position':3,'width':1.5,'kind':'door','style':'double'})
    result=compile_floorplan(graph,20,10)
    floor=shape(result['boundary']['walkable'])
    assert shape(result['boundary']['footprint']).geom_type=='MultiPolygon'
    assert floor.covers(Point(4,3)) and floor.covers(Point(15,3))
    assert not floor.covers(Point(10,3))
    assert len(result['floorplan']['spaces'])==2
    assert next(o for o in result['doors'] if o['id']=='b-door')['width']==1.5
    assert compile_floorplan(result['floorplan'],20,10)==result
    from app.simulation.geometry import build_walkable_geometry
    with pytest.raises(ValueError,match='disconnect|separate|connected'):
        build_walkable_geometry(20,10,[],None,result['boundary'])


def test_room_join_converts_former_outside_wall_to_a_single_shared_partition():
    graph=compile_floorplan(adapt_legacy({'width':8,'height':6,'doors':[]}),8,6)['floorplan']
    graph['nodes'] += [{'id':f'b-{i}','x':x,'y':y} for i,(x,y) in enumerate([(8,0),(14,0),(14,6),(8,6)])]
    graph['walls'] += [{'id':f'b-wall-{i}','start':f'b-{i}','end':f'b-{(i+1)%4}','thickness':.2} for i in range(4)]
    graph['spaces'].append({'id':'room-b','name':'Conference B','seed':[11,3],'use':'event','active':True})
    result=compile_floorplan(graph,16,10)
    shared=[w for w in result['boundary']['architecture']['walls'] if w['a'][0]==8 and w['b'][0]==8]
    assert len(shared)==1
    partition=next(w for w in result['floorplan']['walls'] if w['id']==shared[0]['id'])
    assert partition['alignment']=='center'
    assert len(result['floorplan']['spaces'])==2
    assert compile_floorplan(result['floorplan'],16,10)==result


def test_unused_corners_do_not_split_new_walls_and_opening_height_survives_reload():
    graph=adapt_legacy({'width':8,'height':6,'doors':[{'wall':'top','position':4,'width':1.5,'height':2.2}]})
    graph['nodes'].append({'id':'unused-old-corner','x':2,'y':0})
    result=compile_floorplan(graph,8,6)
    assert len(result['floorplan']['walls'])==4
    assert 'unused-old-corner' not in {node['id'] for node in result['floorplan']['nodes']}
    assert result['floorplan']['openings'][0]['height']==2.2
    assert result['boundary']['architecture']['openings'][0]['height']==2.2
    assert compile_floorplan(result['floorplan'],8,6)==result


def test_repeated_junction_splits_keep_unique_ids_and_remain_reloadable():
    result=compile_floorplan(adapt_legacy({'width':20,'height':10,'doors':[]}),20,10)
    for x in (10,5):
        graph=result['floorplan']
        graph['nodes'] += [{'id':f'divider-{x}-{y}','x':x,'y':y} for y in (0,10)]
        graph['walls'].append({'id':f'divider-{x}','start':f'divider-{x}-0','end':f'divider-{x}-10','thickness':.2})
        result=compile_floorplan(graph,20,10)
    assert len(result['floorplan']['spaces'])==3
    ids=[wall['id'] for wall in result['floorplan']['walls']]
    assert len(ids)==len(set(ids))
    assert compile_floorplan(result['floorplan'],20,10)==result


def test_empty_floorplan_compiles_for_cleared_canvas_while_unclosed_walls_fail():
    result=compile_floorplan({'nodes':[],'walls':[],'openings':[],'spaces':[],'features':[],'groups':[],'dimensions':[]},20,15)
    assert result['floorplan']['walls']==[]
    assert result['spaces']==[]
    assert result['boundary']['points']==[]
    with pytest.raises(ValueError,match='Close the outer wall loop'):
        compile_floorplan({'nodes':[{'id':'a','x':0,'y':0},{'id':'b','x':5,'y':0}],'walls':[{'id':'w1','start':'a','end':'b','thickness':.2}],'openings':[],'spaces':[]},20,15)


def test_arc_id_is_preserved_across_compile_floorplan():
    graph={'nodes':[{'id':'n0','x':0,'y':4},{'id':'n1','x':5,'y':2},{'id':'n2','x':10,'y':4}],
           'walls':[{'id':'a1','start':'n0','end':'n1','thickness':.2,'arc_id':'arc-1'},{'id':'a2','start':'n1','end':'n2','thickness':.2,'arc_id':'arc-1'},{'id':'w3','start':'n2','end':'n0','thickness':.2}],
           'openings':[],'spaces':[],'features':[],'groups':[],'dimensions':[]}
    result=compile_floorplan(graph,20,15)
    arcs=[w for w in result['floorplan']['walls'] if w.get('arc_id')=='arc-1']
    assert len(arcs)==2
