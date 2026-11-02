import pytest
import socket
from types import SimpleNamespace
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from app import realtime
import database


@pytest.fixture
def client(monkeypatch):
    class Session:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def connection(self): pass

    async def authenticate(credentials, db):
        if credentials.credentials != 'owner-token': raise HTTPException(401)
        return SimpleNamespace(User_ID=7, User_FirstName='Alex', User_LastName='Planner')

    async def owned(project_id, user_id, db):
        if project_id != 14: raise HTTPException(404)

    async def saved(project_id, user_id, actor=None, force=False):
        if force:
            await realtime.streams.broadcast(project_id, {'type': 'project.snapshot',
                'project': {'Proj_ID': project_id}, 'placements': [], 'layout_changed': False})

    monkeypatch.setattr(realtime, 'streams', realtime.ProjectStreams())
    monkeypatch.setattr(database, 'AsyncSessionLocal', Session)
    monkeypatch.setattr(realtime, 'get_current_user', authenticate)
    monkeypatch.setattr(realtime, 'get_owned_project', owned)
    monkeypatch.setattr(realtime.streams, 'saved', saved)
    app = FastAPI()
    app.include_router(realtime.router)
    with TestClient(app) as client:
        yield client


def receive_type(socket, expected):
    for _ in range(10):
        event = socket.receive_json()
        if event['type'] == expected: return event
    raise AssertionError('Expected event missing')


def test_drag_preview_reaches_phone_with_authenticated_actor(client):
    with client.websocket_connect('/projects/14/events') as phone:
        phone.send_json({'type': 'auth', 'token': 'owner-token'})
        receive_type(phone, 'project.snapshot')
        with client.websocket_connect('/projects/14/events') as editor:
            editor.send_json({'type': 'auth', 'token': 'owner-token'})
            receive_type(editor, 'project.snapshot')
            editor.send_json({'type': 'placement.preview', 'placements': [
                {'AsstP_ID': 21, 'AsstP_X': 4.5, 'AsstP_Y': 2, 'Owner_ID': 99}]})
            event = receive_type(phone, 'placement.preview')
            assert event['actor'] == {'id': 7, 'name': 'Alex Planner'}
            assert event['placements'] == [{'AsstP_ID': 21, 'AsstP_X': 4.5, 'AsstP_Y': 2}]
            assert event['revision'] > 0


@pytest.mark.parametrize('project,token', [(14, 'invalid'), (99, 'owner-token')])
def test_stream_rejects_invalid_credentials_or_other_project(client, project, token):
    with client.websocket_connect(f'/projects/{project}/events') as socket:
        socket.send_json({'type': 'auth', 'token': token})
        with pytest.raises(WebSocketDisconnect): socket.receive_json()


def test_stream_closes_with_retry_code_when_database_dns_fails(client, monkeypatch):
    class UnreachableSession:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def connection(self):
            raise socket.gaierror(11001, 'getaddrinfo failed')

    monkeypatch.setattr(database, 'AsyncSessionLocal', UnreachableSession)
    with client.websocket_connect('/projects/14/events') as websocket:
        websocket.send_json({'type': 'auth', 'token': 'owner-token'})
        with pytest.raises(WebSocketDisconnect) as exc:
            websocket.receive_json()
    assert exc.value.code == 1013


def test_stream_retries_transient_database_dns_failure(client, monkeypatch):
    attempts = 0

    class RecoveringSession:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def connection(self):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise socket.gaierror(11001, 'getaddrinfo failed')

    monkeypatch.setattr(database, 'AsyncSessionLocal', RecoveringSession)
    with client.websocket_connect('/projects/14/events') as websocket:
        websocket.send_json({'type': 'auth', 'token': 'owner-token'})
        assert receive_type(websocket, 'project.snapshot')['project']['Proj_ID'] == 14
    assert attempts == 2


def test_layout_signature_changes_with_position_and_occupancy():
    base = {'width': 20, 'height': 15, 'occupancy': 10, 'placements': []}
    assert realtime.layout_signature(base) != realtime.layout_signature({**base, 'occupancy': 11})
    assert realtime.layout_signature(base) != realtime.layout_signature({**base,
        'placements': [{'id': 1, 'x': 2, 'y': 2, 'w': 1, 'h': 1}]})
