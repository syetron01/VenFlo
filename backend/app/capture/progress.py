"""Opt-in progress events for the existing capture analysis endpoints."""

import asyncio
import json
import logging

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse

MEDIA_TYPE = "application/x-ndjson"
logger = logging.getLogger(__name__)


def photo_progress(report, total, label):
    """Count completed Gemini requests within the analysis portion of the bar."""
    completed = 0

    def finish_photo():
        nonlocal completed
        completed += 1
        report(10 + 75 * completed // total, label)

    return finish_photo


async def with_capture_progress(request, operation):
    if MEDIA_TYPE not in request.headers.get("accept", ""):
        return await operation(lambda *_: None)

    async def events():
        queue = asyncio.Queue()

        def report(percent, message):
            queue.put_nowait({"type": "progress", "percent": percent, "message": message})

        async def run():
            try:
                result = await operation(report)
                report(100, "Analysis complete")
                queue.put_nowait({"type": "result", "result": result})
            except HTTPException as exc:
                queue.put_nowait({"type": "error", "status": exc.status_code, "detail": exc.detail})
            except Exception:
                logger.exception("Capture analysis failed")
                queue.put_nowait({"type": "error", "status": 500, "detail": "Capture analysis failed. Try again."})

        task = asyncio.create_task(run())
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield "\n"
                    continue
                yield json.dumps(jsonable_encoder(event)) + "\n"
                if event["type"] in ("result", "error"):
                    break
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    return StreamingResponse(events(), media_type=MEDIA_TYPE,
                             headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"})
