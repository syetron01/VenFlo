"""Blueprint calibration and route integrity with synthetic images, no DB or AI."""
import asyncio
import copy
import io
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import numpy as np
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from app.capture import blueprint as bp
from app.capture import blueprint_router as routes
from app.capture.blueprint_quality import assess_blueprint, clean_evidence, wall_image_support
from app.auth.middleware import get_current_user
from database import get_db
from app.venue_geometry import structural_floor


def detection():
    return {"outline":[[100,100],[900,100],[900,500],[500,500],[500,900],[100,900]],
            "doors":[{"start":[200,100],"end":[300,100]}], "windows":[],
            "columns":[{"start":[150,200],"end":[200,250],"shape":"circle"}],
            "partitions":[{"start":[100,350],"end":[900,350],"thickness":10,
                           "openings":[{"start":[300,350],"end":[400,350]}]}],
            "dimensions":[{"start":[100,100],"end":[900,100],"text":"16 m"}], "issues":[]}


def reference(length=16, unit="m"):
    return {"start":[100,100],"end":[900,100],"length":length,"unit":unit}


def seeded_draft():
    drawing, dims, issues=bp.clean_detection(detection(),1000,1000)
    return {"format":1,"revision":1,"width":1000,"height":1000,"image_url":"/capture/media/project-7/capture/synthetic.png",
            "original_url":"/capture/media/project-7/capture/synthetic.png","digest":"synthetic", "source_kind":"flat",
            "drawing":drawing,"dimensions":dims,"issues":issues}


def png():
    out=io.BytesIO();Image.new("RGB",(1000,1000),"white").save(out,format="PNG");return out.getvalue()


def test_normalized_geometry_and_usable_area_follow_actual_floor():
    draft=seeded_draft();cal=bp.calibrate(draft,[reference()]);geo,origin=bp.to_geometry(draft["drawing"],cal)
    assert origin==[100,100]
    assert geo["width"]==geo["height"]==16
    assert geo["doors"][0]["edge_id"]=="edge-0"
    assert geo["doors"][0]["position"]==3
    assert geo["doors"][0]["width"]==2
    assert geo["columns"][0]["width"]==1
    assert geo["partitions"][0]["openings"][0]["width"]==2
    assert structural_floor(geo['width'],geo['height'],geo['boundary'],geo['columns'],geo['partitions']).area==pytest.approx(192-.785-.2*14,abs=.01)


@pytest.mark.parametrize("length,unit",[(1600,"cm"),(16000,"mm"),(16/.3048,"ft"),(16/.0254,"in")])
def test_units_share_one_scale(length,unit):
    assert bp.calibrate(seeded_draft(),[reference(length,unit)])["metres_per_pixel"]==pytest.approx(.02)


def test_scale_disagreement_and_perspective_are_not_guessed():
    draft=seeded_draft()
    with pytest.raises(ValueError,match="disagree"): bp.calibrate(draft,[reference(),reference(25)])
    draft["source_kind"]="photo"
    with pytest.raises(ValueError,match="perspective"): bp.calibrate(draft,[reference()])
    draft["rectified"]=True
    assert bp.calibrate(draft,[reference()])["metres_per_pixel"]==.02
    with pytest.raises(ValueError): bp.calibrate(draft,[reference(float('nan'))])


def test_preparation_rotation_crop_and_known_aspect():
    image=bp.decode_image(png())
    cropped,transform=bp.prepare_image(image,crop=[100,200,500,400],rotation=90)
    assert cropped.shape[:2]==(500,400)
    assert transform["crop"]==[100,200,500,400]
    corrected,transform=bp.prepare_image(image,corners=[[50,20],[950,60],[900,940],[100,980]],aspect=2)
    assert corrected.shape[1]/corrected.shape[0]==pytest.approx(2,abs=.01)
    assert "perspective" in transform
    with pytest.raises(ValueError): bp.prepare_image(image,crop=[0,0,10000,400])
    with pytest.raises(ValueError): bp.prepare_image(image,corners=[[0,0],[1000,1000],[1000,0],[0,1000]],aspect=2)
    with pytest.raises(ValueError): bp.decode_image(b"not an image")


def test_decompression_size_checked_before_loading():
    out=io.BytesIO();Image.new('1',(6000,5000)).save(out,format='PNG')
    with pytest.raises(ValueError,match="megapixels"): bp.decode_image(out.getvalue())


