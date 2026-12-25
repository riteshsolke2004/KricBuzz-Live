import asyncio
import re
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.api.deps import get_current_user
from app.core.exceptions import BadRequestError, ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.database.mongodb import get_database
from app.schemas import (
    AuthResponse,
    UserLoginRequest,
    UserPublic,
    UserRegisterRequest,
    UserSignupRequest,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _to_public(user_doc: dict) -> UserPublic:
    full_name = user_doc.get("fullName") or user_doc.get("name") or user_doc["username"]
    raw_role = str(user_doc.get("role", "fan"))
    return UserPublic(
        id=str(user_doc["_id"]),
        fullName=full_name,
        name=full_name,
        username=user_doc["username"],
        email=user_doc["email"],
        role=raw_role,
        totalPoints=int(user_doc.get("totalPoints", 0)),
        createdAt=user_doc["createdAt"],
    )


async def _derive_unique_username(db: AsyncIOMotorDatabase, name: str, email: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9_.-]", "", (name or email.split("@")[0]).replace(" ", "_")).lower()[:20]
    if len(base) < 3:
        base = "fan"
    candidate = base
    suffix = 1
    while await db.users.find_one({"usernameLower": candidate}):
        suffix += 1
        candidate = f"{base}{suffix}"
    return candidate


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(
    payload: UserSignupRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Contract endpoint: POST /api/auth/signup {email, password, name} -> {token, user}."""
    email_norm = payload.email.lower().strip()
    if await db.users.find_one({"email": email_norm}):
        raise ConflictError("An account with this email already exists")

    username = await _derive_unique_username(db, payload.name, email_norm)
    now = datetime.now(timezone.utc)
    user_doc = {
        "_id": uuid4().hex,
        "fullName": payload.name.strip(),
        "username": username,
        "usernameLower": username.lower(),
        "email": email_norm,
        "passwordHash": await asyncio.to_thread(hash_password, payload.password),
        "role": "fan",  # Enforced strictly on the server
        "totalPoints": 0,
        "createdAt": now,
    }
    try:
        await db.users.insert_one(user_doc)
    except DuplicateKeyError:
        raise ConflictError("Email or username is already registered")

    token = create_access_token(
        subject=user_doc["_id"],
        role=user_doc["role"],
        username=user_doc["username"],
    )
    return AuthResponse(token=token, accessToken=token, user=_to_public(user_doc))


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: UserRegisterRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if payload.password != payload.confirmPassword:
        raise BadRequestError("Passwords do not match")

    email_norm = payload.email.lower().strip()
    username_clean = payload.username.strip()
    username_lower = username_clean.lower()

    if await db.users.find_one({"email": email_norm}):
        raise ConflictError("An account with this email already exists")
    if await db.users.find_one({"usernameLower": username_lower}):
        raise ConflictError("This username is already taken")

    now = datetime.now(timezone.utc)
    user_doc = {
        "_id": uuid4().hex,
        "fullName": payload.fullName.strip(),
        "username": username_clean,
        "usernameLower": username_lower,
        "email": email_norm,
        "passwordHash": await asyncio.to_thread(hash_password, payload.password),
        "role": "fan",  # Always non-admin on public registration
        "totalPoints": 0,
        "createdAt": now,
    }

    try:
        await db.users.insert_one(user_doc)
    except DuplicateKeyError:
        raise ConflictError("Email or username is already registered")

    token = create_access_token(
        subject=user_doc["_id"],
        role=user_doc["role"],
        username=user_doc["username"],
    )
    return AuthResponse(token=token, accessToken=token, user=_to_public(user_doc))


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: UserLoginRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    email_norm = payload.email.lower().strip()
    user_doc = await db.users.find_one({"email": email_norm})
    if not user_doc or not await asyncio.to_thread(verify_password, payload.password, user_doc.get("passwordHash", "")):
        raise UnauthorizedError("Invalid email or password")

    token = create_access_token(
        subject=user_doc["_id"],
        role=user_doc.get("role", "fan"),
        username=user_doc["username"],
    )
    return AuthResponse(token=token, accessToken=token, user=_to_public(user_doc))


@router.get("/me", response_model=UserPublic)
async def get_me(current_user: dict = Depends(get_current_user)):
    return _to_public(current_user)
