from typing import Any, Dict, Optional

import jwt
from fastapi import Depends, Header
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.database.mongodb import get_database


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> Dict[str, Any]:
    token = _extract_bearer(authorization)
    if not token:
        raise UnauthorizedError("Missing authentication token")
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Authentication token has expired")
    except jwt.InvalidTokenError:
        raise UnauthorizedError("Invalid authentication token")

    user_id = payload.get("sub")
    user = await db.users.find_one({"_id": user_id})
    if not user:
        raise UnauthorizedError("User account no longer exists")
    return user


async def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> Optional[Dict[str, Any]]:
    token = _extract_bearer(authorization)
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        return await db.users.find_one({"_id": payload.get("sub")})
    except Exception:
        return None


async def require_admin(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if str(current_user.get("role", "")).upper() != "ADMIN":
        raise ForbiddenError("Administrator access required")
    return current_user