def test_recalibration_retains_manual_door_roles_and_structure():
    draft=seeded_draft();cal=bp.calibrate(draft,[reference()]);geo,origin=bp.to_geometry(draft['drawing'],cal)
    geo['doors'][0]['type']='exit'
    drawing=bp.from_geometry(geo,origin,cal)
    repeated,_=bp.to_geometry(drawing,cal)
    assert repeated==geo


def test_rectangle_editor_preset_converts_to_canonical_polygon():
    geo=bp.validate_geometry({'width':10,'height':8,'boundary':{'kind':'rectangular'},
                              'doors':[{'id':'d1','wall':'bottom','position':2,'width':1,'type':'exit'}]})
    assert geo['boundary']['points']==[[0,0],[10,0],[10,8],[0,8]]
    assert geo['doors'][0]['edge']==2 and geo['doors'][0]['position']==8


def test_model_geometry_failure_is_actionable():
    bad=detection();bad['outline']=[[0,0],[1000,1000],[1000,0],[0,1000]]
    with pytest.raises(ValueError,match="invalid outline"): bp.clean_detection(bad,1000,1000)
    bad=detection();bad['partitions'][0]['end']=[900,450]
    with pytest.raises(ValueError,match="diagonal"): bp.clean_detection(bad,1000,1000)


def test_noisy_circular_detection_still_produces_an_editable_circle():
    raw=detection();raw['columns'][0]['end']=[204,248]
    drawing,_,issues=bp.clean_detection(raw,1000,1000)
    draft=seeded_draft();cal=bp.calibrate(draft,[reference()])
    geo,_=bp.to_geometry(drawing,cal)
    assert geo['columns'][0]['width']==geo['columns'][0]['height']
    assert any('verify its diameter' in issue for issue in issues)


def test_coincident_exits_report_insufficient_separation_instead_of_crashing():
    from app.compliance.router import _evaluate
    inputs={'width':16,'height':16,'placements':[],'rules':{},'occupancy':6,
            'project':SimpleNamespace(Proj_Occupancy=6,Proj_OccupancyClass='A-2'),
            'doors':[{'id':name,'wall':'top','position':3,'width':1.5,'type':'exit'} for name in ('d1','d2')]}
    _,summary=_evaluate(7,inputs)
    assert next(c for c in summary['checks'] if c['rule_id']=='d2')['status']=='fail'


@pytest.fixture
def harness(monkeypatch,tmp_path):
    capture=SimpleNamespace(Capture_InputKind='blueprint',Capture_BlueprintDraft=seeded_draft(),Capture_ID=9,Capture_Status='Pending Review')
    project=SimpleNamespace(Proj_CustomDimensions={'width':5,'height':5,'doors':[{'id':'old'}]})
    db=SimpleNamespace(commit=AsyncMock())
    async def lock(proj_id,user,session): return project,capture
    monkeypatch.setattr(routes,'locked',lock)
    monkeypatch.setattr(routes.storage,'ROOT',tmp_path)
    monkeypatch.setattr(routes.storage,'read',lambda url:png())
    app=FastAPI();app.include_router(routes.router)
    user=SimpleNamespace(User_ID=1,User_Type='planner',User_Tier='premium')
    app.dependency_overrides[get_current_user]=lambda:user
    app.dependency_overrides[get_db]=lambda:db
    return SimpleNamespace(client=TestClient(app),capture=capture,project=project,db=db,user=user)


def test_review_apply_is_explicit_and_stale_requests_rejected(harness):
    h=harness
    assert h.client.post('/capture/projects/7/blueprint/apply',json={'revision':1}).status_code==422
    result=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1,'references':[reference()]}).json()
    assert h.project.Proj_CustomDimensions['width']==5
    assert result['revision']==2 and result['reviewed'] is False
    assert h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1,'reviewed':True}).status_code==409
    assert h.client.put('/capture/projects/7/blueprint/draft',json={'references':[reference()]}).status_code==422
    reviewed=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':2,'reviewed':True,'issues_acknowledged':True}).json()
    response=h.client.post('/capture/projects/7/blueprint/apply',json={'revision':reviewed['revision']})
    assert response.status_code==200,response.text
    assert h.project.Proj_CustomDimensions['width']==16
    assert h.project.Proj_CustomDimensions['doors'][0]['id']=='d1'
    assert 'image_url' not in str(h.project.Proj_CustomDimensions)
    assert h.capture.Capture_Status=='Confirmed'


