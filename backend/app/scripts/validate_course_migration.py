"""Phase 10 preservation checks, called only inside validate_release's new DB."""
from sqlalchemy import text


def validate_course_migration(engine, run, env, user_id, resource_id):
    run(["-m", "alembic", "downgrade", "20260911_0006"], env)
    with engine.begin() as connection:
        file_id = connection.execute(text("""INSERT INTO resource_files
            (resource_id, original_filename, stored_filename, storage_path, mime_type, extension, file_size)
            VALUES (:r, 'Historical notes.pdf', 'migration-test.pdf', 'test-only/migration-test.pdf',
                    'application/pdf', 'pdf', 128) RETURNING id"""), {"r": resource_id}).scalar_one()
        connection.execute(text("""INSERT INTO download_history
            (user_id, resource_id, resource_file_id, resource_title_snapshot, category_name_snapshot,
             subject_name_snapshot, subject_code_snapshot, original_filename_snapshot, extension_snapshot, file_size_snapshot)
            VALUES (:u, :r, :f, 'Authorized download title', 'Original category', 'Original subject',
                    'ORIG', 'Historical notes.pdf', 'pdf', 128)"""), {"u": user_id, "r": resource_id, "f": file_id})
        connection.execute(text("INSERT INTO saved_resources (user_id, resource_id) VALUES (:u,:r)"), {"u": user_id, "r": resource_id})
        connection.execute(text("INSERT INTO resource_view_history (user_id, resource_id) VALUES (:u,:r)"), {"u": user_id, "r": resource_id})
        connection.execute(text("INSERT INTO resource_reviews (resource_id, reviewer_id, decision, reason) VALUES (:r,:u,'rejected','Historical decision')"), {"u": user_id, "r": resource_id})
    tables = ("users", "categories", "subjects", "resources", "resource_files", "resource_reviews",
              "saved_resources", "resource_view_history", "download_history")

    def snapshot():
        with engine.connect() as connection:
            return {table: [dict(row) for row in connection.execute(text(f"SELECT * FROM {table} ORDER BY id")).mappings()]
                    for table in tables}

    before = snapshot()
    for _ in range(2):
        run(["-m", "alembic", "upgrade", "20260912_0007"], env)
        after = snapshot()
        for row in after["resources"]:
            assert row.pop("visibility") == "public", "Existing resources must remain public"
        assert after == before, "Phase 10 must preserve all previous rows, identifiers, timestamps, and snapshots"
        if _ == 0:
            run(["-m", "alembic", "downgrade", "20260911_0006"], env)
    with engine.begin() as connection:
        connection.execute(text("UPDATE resources SET visibility='course' WHERE id=:r"), {"r": resource_id})
    # Never silently expose a course resource by removing its audience column.
    run(["-m", "alembic", "downgrade", "20260911_0006"], env, expected_failure=True)
    with engine.begin() as connection:
        assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "20260912_0007"
        connection.execute(text("UPDATE resources SET visibility='public' WHERE id=:r"), {"r": resource_id})
    print("Phase 10 snapshot/file/review/save/view preservation and protected downgrade passed", flush=True)
