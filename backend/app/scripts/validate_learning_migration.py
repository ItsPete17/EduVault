"""Called exclusively with validate_release's newly-created disposable database."""
from sqlalchemy import inspect, text


def validate_learning_migration(engine, run, env, user_id):
    tables = sorted(t for t in inspect(engine).get_table_names() if t != "alembic_version")
    columns = {t: [c["name"] for c in inspect(engine).get_columns(t)] for t in tables}
    def snapshot():
        with engine.connect() as db:
            return {t: list(db.execute(text('SELECT ' + ','.join('"' + c + '"' for c in columns[t]) +
                ' FROM "' + t + '" ORDER BY ' + ','.join('"' + c + '"' for c in columns[t]))).mappings()) for t in tables}
    before = snapshot()
    for cycle in range(2):
        run(["-m", "alembic", "upgrade", "head"], env)
        assert snapshot() == before, "Phase 12 must preserve all Phase 11 records"
        run(["-m", "alembic", "check"], env)
        if cycle == 0:
            run(["-m", "alembic", "downgrade", "20260912_0008"], env)
    with engine.begin() as db:
        file_id = db.scalar(text("SELECT id FROM resource_files ORDER BY id LIMIT 1"))
        assert file_id
        db.execute(text("""INSERT INTO media_progress(user_id,resource_file_id,first_started_at,
            last_position_seconds,max_position_seconds,last_watched_at)
            VALUES (:u,:f,now(),10,10,now())"""), {"u": user_id, "f": file_id})
    run(["-m", "alembic", "downgrade", "20260912_0008"], env, expected_failure=True)
    with engine.begin() as db:
        assert db.scalar(text("SELECT version_num FROM alembic_version")) == "20260913_0009"
        db.execute(text("DELETE FROM media_progress WHERE user_id=:u"), {"u": user_id})
        db.execute(text("INSERT INTO assistant_exchanges(user_id,question,response) VALUES (:u,'Safe test','{}'::jsonb)"), {"u": user_id})
    run(["-m", "alembic", "downgrade", "20260912_0008"], env, expected_failure=True)
    with engine.begin() as db:
        assert db.scalar(text("SELECT version_num FROM alembic_version")) == "20260913_0009"
        db.execute(text("DELETE FROM assistant_exchanges WHERE user_id=:u"), {"u": user_id})
    print("Phase 12 all prior table snapshots, safe roundtrip and learning-history downgrade guards passed", flush=True)