def test_replacement_invalidates_detection_and_scale_but_not_applied_plan(harness):
    h=harness
    result=h.client.post('/capture/projects/7/blueprint/image',data={'revision':'1','source_kind':'photo'},files={'file':('plan.png',png(),'image/png')})
    assert result.status_code==200,result.text
    draft=result.json()
    assert draft['revision']==2 and 'drawing' not in draft and 'calibration' not in draft
    assert draft['source_kind']=='photo' and draft['original_url']
    assert h.project.Proj_CustomDimensions['width']==5


def test_preparation_clears_dependent_numbers(harness):
    h=harness
    result=h.client.put('/capture/projects/7/blueprint/prepare',json={'revision':1,'crop':[100,100,800,800]})
    assert result.status_code==200,result.text
    assert result.json()['width']==800 and 'drawing' not in result.json()


def test_photographed_sheet_generates_without_manual_rectification(harness,monkeypatch):
    h=harness
    h.capture.Capture_BlueprintDraft={**seeded_draft(),'source_kind':'photo','rectified':False}
    geo,_=bp.to_geometry(seeded_draft()['drawing'],bp.calibrate(seeded_draft(),[reference()]))
    generate=AsyncMock(return_value={'geometry':geo,'notes':[],'detected_assets':[
        {'id':'a1','kind':'round_table','label':'Table 1','x':4,'y':4,'width':1.5,'height':1.5,'rotation':0},
    ]})
    monkeypatch.setattr(routes,'generate_blueprint_layout',generate)
    generated=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1})
    assert generated.status_code==200,generated.text
    assert len(generated.json()['detected_assets'])==1
    assert generated.json()['detected_assets'][0]['kind']=='round_table'
    generate.assert_awaited_once()


def test_analysis_completing_after_edit_cannot_replace_new_draft(harness,monkeypatch):
    h=harness
    async def delayed(data):
        h.capture.Capture_BlueprintDraft={**h.capture.Capture_BlueprintDraft,'revision':2}
        return detection()
    monkeypatch.setattr(routes,'extract_blueprint',delayed)
    assert h.client.post('/capture/projects/7/blueprint/analyze',json={'revision':1}).status_code==409


def test_switching_away_and_back_cannot_recycle_an_inflight_revision(harness,monkeypatch):
    h=harness
    monkeypatch.setattr(routes,'get_owned_project',AsyncMock(return_value=h.project))
    monkeypatch.setattr(routes,'_get_capture',AsyncMock(return_value=h.capture))
    monkeypatch.setattr(routes,'_photos_for',AsyncMock(return_value={}))
    monkeypatch.setattr(routes,'_capture_response',lambda capture,photos:{'input_kind':capture.Capture_InputKind,'blueprint':capture.Capture_BlueprintDraft})
    h.db.execute=AsyncMock()
    first=h.client.put('/capture/projects/7/source',json={'kind':'photos','discard':True})
    assert first.status_code==200 and first.json()['blueprint']['revision']==2
    second=h.client.put('/capture/projects/7/source',json={'kind':'blueprint'})
    assert second.status_code==200 and second.json()['blueprint']['revision']==3
    assert h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1}).status_code==409


@pytest.mark.parametrize('with_provenance',[True,False])
def test_accepting_photo_replacement_clears_previous_blueprint_geometry(harness,monkeypatch,with_provenance):
    from app.capture import router as photo_routes
    h=harness
    h.capture.Capture_InputKind='photos'
    h.capture.Capture_DerivedWidth=10
    h.capture.Capture_DerivedHeight=8
    h.capture.Capture_OverallConfidence='High'
    h.project.Proj_CustomDimensions={'width':16,'height':16,'boundary':{'kind':'polygon','points':[[0,0],[16,0],[0,16]]},
                                    'columns':[{'id':'old'}],'partitions':[{'id':'old'}],'floorplan':{'nodes':[],'walls':[]},
                                    'capture_provenance':{'kind':'blueprint'}}
    if not with_provenance:h.project.Proj_CustomDimensions.pop('capture_provenance')
    monkeypatch.setattr(photo_routes,'get_owned_project',AsyncMock(return_value=h.project))
    monkeypatch.setattr(photo_routes,'_get_capture',AsyncMock(return_value=h.capture))
    asyncio.run(photo_routes.apply_capture(7,h.user,h.db))
    result=h.project.Proj_CustomDimensions
    assert result['width']==10 and result['boundary']['kind']=='rectangular'
    assert result['columns']==result['partitions']==[]
    assert result['capture_provenance']['kind']=='photos'
    assert 'floorplan' not in result


