"""Connection retry must happen before endpoint work, never replay writes."""

import socket
import sys
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import database


def client_for(monkeypatch, errors, endpoint_error=None):
    state = {"connections": 0, "closed": 0, "endpoint_calls": 0}

    class Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            state["closed"] += 1

        async def connection(self):
            index = state["connections"]
            state["connections"] += 1
            error = errors[index] if index < len(errors) else None
            if error:
                raise error

    monkeypatch.setattr(database, "AsyncSessionLocal", Session)
    app = FastAPI()

    @app.post("/login")
    async def login(db=Depends(database.get_db)):
        state["endpoint_calls"] += 1
        if endpoint_error:
            raise endpoint_error
        return {"ok": True}

    return TestClient(app), state


def dns_failure():
    return socket.gaierror(11001, "getaddrinfo failed")


def test_normal_connection_runs_endpoint_once_and_closes_session(monkeypatch):
    client, state = client_for(monkeypatch, [])
    assert client.post("/login").json() == {"ok": True}
    assert state == {"connections": 1, "closed": 1, "endpoint_calls": 1}


def test_transient_dns_failure_retries_before_endpoint_work(monkeypatch):
    client, state = client_for(monkeypatch, [dns_failure(), dns_failure()])
    assert client.post("/login").status_code == 200
    assert state == {"connections": 3, "closed": 3, "endpoint_calls": 1}


def test_persistent_dns_failure_returns_503_without_calling_endpoint(monkeypatch):
    client, state = client_for(monkeypatch, [dns_failure() for _ in range(3)])
    response = client.post("/login")
    assert response.status_code == 503
    assert response.headers["retry-after"] == "5"
    assert "could not be resolved" in response.json()["detail"]
    assert state == {"connections": 3, "closed": 3, "endpoint_calls": 0}


def test_sqlalchemy_wrapped_dns_error_is_also_retried(monkeypatch):
    error = OperationalError(None, None, dns_failure())
    client, state = client_for(monkeypatch, [error])
    assert client.post("/login").status_code == 200
    assert state["connections"] == 2
    assert state["endpoint_calls"] == 1


def test_unrelated_database_error_is_not_retried(monkeypatch):
    error = OperationalError(None, None, ValueError("invalid credentials"))
    client, state = client_for(monkeypatch, [error])
    with pytest.raises(OperationalError):
        client.post("/login")
    assert state == {"connections": 1, "closed": 1, "endpoint_calls": 0}


def test_dns_failure_after_endpoint_starts_never_replays_its_operations(monkeypatch):
    client, state = client_for(monkeypatch, [], endpoint_error=dns_failure())
    with pytest.raises(socket.gaierror):
        client.post("/login")
    assert state == {"connections": 1, "closed": 1, "endpoint_calls": 1}
