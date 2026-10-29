"""Optional diagnostics hook shared by both solvers; never part of model inputs."""

from contextlib import contextmanager
from contextvars import ContextVar

_sink = ContextVar("simulation_progress", default=None)
_details = ContextVar("simulation_progress_details", default={})


def report(stage, **details):
    sink = _sink.get()
    if sink is not None:
        sink(stage, {**_details.get(), **details})


@contextmanager
def progress_context(**details):
    token = _details.set({**_details.get(), **details})
    try:
        yield
    finally:
        _details.reset(token)


@contextmanager
def reporting(sink):
    token = _sink.set(sink)
    try:
        yield
    finally:
        _sink.reset(token)
