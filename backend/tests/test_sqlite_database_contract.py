from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text

from app.models import Base


def _configure_sqlite(connection, _record):
    cursor = connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=10000")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


def test_complete_orm_schema_creates_in_sqlite_and_enforces_foreign_keys(tmp_path: Path):
    database = tmp_path / "kairos.sqlite3"
    engine = create_engine(f"sqlite:///{database}")
    event.listen(engine, "connect", _configure_sqlite)
    try:
        Base.metadata.create_all(engine)
        inspector = inspect(engine)
        assert set(Base.metadata.tables).issubset(set(inspector.get_table_names()))
        with engine.begin() as connection:
            assert connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1
            assert connection.exec_driver_sql("PRAGMA journal_mode").scalar_one().lower() == "wal"
            assert connection.exec_driver_sql("PRAGMA busy_timeout").scalar_one() == 10000
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    finally:
        engine.dispose()


def test_all_registered_foreign_keys_resolve_to_registered_tables():
    for table in Base.metadata.tables.values():
        for column in table.columns:
            for foreign_key in column.foreign_keys:
                assert foreign_key.column.table.name in Base.metadata.tables, (
                    f"{table.name}.{column.name} references an unregistered table"
                )


def test_bootstrap_creates_empty_database_and_stamps_current_head(tmp_path):
    import os
    import subprocess
    import sys

    database = tmp_path / "bootstrap.sqlite3"
    env = {
        **os.environ,
        "JWT_SECRET_KEY": "sqlite-bootstrap-test-secret",
        "SQLITE_DATABASE_PATH": str(database),
        "PYTHONPATH": str(Path(__file__).resolve().parents[1]),
    }
    subprocess.run(
        [sys.executable, "-m", "scripts.bootstrap_sqlite"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    with create_engine(f"sqlite:///{database}").connect() as connection:
        assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "20261229_45"
        assert connection.execute(text("SELECT COUNT(*) FROM accounts")).scalar_one() == 0
        assert connection.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
        institutes = connection.execute(text("""
            SELECT i.slug, d.normalized_domain, d.is_verified
            FROM institutions AS i
            JOIN institution_domains AS d ON d.institution_id = i.id
            ORDER BY i.slug
        """)).all()
        assert [(row.slug, row.normalized_domain, row.is_verified) for row in institutes] == [
            ("gati-shakti-vishwavidyalaya", "gsv.ac.in", 1),
            ("gsfc-university", "gsfcuniversity.ac.in", 1),
        ]


def test_legacy_profile_pictures_import_into_primary_database_without_overwrite(tmp_path):
    import sqlite3
    from scripts.bootstrap_sqlite import _import_legacy_profile_pictures

    primary = tmp_path / "primary.sqlite3"
    legacy = tmp_path / "legacy-profile-pictures.sqlite3"
    engine = create_engine(f"sqlite:///{primary}")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO accounts(id,email,password_hash,full_name,display_name) "
            "VALUES ('acct-1','a@example.test','x','A','A')"
        ))
    with sqlite3.connect(legacy) as source:
        source.execute(
            "CREATE TABLE profile_pictures(account_id TEXT PRIMARY KEY,mime_type TEXT NOT NULL,"
            "image_data BLOB NOT NULL,updated_at TEXT NOT NULL)"
        )
        source.execute(
            "INSERT INTO profile_pictures VALUES ('acct-1','image/png',?, '2026-12-29 00:00:00')",
            (b"legacy-image",),
        )
        source.commit()
    assert _import_legacy_profile_pictures(engine, legacy) == 1
    assert _import_legacy_profile_pictures(engine, legacy) == 0
    with engine.connect() as connection:
        row = connection.execute(text(
            "SELECT mime_type,image_data FROM profile_pictures WHERE account_id='acct-1'"
        )).one()
        assert row.mime_type == "image/png"
        assert bytes(row.image_data) == b"legacy-image"
    assert legacy.exists()
    engine.dispose()
