"""Initialize or upgrade the SQLite-only Kairos database without sample data."""
from __future__ import annotations

import argparse
import os
import sqlite3
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, event, inspect, text

from app.core.config import REPOSITORY_ROOT, settings
from app.models import Base


INSTITUTION_REGISTRY = (
    {
        "slug": "gati-shakti-vishwavidyalaya",
        "name": "Gati Shakti Vishwavidyalaya",
        "domain": "gsv.ac.in",
        "contact_email": "info@gsv.ac.in",
        "website_url": "https://gsv.ac.in",
    },
    {
        "slug": "gsfc-university",
        "name": "GSFC University",
        "domain": "gsfcuniversity.ac.in",
        "contact_email": "admission@gsfcuniversity.ac.in",
        "website_url": "https://www.gsfcuniversity.ac.in",
    },
)


def _path() -> Path:
    value = settings.SQLITE_DATABASE_PATH
    if not value.is_absolute():
        value = REPOSITORY_ROOT / value
    value.parent.mkdir(parents=True, exist_ok=True)
    return value


def _configure(connection, _record) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute(f"PRAGMA busy_timeout={int(settings.SQLITE_BUSY_TIMEOUT_MS)}")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA journal_mode=WAL")
    finally:
        cursor.close()


def _seed_institutions(engine) -> int:
    """Insert the curated institute/domain registry without creating user accounts."""
    inserted = 0
    with engine.begin() as connection:
        for item in INSTITUTION_REGISTRY:
            institution_id = str(uuid5(NAMESPACE_URL, f"kairos:institution:{item['slug']}"))
            result = connection.execute(
                text("""
                    INSERT INTO institutions
                        (id, name, slug, status, contact_email, website_url, created_by_account_id)
                    VALUES
                        (:id, :name, :slug, 'ACTIVE', :contact_email, :website_url, NULL)
                    ON CONFLICT(slug) DO NOTHING
                """),
                {
                    "id": institution_id,
                    "name": item["name"],
                    "slug": item["slug"],
                    "contact_email": item["contact_email"],
                    "website_url": item["website_url"],
                },
            )
            inserted += result.rowcount or 0

            stored_id = connection.scalar(
                text("SELECT id FROM institutions WHERE slug=:slug"),
                {"slug": item["slug"]},
            )
            if stored_id is None:
                raise RuntimeError(f"Could not resolve seeded institution {item['slug']}")

            existing_domain_owner = connection.scalar(
                text("SELECT institution_id FROM institution_domains WHERE normalized_domain=:domain"),
                {"domain": item["domain"]},
            )
            if existing_domain_owner is not None and existing_domain_owner != stored_id:
                raise RuntimeError(
                    f"Email domain {item['domain']} is already assigned to a different institution"
                )

            connection.execute(
                text("""
                    INSERT INTO institution_domains
                        (id, institution_id, normalized_domain, is_verified)
                    VALUES (:id, :institution_id, :domain, 1)
                    ON CONFLICT(normalized_domain) DO NOTHING
                """),
                {
                    "id": str(uuid5(NAMESPACE_URL, f"kairos:institution-domain:{item['domain']}")),
                    "institution_id": stored_id,
                    "domain": item["domain"],
                },
            )
    return inserted


def _import_legacy_profile_pictures(engine, legacy_path: Path) -> int:
    """Move existing profile images into the primary DB without deleting source data."""
    if not legacy_path.is_file():
        return 0
    source = sqlite3.connect(f"file:{legacy_path}?mode=ro", uri=True)
    try:
        exists = source.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='profile_pictures'"
        ).fetchone()
        if not exists:
            return 0
        rows = source.execute(
            "SELECT account_id, mime_type, image_data, updated_at FROM profile_pictures"
        ).fetchall()
    finally:
        source.close()
    imported = 0
    with engine.begin() as connection:
        for account_id, mime_type, image_data, updated_at in rows:
            result = connection.execute(
                text("""INSERT INTO profile_pictures(account_id, mime_type, image_data, updated_at)
                        SELECT :account_id, :mime_type, :image_data, :updated_at
                        WHERE EXISTS (SELECT 1 FROM accounts WHERE id=:account_id)
                        ON CONFLICT(account_id) DO NOTHING"""),
                {"account_id": account_id, "mime_type": mime_type,
                 "image_data": image_data, "updated_at": updated_at},
            )
            imported += result.rowcount or 0
    return imported


def bootstrap() -> Path:
    path = _path()
    url = f"sqlite:///{path}"
    engine = create_engine(url, future=True)
    event.listen(engine, "connect", _configure)
    try:
        tables = set(inspect(engine).get_table_names())
        legacy_pictures = REPOSITORY_ROOT / "backend" / "data" / "profile_pictures.sqlite3"
        if "alembic_version" in tables:
            os.environ["ALEMBIC_DATABASE_URL"] = url
            cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            command.upgrade(cfg, "head")
            imported = _import_legacy_profile_pictures(engine, legacy_pictures)
            if imported:
                print(f"Imported {imported} existing profile picture(s) into the primary database.")
            seeded = _seed_institutions(engine)
            print(f"Institution registry ready ({len(INSTITUTION_REGISTRY)} configured; {seeded} newly added).")
            return path
        user_tables = tables - {"sqlite_sequence"}
        if user_tables:
            raise RuntimeError(
                "Refusing to stamp an unversioned, non-empty SQLite database. "
                "Back it up and reconcile its schema before bootstrapping."
            )
        Base.metadata.create_all(engine)
        imported = _import_legacy_profile_pictures(engine, legacy_pictures)
        if imported:
            print(f"Imported {imported} existing profile picture(s) into the primary database.")
        os.environ["ALEMBIC_DATABASE_URL"] = url
        cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.stamp(cfg, "head")
        seeded = _seed_institutions(engine)
        print(f"Institution registry ready ({len(INSTITUTION_REGISTRY)} configured; {seeded} newly added).")
        with engine.connect() as connection:
            violations = connection.execute(text("PRAGMA foreign_key_check")).all()
            if violations:
                raise RuntimeError(f"SQLite foreign-key check failed: {violations[:10]}")
        return path
    finally:
        engine.dispose()


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    print(f"SQLite database ready: {bootstrap()}")
