"""Authenticated project streams. Run one API worker for live drag previews.

Saved snapshots are also checked periodically so reconnects and changes made by
batch operations always converge to the database. Preview messages never write
to the database; the existing HTTP validation remains authoritative.
"""
import asyncio
import hashlib
import json
import math
import re
import time
from contextlib import suppress

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from database import connected_session
from app.auth.middleware import get_current_user
from app.models import AssetPlacement
from app.ownership import get_owned_project

router = APIRouter()


def layout_signature(inputs):
    from app.simulation.flow_canvas import layout_from_inputs
    inputs = {**inputs, 'placements': sorted(inputs.get('placements', []), key=lambda p: str(p.get('id', '')))}
    layout = layout_from_inputs(inputs)
    for placement in layout.get('placements', []):
        for key in ('artwork_image', 'artwork_key', 'color', 'label', 'name'):
            placement.pop(key, None)
    physics = [{key: value for key, value in placement.items() if key not in
        ('artwork_image', 'artwork_key', 'color', 'label', 'name')} for placement in inputs.get('placements', [])]
    return hashlib.sha256(json.dumps([layout, inputs.get('occupancy'), physics], sort_keys=True,
        separators=(',', ':'), default=str).encode()).hexdigest()


class ProjectStreams:
    def __init__(self):
        self.clients = {}
        self.locks = {}
        self.snapshots = {}
        self.layout_snapshots = {}
        self.sequence = 0

    async def broadcast(self, project_id, event):
        self.sequence += 1
        event = {**event, 'project_id': project_id, 'revision': self.sequence,
                 'updated_at': time.time()}
        for queue in list(self.clients.get(project_id, ())):
            if queue.full():
                # Disconnect a slow consumer; its reconnect gets a full snapshot.
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
                queue.put_nowait(None)
            else:
                queue.put_nowait(event)

    async def saved(self, project_id, user_id, actor=None, force=False):
        async with self.locks.setdefault(project_id, asyncio.Lock()):
            from app.projects.router import _project_to_response
            from app.canvas.router import _placement_to_response
            async with connected_session() as db:
                project = await get_owned_project(project_id, user_id, db)
                rows = (await db.execute(select(AssetPlacement).where(
                    AssetPlacement.Proj_ID == project_id).order_by(AssetPlacement.AsstP_ID))).scalars().all()
                snapshot = {'project': _project_to_response(project),
                            'placements': [_placement_to_response(row) for row in rows]}
                layout_only = {
                    'venue_type_id': project.Vntyp_ID,
                    'custom_dimensions': project.Proj_CustomDimensions,
                    'occupancy': project.Proj_Occupancy,
                    'occupancy_class': project.Proj_OccupancyClass,
                    'placements': [
                        {
                            'id': row.AsstP_ID,
                            'asset_id': row.Asset_ID,
                            'x': float(row.AsstP_X),
                            'y': float(row.AsstP_Y),
                            'w': float(row.AsstP_Width) if row.AsstP_Width is not None else None,
                            'h': float(row.AsstP_Height) if row.AsstP_Height is not None else None,
                            'rotation': row.AsstP_Rotation,
                        }
                        for row in rows
                    ],
                }
            digest = json.dumps(snapshot, sort_keys=True, default=str)
            layout_digest = json.dumps(layout_only, sort_keys=True, default=str)
            previous = self.snapshots.get(project_id)
            previous_layout = self.layout_snapshots.get(project_id)
            layout_changed = previous_layout is not None and previous_layout != layout_digest
            if force or previous != digest:
                self.snapshots[project_id] = digest
                self.layout_snapshots[project_id] = layout_digest
                await self.broadcast(project_id, {'type': 'project.snapshot', **snapshot,
                    'actor': actor, 'layout_changed': layout_changed})


streams = ProjectStreams()


@router.websocket('/projects/{project_id}/events')
async def project_events(socket: WebSocket, project_id: int):
    await socket.accept()
    queue = asyncio.Queue(maxsize=128)
    tasks = []
    try:
        # Authenticate in the first message so credentials never enter URLs/logs.
        auth = await asyncio.wait_for(socket.receive_json(), 10)
        if auth.get('type') != 'auth' or not isinstance(auth.get('token'), str):
            raise HTTPException(401)
        async with connected_session() as db:
            user = await get_current_user(HTTPAuthorizationCredentials(scheme='Bearer', credentials=auth['token']), db)
            await get_owned_project(project_id, user.User_ID, db)
            user_id = user.User_ID
            actor = {'id': user_id, 'name': f'{user.User_FirstName} {user.User_LastName}'.strip()}
        streams.clients.setdefault(project_id, set()).add(queue)

        async def send():
            while True:
                event = await queue.get()
                if event is None:
                    await socket.close(code=1013)
                    return
                await socket.send_json(event)

        async def refresh():
            while True:
                await asyncio.sleep(60)
                await streams.saved(project_id, user_id)

        async def receive():
            last = 0
            while True:
                message = await socket.receive_json()
                if message.get('type') == 'refresh':
                    await streams.saved(project_id, user_id, force=True)
                elif message.get('type') == 'project.preview' and time.monotonic() - last >= .045:
                    geometry = message.get('geometry')
                    if isinstance(geometry, dict) and len(json.dumps(geometry)) <= 2_000_000:
                        last = time.monotonic()
                        await streams.broadcast(project_id, {'type': 'project.preview', 'geometry': geometry, 'actor': actor})
                elif message.get('type') == 'placement.preview' and time.monotonic() - last >= .045:
                    changes = message.get('placements', [])
                    if not isinstance(changes, list) or len(changes) > 600:
                        continue
                    clean = []
                    for change in changes:
                        if not isinstance(change, dict) or not isinstance(change.get('AsstP_ID'), int):
                            continue
                        values = {key: value for key, value in change.items() if key in
                            ('AsstP_X', 'AsstP_Y', 'AsstP_Width', 'AsstP_Height', 'AsstP_Rotation')
                            and isinstance(value, (int, float)) and math.isfinite(value)}
                        clean.append({'AsstP_ID': change['AsstP_ID'], **values})
                    last = time.monotonic()
                    await streams.broadcast(project_id, {'type': 'placement.preview', 'placements': clean, 'actor': actor})
        tasks = [asyncio.create_task(send()), asyncio.create_task(refresh()), asyncio.create_task(receive())]
        await streams.saved(project_id, user_id, force=True)
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except HTTPException as exc:
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.close(code=1013 if exc.status_code == 503 else 1008)
    except (WebSocketDisconnect, asyncio.TimeoutError, ValueError):
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.close(code=1008)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        streams.clients.get(project_id, set()).discard(queue)


