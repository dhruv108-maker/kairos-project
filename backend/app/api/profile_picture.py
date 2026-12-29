from __future__ import annotations

import base64
import os
import sqlite3
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.api.dependencies import CurrentAccount
from app.api.dependencies import account_roles, DbSession

router = APIRouter(prefix="/profile-picture", tags=["profile-picture"])
DB_PATH = Path(os.getenv("KAIROS_PROFILE_PICTURE_DB", str(Path(__file__).resolve().parents[2] / "data" / "profile_pictures.sqlite3")))
MAX_BYTES = 5 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.execute("""
        CREATE TABLE IF NOT EXISTS profile_pictures (
            account_id TEXT PRIMARY KEY,
            mime_type TEXT NOT NULL,
            image_data BLOB NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)
    return connection


@router.get("")
async def get_profile_picture(account: CurrentAccount, db: DbSession):
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection({"STUDENT", "FACULTY"}):
        raise HTTPException(status_code=403, detail="Profile pictures are available to student and faculty accounts only")
    with _connect() as connection:
        row = connection.execute(
            "SELECT mime_type, image_data FROM profile_pictures WHERE account_id = ?",
            (str(account.id),),
        ).fetchone()
    if row is None:
        return {"data_url": None}
    encoded = base64.b64encode(row[1]).decode("ascii")
    return {"data_url": f"data:{row[0]};base64,{encoded}"}


@router.put("", status_code=status.HTTP_200_OK)
async def save_profile_picture(
    account: CurrentAccount,
    db: DbSession,
    file: UploadFile = File(...),
):
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection({"STUDENT", "FACULTY"}):
        raise HTTPException(status_code=403, detail="Only student and faculty accounts can manage a profile picture")
    mime_type = (file.content_type or "").lower()
    if mime_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=415, detail="Use a JPG, PNG, or WebP image")
    data = await file.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Profile pictures must be smaller than 5 MiB")
    signatures = {
        "image/jpeg": data.startswith(bytes.fromhex("FFD8FF")),
        "image/png": data.startswith(bytes.fromhex("89504E470D0A1A0A")),
        "image/webp": len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP",
    }
    if not signatures[mime_type]:
        raise HTTPException(status_code=415, detail="The uploaded file does not match its image type")
    with _connect() as connection:
        connection.execute(
            """INSERT INTO profile_pictures(account_id, mime_type, image_data, updated_at)
               VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(account_id) DO UPDATE SET
                 mime_type=excluded.mime_type,
                 image_data=excluded.image_data,
                 updated_at=CURRENT_TIMESTAMP""",
            (str(account.id), mime_type, sqlite3.Binary(data)),
        )
    return {"message": "Profile picture saved"}


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_profile_picture(account: CurrentAccount, db: DbSession):
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection({"STUDENT", "FACULTY"}):
        raise HTTPException(status_code=403, detail="Only student and faculty accounts can manage a profile picture")
    with _connect() as connection:
        connection.execute("DELETE FROM profile_pictures WHERE account_id = ?", (str(account.id),))
    return None
