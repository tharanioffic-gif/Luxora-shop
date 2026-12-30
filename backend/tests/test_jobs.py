import asyncio
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from sqlalchemy import event

from app.core.database import engine
from app.services import jobs
from conftest import API


def test_ping_leaves_the_database_alone_and_is_not_a_visit(client, monkeypatch):
    statements = []
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    monkeypatch.setattr(jobs, "_last_request", 0.0)
    event.listen(engine, "before_cursor_execute", listener)
    try:
        assert client.get("/ping").json() == {"status": "ok"}
        assert statements == [] and jobs._last_request == 0.0
        client.get(f"{API}/catalog/categories")
        assert statements and jobs._last_request > 0
    finally:
        event.remove(engine, "before_cursor_execute", listener)


def test_housekeeping_follows_the_visitors(monkeypatch):
    monkeypatch.setattr(jobs, "_last_request", 1000.0)
    quiet = 1000.0 + jobs.ACTIVE_SECONDS
    assert jobs.maintenance_due(1000.0, None)
    assert jobs.maintenance_due(quiet - 1, quiet - 61)  # unpaid orders have expired by now
    assert not jobs.maintenance_due(quiet + 1, quiet - 59)
    assert jobs.maintenance_due(quiet + jobs.QUIET_INTERVAL_SECONDS, quiet)


def test_keep_awake_calls_ping_and_survives_failures(monkeypatch):
    seen = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(self.path)
            self.send_response(503 if len(seen) == 1 else 200)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(jobs, "KEEP_AWAKE_SECONDS", 0.05)

    async def run():
        task = asyncio.create_task(jobs.keep_awake_loop(f"http://127.0.0.1:{server.server_port}/"))
        for _ in range(100):
            await asyncio.sleep(0.05)
            if len(seen) >= 2:
                break
        task.cancel()

    try:
        asyncio.run(run())
    finally:
        server.shutdown()
        server.server_close()
    assert seen[:2] == ["/ping", "/ping"]
