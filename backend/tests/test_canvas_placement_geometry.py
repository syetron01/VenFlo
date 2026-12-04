"""Placement endpoints use ORM dimensions on the editable architectural floor."""
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock,MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from app.auth.middleware import get_current_user
from app.canvas import router as canvas_module
from app.floorplan import adapt_legacy,compile_floorplan
from app.models import Asset,AssetPlacement
from database import get_db


@pytest.fixture
def client(monkeypatch):
    geometry=compile_floorplan(adapt_legacy({'width':20,'height':15,'doors':[]}),20,15)
    project=SimpleNamespace(Proj_ID=2,Proj_CustomDimensions=geometry)
    asset=Asset(Asset_ID=1,Asset_Name='Desk',Asset_Category='Furniture',Asset_Width=4,Asset_Length=2)
    placement=AssetPlacement(AsstP_ID=10,Proj_ID=2,Asset_ID=1,AsstP_X=2,AsstP_Y=2,AsstP_Rotation=0)
    db=AsyncMock();db.add=MagicMock();db.get.return_value=asset
    result=MagicMock();result.scalar_one_or_none.return_value=placement;db.execute.return_value=result
    async def refresh(row):
        if row.AsstP_ID is None:row.AsstP_ID=11
    db.refresh.side_effect=refresh
    monkeypatch.setattr(canvas_module,'get_owned_project',AsyncMock(return_value=project))
    app=FastAPI();app.include_router(canvas_module.router)
    app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(User_ID=1,User_Type='planner')
    app.dependency_overrides[get_db]=lambda:db
    with TestClient(app) as http:yield http,db


def test_adding_uses_real_asset_columns_instead_of_frontend_dimensions(client):
    http,db=client
    response=http.post('/canvas/projects/2/placements',json={'Asset_ID':1,'AsstP_X':2,'AsstP_Y':2})
    assert response.status_code==201,response.text
    assert response.json()['Asset_ID']==1
    assert db.commit.await_count==1


def test_catalog_size_is_not_silently_replaced_with_a_one_metre_footprint(client):
    http,db=client
    response=http.post('/canvas/projects/2/placements',json={'Asset_ID':1,'AsstP_X':18.5,'AsstP_Y':2})
    assert response.status_code==422,response.text
    assert db.commit.await_count==0


def test_explicit_resizing_overrides_the_catalog_dimensions(client):
    http,_=client
    response=http.post('/canvas/projects/2/placements',json={'Asset_ID':1,'AsstP_X':18.5,'AsstP_Y':2,'AsstP_Width':1,'AsstP_Height':1})
    assert response.status_code==201,response.text
    assert response.json()['AsstP_Width']==1


def test_rotation_is_applied_to_the_default_catalog_footprint(client):
    http,_=client
    response=http.post('/canvas/projects/2/placements',json={'Asset_ID':1,'AsstP_X':17,'AsstP_Y':2,'AsstP_Rotation':90})
    assert response.status_code==201,response.text


def test_updating_an_existing_asset_uses_the_same_geometry_validation(client):
    http,db=client
    response=http.put('/canvas/projects/2/placements/10',json={'AsstP_X':18.5})
    assert response.status_code==422,response.text
    assert db.commit.await_count==0
    response=http.put('/canvas/projects/2/placements/10',json={'AsstP_X':18.5,'AsstP_Width':1,'AsstP_Height':1})
    assert response.status_code==200,response.text


def test_invalid_size_and_missing_assets_return_actionable_errors(client):
    http,db=client
    response=http.post('/canvas/projects/2/placements',json={'Asset_ID':1,'AsstP_X':2,'AsstP_Y':2,'AsstP_Width':0})
    assert response.status_code==422
    db.get.return_value=None
    assert http.post('/canvas/projects/2/placements',json={'Asset_ID':999,'AsstP_X':2,'AsstP_Y':2}).status_code==404


def test_batch_create_and_batch_delete_placements(client):
    http,db=client
    response=http.post('/canvas/projects/2/placements/batch',json={
        'placements':[
            {'Asset_ID':1,'AsstP_X':2,'AsstP_Y':2,'AsstP_Width':1,'AsstP_Height':1},
            {'Asset_ID':1,'AsstP_X':4,'AsstP_Y':2,'AsstP_Width':1,'AsstP_Height':1},
        ]
    })
    assert response.status_code==201,response.text
    assert len(response.json())==2
    assert db.commit.await_count==1

    del_response=http.post('/canvas/projects/2/placements/batch-delete',json={'placement_ids':[10,11]})
    assert del_response.status_code==204,del_response.text
    assert db.commit.await_count==2
