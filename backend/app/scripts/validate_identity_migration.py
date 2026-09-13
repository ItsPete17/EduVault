"""Phase 11 preservation checks; invoked only on validate_release's owned DB."""
from sqlalchemy import inspect, text


def validate_identity_migration(engine, run, env, user_id):
    tables = sorted(t for t in inspect(engine).get_table_names() if t != "alembic_version")
    columns = {t: [c["name"] for c in inspect(engine).get_columns(t)] for t in tables}

    def snapshot():
        with engine.connect() as connection:
            return {t: list(connection.execute(text(
                'SELECT ' + ','.join('"' + c + '"' for c in columns[t]) +
                ' FROM "' + t + '" ORDER BY ' + ','.join('"' + c + '"' for c in columns[t]))).mappings()) for t in tables}

    before = snapshot()
    for cycle in range(2):
        run(["-m", "alembic", "upgrade", "20260912_0008"], env)
        assert snapshot() == before, "Phase 11 must preserve all previous rows and roles"
        with engine.connect() as connection:
            assert connection.execute(text("SELECT count(*) FROM users WHERE email_verified_at IS NULL")).scalar_one() == 0
        # Full schema drift is checked at the latest release head.
        if cycle == 0:
            run(["-m", "alembic", "downgrade", "20260912_0007"], env)
    # Each unsafe state must keep the latest revision intact.
    for mutation in ("UPDATE users SET email_verified_at=NULL WHERE id=:id",
                     "UPDATE users SET hashed_password=NULL WHERE id=:id"):
        with engine.begin() as connection:
            connection.execute(text(mutation), {"id": user_id})
        run(["-m", "alembic", "downgrade", "20260912_0007"], env, expected_failure=True)
        with engine.begin() as connection:
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "20260912_0008"
            connection.execute(text("UPDATE users SET email_verified_at=now(), hashed_password='test-only' WHERE id=:id"), {"id": user_id})
    with engine.begin() as connection:
        connection.execute(text("""INSERT INTO user_sessions (id,user_id,created_at,last_seen_at,expires_at,
            device_label,auth_method,remember_me) VALUES ('00000000-0000-4000-8000-000000000001',:id,
            now(),now(),now()+interval '1 hour','Migration test','password',false)"""), {"id": user_id})
    run(["-m", "alembic", "downgrade", "20260912_0007"], env, expected_failure=True)
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM user_sessions WHERE id='00000000-0000-4000-8000-000000000001'"))
    print("Phase 11 legacy row/role/verification preservation, safe roundtrip, and unsafe downgrade guards passed", flush=True)
