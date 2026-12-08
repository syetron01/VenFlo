from app import main as app_main


def test_slow_request_logging_threshold_exclusions_and_cooldown():
    app_main._last_slow_log_at.clear()

    # Normal 3.5s requests should not flood System Logs.
    assert app_main._should_log_slow_request("GET", "/canvas/assets", 3500.0, 200, now=100.0) is False

    # Expected long-running endpoints are excluded even above 8s.
    for method, path in [
        ("POST", "/notifications/projects/5/layout-exit"),
        ("POST", "/compliance/projects/5/check"),
        ("POST", "/assistant/projects/119/chat"),
        ("POST", "/canvas/projects/5/structure/preview"),
    ]:
        assert app_main._should_log_slow_request(method, path, 12000.0, 200, now=100.0) is False

    # Genuinely slow non-excluded routes log once, then respect the 5-minute cooldown across numeric IDs.
    assert app_main._should_log_slow_request("GET", "/projects/5", 9000.0, 200, now=100.0) is True
    assert app_main._should_log_slow_request("GET", "/projects/99", 9500.0, 200, now=200.0) is False
    assert app_main._should_log_slow_request("GET", "/projects/99", 9500.0, 200, now=401.0) is True
