from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.api.deps import get_current_user
from app.core.exceptions import BadRequestError, ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.database.mongodb import get_database
from app.schemas import AuthResponse, UserLoginRequest, UserPublic, UserRegisterRequest

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _to_public(user_doc: dict) -> UserPublic:
    return UserPublic(
        id=str(user_doc["_id"]),
        fullName=user_doc["fullName"],
        username=user_doc["username"],
        email=user_doc["email"],
        role=user_doc.get("role", "USER"),
        totalPoints=int(user_doc.get("totalPoints", 0)),
        createdAt=user_doc["createdAt"],
    )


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

    existing_email = await db.users.find_one({"email": email_norm})
    if existing_email:
        raise ConflictError("An account with this email already exists")

    existing_username = await db.users.find_one({"usernameLower": username_lower})
    if existing_username:
        raise ConflictError("This username is already taken")

    now = datetime.now(timezone.utc)
    user_doc = {
        "_id": uuid4().hex,
        "fullName": payload.fullName.strip(),
        "username": username_clean,
        "usernameLower": username_lower,
        "email": email_norm,
        "passwordHash": hash_password(payload.password),
        "role": "USER",  # Always USER on public registration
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
    return AuthResponse(accessToken=token, user=_to_public(user_doc))


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: UserLoginRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    email_norm = payload.email.lower().strip()
    user_doc = await db.users.find_one({"email": email_norm})
    if not user_doc or not verify_password(payload.password, user_doc.get("passwordHash", "")):
        raise UnauthorizedError("Invalid email or password")

    token = create_access_token(
        subject=user_doc["_id"],
        role=user_doc.get("role", "USER"),
        username=user_doc["username"],
    )
    return AuthResponse(accessToken=token, user=_to_public(user_doc))


@router.get("/me", response_model=UserPublic)
async def get_me(current_user: dict = Depends(get_current_user)):
    return _to_public(current_user)