class RulesWatchers:
    """Everyone watching the fire-code ruleset, across projects.

    Rules are global, so this cannot ride the per-project stream: a planner
    looking at project A still needs to hear that an administrator changed a
    threshold. The message carries only a version stamp; clients re-fetch the
    rules over HTTP, which stays the single source of truth.
    """

    def __init__(self):
        self.clients = set()
        self.user_clients: dict[int, set] = {}

    def register(self, user_id: int, queue):
        self.clients.add(queue)
        self.user_clients.setdefault(user_id, set()).add(queue)

    def unregister(self, user_id: int | None, queue):
        self.clients.discard(queue)
        if user_id is not None and user_id in self.user_clients:
            self.user_clients[user_id].discard(queue)
            if not self.user_clients[user_id]:
                self.user_clients.pop(user_id, None)

    async def broadcast(self, version):
        event = {"type": "rules.changed", "version": version, "updated_at": time.time()}
        for queue in list(self.clients):
            if queue.full():
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            with suppress(asyncio.QueueFull):
                queue.put_nowait(event)

    async def notify_account_blocked(self, user_id: int, block_payload: dict):
        """Push an immediate account-blocked notice to a user's active sockets."""
        event = {"type": "account.blocked", "user_id": user_id, "block": block_payload}
        for queue in list(self.user_clients.get(user_id, ())):
            if queue.full():
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            with suppress(asyncio.QueueFull):
                queue.put_nowait(event)

    async def changed(self):
        """Announce the current ruleset version to every watcher."""
        from sqlalchemy import func
        from app.models import FireCodeRule
        async with connected_session() as db:
            version = (await db.execute(
                select(func.coalesce(func.max(FireCodeRule.Frcode_Version), 0)))).scalar()
        await self.broadcast(int(version or 0))


rules_watchers = RulesWatchers()


@router.websocket('/rules/events')
async def rules_events(socket: WebSocket):
    """Authenticated stream of fire-code ruleset changes."""
    await socket.accept()
    queue = asyncio.Queue(maxsize=16)
    tasks = []
    connected_user_id: int | None = None
    try:
        # Same handshake as the project stream: the token travels in the first
        # message, never in the URL.
        auth = await asyncio.wait_for(socket.receive_json(), 10)
        if auth.get("type") != "auth" or not isinstance(auth.get("token"), str):
            raise HTTPException(401)
        async with connected_session() as db:
            authed_user = await get_current_user(
                HTTPAuthorizationCredentials(scheme="Bearer", credentials=auth["token"]), db)
            connected_user_id = authed_user.User_ID
        rules_watchers.register(connected_user_id, queue)

        async def send():
            while True:
                await socket.send_json(await queue.get())

        async def receive():
            # Keeps the socket alive and lets a client ask for the current
            # version, closing the window where a commit landed while it was
            # disconnected and the event was therefore missed.
            while True:
                message = await socket.receive_json()
                if message.get("type") == "refresh":
                    await rules_watchers.changed()

        tasks = [asyncio.create_task(send()), asyncio.create_task(receive())]
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except HTTPException as exc:
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.close(code=1013 if exc.status_code == 503 else 1008)
    except (WebSocketDisconnect, asyncio.TimeoutError, ValueError, KeyError):
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.close(code=1008)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        rules_watchers.unregister(connected_user_id, queue)


async def publish_mutation(request, response):
    if request.method not in ('POST', 'PUT', 'PATCH', 'DELETE') or response.status_code >= 300:
        return
    match = re.match(r'^/(?:canvas/|compliance/|capture/|assistant/)?projects/(\d+)(?:/|$)', request.url.path)
    user = getattr(request.state, 'current_user', None)
    if match and user:
        project_id = int(match[1])
        if streams.clients.get(project_id):
            with suppress(HTTPException):
                await streams.saved(project_id, user.User_ID, actor={'id': user.User_ID,
                    'name': f'{user.User_FirstName} {user.User_LastName}'.strip()})