def test_gemini_generation_is_reviewable_without_manual_calibration(harness,monkeypatch):
    draft=seeded_draft();geo,_=bp.to_geometry(draft['drawing'],bp.calibrate(draft,[reference()]))
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={'geometry':geo,'scale_basis':'drawing_dimensions','notes':['Review openings.']}))
    h=harness
    # A previous architectural plan must not override this accepted polygon.
    h.project.Proj_CustomDimensions['floorplan']={'nodes':[],'walls':[]}
    response=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1})
    assert response.status_code==200,response.text
    generated=response.json()
    assert generated['geometry']==geo and generated['reviewed'] is False
    assert 'calibration' not in generated
    assert h.project.Proj_CustomDimensions['width']==5
    approved=h.client.post('/capture/projects/7/blueprint/apply',json={'revision':generated['revision'],'approve':True})
    assert approved.status_code==200,approved.text
    assert h.project.Proj_CustomDimensions['width']==16
    assert 'floorplan' not in h.project.Proj_CustomDimensions
    assert h.capture.Capture_Status=='Confirmed'


def test_estimated_dimensions_stay_labelled_after_approval(harness,monkeypatch):
    from app.venue_types import resolve_geometry
    draft=seeded_draft();geo,_=bp.to_geometry(draft['drawing'],bp.calibrate(draft,[reference()]))
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={'geometry':geo,'notes':[]}))
    h=harness
    response=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1}).json()
    assert response['scale_basis']=='estimated'
    assert h.client.post('/capture/projects/7/blueprint/apply',json={'revision':response['revision'],'approve':True,'review_confirmed':True}).status_code==200
    resolved=resolve_geometry(h.project,None)
    assert any('AI estimates' in text for text in resolved['geometry_limitations'])


def test_new_generation_rejects_stale_completion(harness,monkeypatch):
    h=harness;draft=seeded_draft();geo,_=bp.to_geometry(draft['drawing'],bp.calibrate(draft,[reference()]))
    async def delayed(data):
        h.capture.Capture_BlueprintDraft={**h.capture.Capture_BlueprintDraft,'revision':2}
        return {'geometry':geo,'scale_basis':'drawing_dimensions'}
    monkeypatch.setattr(routes,'generate_blueprint_layout',delayed)
    assert h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1}).status_code==409
    assert h.project.Proj_CustomDimensions['width']==5


def test_unusable_gemini_geometry_does_not_replace_the_project(harness,monkeypatch):
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={'geometry':None,'notes':['Image unclear']}))
    h=harness
    assert h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1}).status_code==422
    assert h.project.Proj_CustomDimensions['width']==5


def test_invalid_graph_gets_one_bounded_correction_without_extra_review_steps(harness,monkeypatch):
    from test_floorplan import hall_graph
    valid={'width':28,'height':20,'floorplan':hall_graph()};invalid=copy.deepcopy(valid);invalid['floorplan']['openings'][0]['width']=30
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={'geometry':invalid,'scale_basis':'estimated','notes':['Scale estimated.']}))
    repair=AsyncMock(return_value={'geometry':valid,'scale_basis':'drawing_dimensions','notes':['Check divider state.']})
    monkeypatch.setattr(routes,'repair_blueprint_layout',repair)
    response=harness.client.post('/capture/projects/7/blueprint/generate',json={'revision':1})
    assert response.status_code==200,response.text
    assert response.json()['geometry']['format']==3 and response.json()['scale_basis']=='estimated'
    assert repair.await_count==1
    assert harness.project.Proj_CustomDimensions['width']==5


def test_repaired_graph_keeps_independent_source_evidence_for_quality_gate(harness,monkeypatch):
    from test_floorplan import hall_graph
    valid={'width':28,'height':20,'floorplan':hall_graph()}
    invalid=copy.deepcopy(valid)
    invalid['floorplan']['openings'][0]['width']=30
    evidence={'plan_bounds':[0,0,1000,1000], 'rooms':[
        {'name':name,'area_text':'','box':[100+i*100,100,180+i*100,140]}
        for i,name in enumerate(('Hall A','Hall B','Foyer','Kitchen','Storage','Lobby','Office','Stage'))]}
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={
        'geometry':invalid,'notes':[],'source_evidence':evidence}))
    monkeypatch.setattr(routes,'repair_blueprint_layout',AsyncMock(return_value={
        'geometry':valid,'notes':['Corrected graph']}))
    result=harness.client.post('/capture/projects/7/blueprint/generate',json={'revision':1})
    assert result.status_code==200,result.text
    assert result.json()['quality']['source_room_count']==8
    assert result.json()['quality']['status']=='blocked'


