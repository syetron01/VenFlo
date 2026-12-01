import asyncio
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


def test_saved_broadcast_ignores_non_layout_project_score_updates(monkeypatch):
    import asyncio
    from app.projects import router as projects_router
    from app.canvas import router as canvas_router

    state = SimpleNamespace(score=75.0, x=2.0)

    class FakeProject:
        Proj_ID = 14
        Vntyp_ID = None
        Proj_CustomDimensions = {'width': 20, 'height': 15}
        Proj_Occupancy = 100
        Proj_OccupancyClass = 'A-1'

    class FakeRow:
        AsstP_ID = 1
        Asset_ID = 2
        AsstP_Rotation = 0
        AsstP_Width = 1.5
        AsstP_Height = 1.5

        @property
        def AsstP_X(self):
            return state.x

        @property
        def AsstP_Y(self):
            return 3.0

    class FakeScalars:
        def all(self):
            return [FakeRow()]

    class FakeResult:
        def scalars(self):
            return FakeScalars()

    class FakeSession:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def execute(self, *_args, **_kwargs): return FakeResult()

    async def get_proj(pid, uid, db):
        return FakeProject()

    monkeypatch.setattr(realtime, 'connected_session', FakeSession)
    monkeypatch.setattr(realtime, 'get_owned_project', get_proj)
    monkeypatch.setattr(projects_router, '_project_to_response', lambda p: {'Proj_ID': p.Proj_ID, 'Proj_SafetyScore': state.score})
    monkeypatch.setattr(canvas_router, '_placement_to_response', lambda r: {'AsstP_ID': r.AsstP_ID, 'AsstP_X': r.AsstP_X})

    streams = realtime.ProjectStreams()
    events = []

    async def capture(project_id, event):
        events.append(event)

    monkeypatch.setattr(streams, 'broadcast', capture)

    async def exercise():
        await streams.saved(14, 7)
        state.score = 92.0  # Compliance check score update only — NOT a layout edit
        await streams.saved(14, 7)
        state.x = 4.5  # Actual placement move
        await streams.saved(14, 7)

    asyncio.run(exercise())
    assert len(events) == 3
    assert events[0]['layout_changed'] is False
    assert events[1]['layout_changed'] is False
    assert events[2]['layout_changed'] is True


def test_rules_events_handles_client_disconnect_cleanly(monkeypatch):
    from fastapi import WebSocketDisconnect

    class FakeSession:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass

    async def authenticate(*_args, **_kwargs):
        return SimpleNamespace(User_ID=1)

    class FakeSocket:
        def __init__(self):
            self.calls = 0

        async def accept(self): pass

        async def receive_json(self):
            self.calls += 1
            if self.calls == 1:
                return {'type': 'auth', 'token': 'ok'}
            raise WebSocketDisconnect(code=1005)

        async def send_json(self, _data): pass

        async def close(self, code=1000):
            raise WebSocketDisconnect(code=1006)

    monkeypatch.setattr(realtime, 'connected_session', FakeSession)
    monkeypatch.setattr(realtime, 'get_current_user', authenticate)
    monkeypatch.setattr(realtime, 'rules_watchers', realtime.RulesWatchers())

    asyncio.run(realtime.rules_events(FakeSocket()))
    assert len(realtime.rules_watchers.clients) == 0


def test_rules_events_suppresses_disconnect_when_closing_on_auth_error(monkeypatch):
    from fastapi import HTTPException, WebSocketDisconnect

    class FakeSession:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass

    async def reject(*_args, **_kwargs):
        raise HTTPException(status_code=401, detail='Expired token')

    class FakeSocket:
        async def accept(self): pass
        async def receive_json(self): return {'type': 'auth', 'token': 'expired'}
        async def send_json(self, _data): pass
        async def close(self, code=1000): raise WebSocketDisconnect(code=1006)

    monkeypatch.setattr(realtime, 'connected_session', FakeSession)
    monkeypatch.setattr(realtime, 'get_current_user', reject)
    monkeypatch.setattr(realtime, 'rules_watchers', realtime.RulesWatchers())

    asyncio.run(realtime.rules_events(FakeSocket()))
    assert len(realtime.rules_watchers.clients) == 0
