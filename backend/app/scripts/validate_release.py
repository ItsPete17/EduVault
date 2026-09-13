"""Validate migrations and PostgreSQL regressions in a newly created disposable DB.

Requires a development/test configuration and CREATEDB permission. Never upgrades,
clears, or downgrades DATABASE_URL or an existing TEST_DATABASE_URL.
"""
from contextlib import ExitStack
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from uuid import uuid4

import httpx
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.scripts.benchmark_smoke import measure
from app.scripts.validate_course_migration import validate_course_migration
from app.scripts.validate_identity_migration import validate_identity_migration
from app.scripts.validate_learning_migration import validate_learning_migration


def stop_server(child: subprocess.Popen) -> None:
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=15)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=5)


def main() -> None:
    if settings.app_env not in {"development", "test"}:
        raise SystemExit("Release validation requires development/test configuration")
    name = "eduvault_phase12_test_" + uuid4().hex
    if not re.fullmatch(r"eduvault_phase12_test_[0-9a-f]{32}", name):
        raise SystemExit("Invalid disposable database name")
    base = make_url(settings.database_url)
    target = base.set(database=name)
    database_url = target.render_as_string(hide_password=False)
    maintenance = create_engine(base.set(database="postgres"), isolation_level="AUTOCOMMIT")
    isolated = None
    created = False
    secret = secrets.token_urlsafe(40)

    def run(arguments, environment, expected_failure=False):
        result = subprocess.run([sys.executable, *arguments], env=environment, capture_output=True, text=True, encoding="utf-8", errors="replace")
        output = result.stdout + result.stderr
        for private in (database_url, settings.database_url, base.password, secret):
            if private:
                output = output.replace(private, "[redacted]")
        print(output, end="", flush=True)
        if expected_failure:
            if not result.returncode:
                raise RuntimeError("Unsafe downgrade unexpectedly succeeded")
            return
        if result.returncode:
            raise RuntimeError("Validation subprocess failed: " + " ".join(arguments))

    try:
        with maintenance.connect() as connection:
            connection.execute(text(f'CREATE DATABASE "{name}"'))
        created = True
        print("Created a new isolated PostgreSQL test database", flush=True)
        with ExitStack() as cleanup:
            storage = cleanup.enter_context(tempfile.TemporaryDirectory(prefix="eduvault_phase10_storage_"))
            env = {**os.environ, "DATABASE_URL": database_url, "APP_ENV": "test", "SECRET_KEY": secret, "STORAGE_PATH": storage, "PYTHONIOENCODING": "utf-8"}
            env.pop("TEST_DATABASE_URL", None)
            run(["-m", "alembic", "upgrade", "head"], env)
            run(["-m", "alembic", "check"], env)
            run(["-m", "alembic", "downgrade", "20260819_0005"], env)
            isolated = create_engine(target)
            with isolated.begin() as connection:
                user_id = connection.execute(text("INSERT INTO users (full_name,email,hashed_password,role,is_active) VALUES ('Legacy test','legacy@phase9.invalid','test-only','lecturer',true) RETURNING id")).scalar_one()
                category_id = connection.execute(text("INSERT INTO categories (name,slug) VALUES ('Legacy test','legacy-test') RETURNING id")).scalar_one()
                subject_id = connection.execute(text("INSERT INTO subjects (name,code) VALUES ('Legacy test','LEGACY') RETURNING id")).scalar_one()
                resource_id = connection.execute(text("INSERT INTO resources (title,uploader_id,category_id,subject_id,status) VALUES ('Private legacy draft',:u,:c,:s,'pending') RETURNING id"), {"u": user_id, "c": category_id, "s": subject_id}).scalar_one()
                connection.execute(text("INSERT INTO download_history (user_id,resource_id) VALUES (:u,:r)"), {"u": user_id, "r": resource_id})
            run(["-m", "alembic", "upgrade", "head"], env)
            with isolated.connect() as connection:
                rows = connection.execute(text("SELECT resource_title_snapshot FROM download_history")).all()
                assert rows == [(None,)], "Legacy events must survive without private backfill"
            run(["-m", "alembic", "downgrade", "20260819_0005"], env)
            run(["-m", "alembic", "upgrade", "head"], env)
            run(["-m", "alembic", "check"], env)
            run(["-m", "alembic", "downgrade", "20260912_0007"], env)
            validate_course_migration(isolated, run, env, user_id, resource_id)
            validate_identity_migration(isolated, run, env, user_id)
            validate_learning_migration(isolated, run, env, user_id)
            with isolated.begin() as connection:
                assert connection.execute(text("SELECT count(*) FROM download_history")).scalar_one() == 2
                # Remove only fixtures created above, in this new disposable DB.
                connection.execute(text("DELETE FROM resources WHERE id=:id"), {"id": resource_id})
                connection.execute(text("DELETE FROM users WHERE id=:id"), {"id": user_id})
                connection.execute(text("DELETE FROM categories WHERE id=:id"), {"id": category_id})
                connection.execute(text("DELETE FROM subjects WHERE id=:id"), {"id": subject_id})
            print("Empty upgrade, legacy preservation, and latest/previous/latest round trip passed", flush=True)
            test_env = {**env, "DATABASE_URL": settings.database_url, "TEST_DATABASE_URL": database_url}
            run(["-m", "pytest", "-p", "no:cacheprovider"], test_env)
            run(["-m", "app.scripts.seed_catalog"], env)
            run(["-m", "app.scripts.seed_catalog"], env)
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            child = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            # Stop the owned server before removing the temporary storage tree.
            cleanup.callback(stop_server, child)
            root = f"http://127.0.0.1:{port}"
            with httpx.Client(timeout=5, trust_env=False) as client:
                for _ in range(50):
                    if child.poll() is not None:
                        raise RuntimeError("Isolated FastAPI startup failed")
                    try:
                        if client.get(root + "/api/v1/ready").status_code == 200:
                            break
                    except httpx.HTTPError:
                        pass
                    time.sleep(.2)
                else:
                    raise RuntimeError("Isolated FastAPI readiness timed out")
                assert client.get(root + "/api/v1/health").json()["status"] == "ok"
                specification = client.get(root + "/openapi.json").json()
                assert "/api/v1/admin/users/{user_id}" in specification["paths"]
                assert "/api/v1/courses/{course_id}/resources/{resource_id}/engagement" in specification["paths"]
                assert "/api/v1/notifications" in specification["paths"]
                assert "/api/v1/assistant/query" in specification["paths"]
                assert "/api/v1/resources/{resource_id}/files/{file_id}/stream" in specification["paths"]
                assert client.get(root + "/api/v1/admin/users").status_code == 401
                import json
                timings = measure(client, root + "/api/v1", 5)
                assert all(code == 200 for row in timings for code in row["statuses"])
                print(json.dumps({"development_smoke": timings}, indent=2), flush=True)
            print("Catalog bootstrap/idempotency, FastAPI startup, OpenAPI, health, readiness passed", flush=True)
    except Exception as exc:
        print("Release validation failed: " + type(exc).__name__ + ". Connection secrets are not printed.", flush=True)
        raise SystemExit(1) from None
    finally:
        if isolated is not None:
            isolated.dispose()
        if created:
            with maintenance.connect() as connection:
                connection.execute(text(f'DROP DATABASE "{name}"'))
            print("Removed only the newly created disposable test database", flush=True)
        maintenance.dispose()


if __name__ == "__main__":
    main()