def test_source_evidence_blocks_a_draft_that_omits_rooms_and_shrinks_the_ballroom(harness,monkeypatch):
    draft=seeded_draft();geo,_=bp.to_geometry(draft['drawing'],bp.calibrate(draft,[reference()]))
    evidence={'plan_bounds':[50,40,950,920], 'rooms':[
        {'name':'Ballroom','area_text':'4,263 SQFT','box':[300,300,500,360]},
        {'name':'Kitchen','area_text':'772.5 SQFT','box':[100,100,250,150]},
        {'name':'Lobby','area_text':'665 SQFT','box':[100,400,220,450]},
        {'name':'Stage','area_text':'1,584 SQFT','box':[750,350,850,400]},
    ]}
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={
        'geometry':geo,'scale_basis':'drawing_dimensions','notes':[],'source_evidence':evidence}))
    h=harness
    result=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1})
    assert result.status_code==200,result.text
    quality=result.json()['quality']
    assert quality['status']=='blocked'
    assert {item['code'] for item in quality['blockers']} >= {'rooms_omitted'}
    assert quality['source_room_count']==4
    approved=h.client.post('/capture/projects/7/blueprint/apply',json={
        'revision':result.json()['revision'],'approve':True})
    assert approved.status_code==200
    assert h.project.Proj_CustomDimensions['width']==16


def test_printed_area_is_compared_only_with_a_matching_active_room():
    geometry={'floorplan':{'spaces':[{'name':'Ballroom','active':True}]}}
    evidence={'plan_bounds':[0,0,1000,1000], 'rooms':[
        {'name':'Ballroom','area_text':'4,263 SQFT','box':[300,300,500,350]}]}
    quality=assess_blueprint(geometry,evidence,267.54)
    assert any(item['code']=='printed_area_exceeds_draft' for item in quality['blockers'])
    assert quality['evidence']['rooms'][0]['area_m2']==pytest.approx(396.05,abs=.01)
    geometry['floorplan']['spaces'][0]['active']=False
    assert not assess_blueprint(geometry,evidence,267.54)['blockers']
    assert clean_evidence({'rooms':[{'name':'Hall','area_text':'not a measurement','box':[-1,0,10,10]}]})['rooms']==[]


def test_opencv_wall_support_flags_a_draft_far_from_visible_lines():
    import cv2
    image=np.full((400,400),255,dtype=np.uint8)
    cv2.rectangle(image,(40,40),(360,360),0,3)
    encoded=cv2.imencode('.png',image)[1].tobytes()
    graph={'nodes':[{'id':'a','x':0,'y':0},{'id':'b','x':10,'y':0},
                    {'id':'c','x':10,'y':10},{'id':'d','x':0,'y':10}],
           'walls':[{'start':'a','end':'b'},{'start':'b','end':'c'},
                    {'start':'c','end':'d'},{'start':'d','end':'a'}]}
    aligned={'width':10,'height':10,'floorplan':graph}
    bounds=[100,100,900,900]
    good=wall_image_support(aligned,bounds,encoded)
    assert good['fraction'] > .9
    shifted=copy.deepcopy(aligned)
    for node in shifted['floorplan']['nodes']:
        node['x']+=2
        node['y']+=2
    poor=wall_image_support(shifted,bounds,encoded)
    assert poor['fraction'] < .35
    quality=assess_blueprint(shifted,{'rooms':[],'plan_bounds':bounds},100,encoded)
    assert any(item['code']=='wall_alignment_low' for item in quality['warnings'])


def test_independent_opening_inventory_prompts_review_when_draft_omits_symbols():
    geometry={'width':20,'height':10,'floorplan':{'spaces':[], 'openings':[{'kind':'door'}]}}
    evidence={'plan_bounds':[0,0,1000,1000], 'rooms':[],
              'openings':[{'kind':'door','box':[i*100,100,i*100+40,140]} for i in range(5)]}
    quality=assess_blueprint(geometry,evidence,100)
    assert quality['source_opening_count']==5
    assert quality['generated_opening_count']==1
    assert any(item['code']=='openings_to_verify' for item in quality['warnings'])


