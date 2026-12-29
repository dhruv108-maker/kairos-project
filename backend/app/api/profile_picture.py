from __future__ import annotations

import base64

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.api.dependencies import CurrentAccount, DbSession, account_roles
from app.models.storage import ProfilePicture

router = APIRouter(prefix="/profile-picture", tags=["profile-picture"])
MAX_BYTES = 5 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}


async def _authorize_profile_picture(account, db) -> None:
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection({"STUDENT", "FACULTY"}):
        raise HTTPException(status_code=403, detail="Profile pictures are available to student and faculty accounts only")


@router.get("")
async def get_profile_picture(account: CurrentAccount, db: DbSession):
    await _authorize_profile_picture(account, db)
    picture = await db.get(ProfilePicture, str(account.id))
    if picture is None:
        return {"data_url": None}
    encoded = base64.b64encode(picture.image_data).decode("ascii")
    return {"data_url": f"data:{picture.mime_type};base64,{encoded}"}


@router.put("", status_code=status.HTTP_200_OK)
async def save_profile_picture(account: CurrentAccount, db: DbSession, file: UploadFile = File(...)):
    await _authorize_profile_picture(account, db)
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
    picture = await db.get(ProfilePicture, str(account.id))
    if picture is None:
        db.add(ProfilePicture(account_id=str(account.id), mime_type=mime_type, image_data=data))
    else:
        picture.mime_type = mime_type
        picture.image_data = data
    await db.commit()
    return {"message": "Profile picture saved"}


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_profile_picture(account: CurrentAccount, db: DbSession):
    await _authorize_profile_picture(account, db)
    picture = await db.get(ProfilePicture, str(account.id))
    if picture is not None:
        await db.delete(picture)
        await db.commit()
    return None