def test_correcting_generated_geometry_rechecks_quality_before_approval(harness,monkeypatch):
    from test_floorplan import hall_graph
    from app.floorplan import compile_floorplan
    h=harness
    geometry=compile_floorplan(hall_graph(),28,20)
    evidence={'plan_bounds':[20,20,980,980], 'rooms':[
        {'name':'Hall A','area_text':'9,000 SQFT','box':[100,100,250,150]}]}
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={
        'geometry':geometry,'scale_basis':'drawing_dimensions','notes':[],'source_evidence':evidence}))
    generated=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1}).json()
    assert generated['quality']['status']=='blocked'
    corrected=copy.deepcopy(generated['geometry'])
    corrected['width']=56
    for node in corrected['floorplan']['nodes']:node['x']*=2
    for space in corrected['floorplan']['spaces']:space['seed'][0]*=2
    corrected['floorplan']['reference']={'url':'/capture/media/project-7/capture/synthetic.png',
                                         'x':-2,'y':-1,'width':60,'height':24,'rotation':0}
    saved=h.client.put('/capture/projects/7/blueprint/draft',json={
        'revision':generated['revision'],'geometry':corrected})
    assert saved.status_code==200,saved.text
    assert saved.json()['quality']['status']!='blocked'
    applied=h.client.post('/capture/projects/7/blueprint/apply',json={
        'revision':saved.json()['revision'],'approve':True,'review_confirmed':True})
    assert applied.status_code==200,applied.text
    assert h.project.Proj_CustomDimensions['width']==56
    assert h.project.Proj_CustomDimensions['floorplan']['reference']['x']==-2


def test_false_source_labels_need_a_recorded_reason_before_they_can_be_excluded(harness,monkeypatch):
    draft=seeded_draft();geo,_=bp.to_geometry(draft['drawing'],bp.calibrate(draft,[reference()]))
    evidence={'plan_bounds':[20,20,980,980], 'rooms':[
        {'name':name,'area_text':'','box':[100+i*100,100,180+i*100,130]}
        for i,name in enumerate(('Hall','Title Block','Legend','Sheet Notes'))]}
    monkeypatch.setattr(routes,'generate_blueprint_layout',AsyncMock(return_value={
        'geometry':geo,'notes':[],'source_evidence':evidence}))
    h=harness
    generated=h.client.post('/capture/projects/7/blueprint/generate',json={'revision':1}).json()
    assert generated['quality']['status']=='blocked'
    invalid=h.client.put('/capture/projects/7/blueprint/draft',json={
        'revision':generated['revision'],'evidence_exclusions':[{'index':1,'reason':'wrong'}]})
    assert invalid.status_code==422
    corrections=[{'index':i,'reason':'This is printed drawing metadata, not an enclosed room.'} for i in (1,2,3)]
    saved=h.client.put('/capture/projects/7/blueprint/draft',json={
        'revision':generated['revision'],'evidence_exclusions':corrections})
    assert saved.status_code==200,saved.text
    assert saved.json()['quality']['status']!='blocked'
    assert len(saved.json()['source_evidence']['rooms'])==4
    approved=h.client.post('/capture/projects/7/blueprint/apply',json={
        'revision':saved.json()['revision'],'approve':True,'review_confirmed':True})
    assert approved.status_code==200,approved.text
    assert h.project.Proj_CustomDimensions['capture_provenance']['evidence_exclusions']==corrections


def test_ai_outage_keeps_manual_path_available(harness,monkeypatch):
    async def fail(data): raise routes.CaptureUnavailable('no key')
    monkeypatch.setattr(routes,'extract_blueprint',fail)
    h=harness
    assert h.client.post('/capture/projects/7/blueprint/analyze',json={'revision':1}).status_code==503
    result=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1,'outline':[[100,100],[900,100],[900,900],[100,900]]})
    assert result.status_code==200 and result.json()['drawing']['doors']==[]
    calibrated=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':2,'references':[reference()]})
    assert calibrated.status_code==200,calibrated.text


@pytest.mark.parametrize('role,tier,status',[('admin','premium',403),('planner','free',402)])
def test_permissions_are_enforced_on_the_server(harness,role,tier,status):
    h=harness;h.user.User_Type=role;h.user.User_Tier=tier
    assert h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1}).status_code==status


def test_ownership_is_checked_before_draft_lookup(monkeypatch):
    owned=AsyncMock(side_effect=HTTPException(404,'Project not found'))
    monkeypatch.setattr(routes,'get_owned_project',owned)
    db=SimpleNamespace(execute=AsyncMock())
    with pytest.raises(HTTPException) as error: asyncio.run(routes.locked(999,SimpleNamespace(User_ID=1),db))
    assert error.value.status_code==404
    db.execute.assert_not_called()


def test_reviewed_blueprint_flows_through_compliance_jupedsim_and_export_snapshot(harness):
    pytest.importorskip('jupedsim')
    from shapely.geometry import Point
    from app.compliance.router import _evaluate
    from app.simulation.engine_jupedsim import run_simulation
    from app.simulation.flow_canvas import layout_from_inputs, flow_snapshot_drawing
    from app.venue_geometry import enrich_opening
    h=harness
    response=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':1,'references':[reference()]}).json()
    geo=response['geometry']
    geo['doors'][0]['type']='entrance'
    geo['doors'].append({'id':'d2','edge':3,'edge_id':'edge-3','position':2,'width':1.5,'type':'exit'})
    response=h.client.put('/capture/projects/7/blueprint/draft',json={'revision':2,'geometry':geo,'reviewed':True,'issues_acknowledged':True})
    assert response.status_code==200,response.text
    revision=response.json()['revision']
    assert h.client.post('/capture/projects/7/blueprint/apply',json={'revision':revision}).status_code==200
    applied=h.project.Proj_CustomDimensions
    inputs={**applied,'placements':[],'occupancy':6,'rules':{},'project':SimpleNamespace(Proj_Occupancy=6,Proj_OccupancyClass='A-2')}
    inputs['doors']=[enrich_opening(d,applied['width'],applied['height'],applied['boundary']) for d in applied['doors']]
    _,summary=_evaluate(7,inputs)
    floor=structural_floor(geo['width'],geo['height'],geo['boundary'],geo['columns'],geo['partitions'])
    assert summary['floor_area']==pytest.approx(round(floor.area,2))
    assert response.json()['usable_area_m2']==summary['floor_area']
    result=run_simulation(inputs,{'phase':'Evacuation','seed':42})
    assert result['metrics']['exited_count']==6 and result['metrics']['ejected_count']==0
    for frame in result['timesteps']['frames']:
        assert all(floor.buffer(.025).covers(Point(frame[i:i+2])) for i in range(0,len(frame),2))
    snapshot=layout_from_inputs(inputs)
    assert snapshot['geometry']['boundary']==applied['boundary']
    assert snapshot['geometry']['partitions']==applied['partitions']
    assert 'image_url' not in str(snapshot) and 'original_url' not in str(snapshot)
    assert flow_snapshot_drawing(snapshot['geometry'],[],heatmap=result['heatmap']) is not None



def test_ai_blueprint_sanitizer_preserves_walls_doors_windows_and_features_and_heals_topology():
    raw_ai = {
        "scale_basis": "drawing_dimensions",
        "notes": ["Detected hall, foyer, doors, windows, columns, stage, ramp and stairs."],
        "geometry": {
            "format": 3,
            "width": 20,
            "height": 15,
            "floorplan": {
                "nodes": [
                    {"id": "n1", "x": 0, "y": 0},
                    {"id": "n2", "x": 24, "y": 0},
                    {"id": "n3", "x": 24, "y": 16},
                    {"id": "n4", "x": 0, "y": 16},
                    # Near-miss T-junctions for an interior divider at x=16 (8cm gap from top/bottom walls)
                    {"id": "n5", "x": 16, "y": 0.08},
                    {"id": "n6", "x": 16, "y": 15.92},
                ],
                "walls": [
                    {"id": "w_top", "start": "n1", "end": "n2", "thickness": 0.25, "kind": "fixed"},
                    {"id": "w_right", "start": "n2", "end": "n3", "thickness": 0.25, "kind": "fixed"},
                    {"id": "w_bottom", "start": "n3", "end": "n4", "thickness": 0.25, "kind": "fixed"},
                    {"id": "w_left", "start": "n4", "end": "n1", "thickness": 0.25, "kind": "fixed"},
                    {"id": "w_div", "start": "n5", "end": "n6", "thickness": 0.2, "kind": "partition"},
                ],
                "openings": [
                    # Main entrance double door on bottom wall slightly crossing the x=16 T-junction
                    {"id": "main_entry", "wall_id": "w_bottom", "position": 8.0, "width": 2.0, "kind": "double_door", "type": "main_entrance", "style": "double"},
                    # Emergency exit on left wall near corner (position 0.3 with width 1.0 -> negative start without clamping)
                    {"id": "fire_exit", "wall_id": "w_left", "position": 0.3, "width": 1.0, "kind": "exit_door", "type": "fire_exit"},
                    # Two windows on top wall that slightly overlap
                    {"id": "win1", "wall_id": "w_top", "position": 5.0, "width": 2.0, "kind": "window"},
                    {"id": "win2", "wall_id": "w_top", "position": 6.8, "width": 2.0, "kind": "glazing"},
                    # Internal passage on the divider wall
                    {"id": "pass1", "wall_id": "w_div", "position": 8.0, "width": 1.8, "kind": "archway"},
                ],
                "spaces": [
                    {"id": "ballroom", "name": "Grand Ballroom", "seed": [8, 8], "use": "ballroom", "active": True},
                    # Duplicate seed in Ballroom instead of Foyer — should automatically move to unassigned Foyer face
                    {"id": "foyer", "name": "Pre-Function Foyer", "seed": [9, 8], "use": "prefunction", "active": True},
                ],
                "features": [
                    {"id": "col1", "name": "Pillar 1", "kind": "pillar", "center": [6, 5], "radius": 0.35},
                    {"id": "stage1", "name": "Main Stage", "kind": "podium", "x": 1, "y": 4, "width": 3, "height_m": 6, "walkable": False},
                    {"id": "ramp1", "name": "Stage Ramp", "kind": "access_ramp", "start": [4, 6], "end": [5.2, 7.2], "walkable": True},
                    {"id": "stair1", "name": "Service Stairs", "kind": "staircase", "points": [[21, 1], [23, 1], [23, 3], [21, 3]]},
                ],
                "groups": [{"id": "all", "name": "Full Venue", "members": ["ballroom", "foyer", "missing_room"]}],
                "dimensions": [{"text": "24.0 m", "start": [0, 0], "end": [24, 0], "basis": "drawing"}],
            },
        },
    }
    sanitized = bp.sanitize_ai_blueprint_result(raw_ai)
    compiled = bp.validate_geometry(sanitized["geometry"])
    assert compiled["format"] == 3
    assert compiled["width"] == 24 and compiled["height"] == 16
    fp = compiled["floorplan"]
    assert len(fp["spaces"]) == 2
    assert {s["name"] for s in fp["spaces"]} == {"Grand Ballroom", "Pre-Function Foyer"}
    kinds = [o["kind"] for o in fp["openings"]]
    assert kinds.count("door") == 2
    assert kinds.count("window") == 2
    assert kinds.count("passage") == 1
    feature_kinds = {f["id"]: f["kind"] for f in fp["features"]}
    assert feature_kinds == {"col1": "column", "stage1": "stage", "ramp1": "ramp", "stair1": "obstacle"}
    assert fp["groups"][0]["members"] == ["ballroom", "foyer"]


def test_detected_assets_sanitize_and_save_draft_adjustments(harness, monkeypatch):
    draft = seeded_draft()
    geo, _ = bp.to_geometry(draft['drawing'], bp.calibrate(draft, [reference()]))
    monkeypatch.setattr(routes, 'generate_blueprint_layout', AsyncMock(return_value={
        'geometry': geo, 'scale_basis': 'estimated', 'notes': [],
        'detected_assets': [
            {'id': 'a1', 'kind': 'round_table', 'label': 'Round Table 1', 'x': 5.0, 'y': 4.0, 'width': 1.5, 'height': 1.5, 'rotation': 0},
            {'id': 'a2', 'kind': 'stage', 'label': 'Main Stage', 'x': 14.0, 'y': 5.0, 'width': 3.0, 'height': 4.0, 'rotation': 90},
            {'id': 'bad', 'kind': 'unknown_widget', 'x': 1, 'y': 1},
        ],
    }))
    h = harness
    gen = h.client.post('/capture/projects/7/blueprint/generate', json={'revision': 1})
    assert gen.status_code == 200, gen.text
    assets = gen.json()['detected_assets']
    assert len(assets) == 2
    assert assets[0]['kind'] == 'round_table'
    assert assets[1]['kind'] == 'stage'

    # User moves Round Table 1 and removes Stage before approving
    moved = [{**assets[0], 'x': 6.5, 'y': 5.5}]
    saved = h.client.put('/capture/projects/7/blueprint/draft', json={
        'revision': gen.json()['revision'],
        'detected_assets': moved,
    })
    assert saved.status_code == 200, saved.text
    assert len(saved.json()['detected_assets']) == 1
    assert saved.json()['detected_assets'][0]['x'] == 6.5
