from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


# --- Auth Schemas ---

class UserRegisterRequest(BaseModel):
    fullName: str = Field(min_length=2, max_length=100)
    username: str = Field(min_length=3, max_length=30, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirmPassword: str = Field(min_length=8, max_length=128)

    @field_validator("fullName", "username")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserSignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty")
        return cleaned


class UserPublic(BaseModel):
    id: str
    fullName: str
    name: Optional[str] = None
    username: str
    email: str
    role: str
    totalPoints: int = 0
    createdAt: datetime


class AuthResponse(BaseModel):
    token: str
    accessToken: str
    tokenType: str = "bearer"
    user: UserPublic


# --- Match & Team Schemas ---

MatchFormat = Literal["T20", "ODI", "T10", "TEST"]
MatchStatus = Literal["UPCOMING", "LIVE", "PAUSED", "COMPLETED"]
ExtrasType = Literal["NONE", "WIDE", "NO_BALL", "BYE", "LEG_BYE"]
DismissalType = Literal["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET"]
PredictionBucket = Literal["0-5", "6-10", "11+"]


class TeamInfo(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    shortName: str = Field(min_length=2, max_length=5)
    color: str = Field(default="#009270", max_length=20)
    players: List[str] = Field(default_factory=list)

    @field_validator("shortName")
    @classmethod
    def upper_short(cls, v: str) -> str:
        return v.strip().upper()


class MatchCreateRequest(BaseModel):
    title: Optional[str] = None
    teamA: TeamInfo
    teamB: TeamInfo
    venue: str = Field(min_length=2, max_length=150)
    matchFormat: MatchFormat = "T20"
    totalOvers: Optional[int] = Field(default=None, ge=1, le=90)
    scheduledAt: datetime
    tossWinner: Optional[str] = None
    tossDecision: Optional[Literal["BAT", "BOWL", "FIELD"]] = "BAT"


class MatchUpdateRequest(BaseModel):
    title: Optional[str] = None
    venue: Optional[str] = None
    scheduledAt: Optional[datetime] = None
    status: Optional[MatchStatus] = None
    totalOvers: Optional[int] = Field(default=None, ge=1, le=90)
    battingTeam: Optional[str] = None
    bowlingTeam: Optional[str] = None
    tossWinner: Optional[str] = None
    tossDecision: Optional[Literal["BAT", "BOWL", "FIELD"]] = None
    striker: Optional[str] = None
    nonStriker: Optional[str] = None
    currentBowler: Optional[str] = None
    teamA: Optional[TeamInfo] = None
    teamB: Optional[TeamInfo] = None


class StartMatchRequest(BaseModel):
    battingTeam: Optional[str] = None
    tossWinner: Optional[str] = None
    tossDecision: Optional[Literal["BAT", "BOWL", "FIELD"]] = None
    striker: Optional[str] = None
    nonStriker: Optional[str] = None
    bowler: Optional[str] = None


class SetPlayersRequest(BaseModel):
    striker: Optional[str] = None
    nonStriker: Optional[str] = None
    bowler: Optional[str] = None


class CompleteMatchRequest(BaseModel):
    winner: Optional[str] = None
    result: Optional[str] = None


# --- Delivery / Simulator Schemas ---

class ExtrasInput(BaseModel):
    type: ExtrasType = "NONE"
    runs: int = Field(default=0, ge=0, le=7)


class WicketInput(BaseModel):
    isWicket: bool = False
    dismissalType: Optional[DismissalType] = None
    playerOut: Optional[str] = None
    fielder: Optional[str] = None


class SimulateBallRequest(BaseModel):
    runs: int = Field(default=0, ge=0, le=6)
    extras: ExtrasInput = Field(default_factory=ExtrasInput)
    wicket: WicketInput = Field(default_factory=WicketInput)
    batsman: Optional[str] = None
    nonStriker: Optional[str] = None
    bowler: Optional[str] = None
    newBatter: Optional[str] = None
    idempotencyKey: Optional[str] = Field(default=None, max_length=120)


# --- Prediction Schemas ---

class PredictionCreateRequest(BaseModel):
    matchId: str
    innings: int = Field(ge=1, le=2)
    overNumber: int = Field(ge=1, le=90)
    predictedBucket: PredictionBucket


class MatchPredictionRequest(BaseModel):
    innings: int = Field(ge=1, le=2)
    over: int = Field(ge=1, le=90)
    bucket: PredictionBucket


# --- Chat Schemas ---

class ChatCreateRequest(BaseModel):
    message: Optional[str] = Field(default=None, max_length=500)
    text: Optional[str] = Field(default=None, max_length=500)

    def resolved_text(self) -> str:
        raw = self.text if self.text is not None else self.message
        cleaned = (raw or "").strip()
        if not cleaned:
            raise ValueError("Message text cannot be empty")
        if len(cleaned) > 500:
            raise ValueError("Message exceeds 500 characters")
        return cleaned


# --- AI Schemas ---

class AIAskRequest(BaseModel):
    matchId: str
    question: str = Field(min_length=2, max_length=500)

    @field_validator("question")
    @classmethod
    def strip_q(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Question cannot be empty")
        return cleaned


class MatchAskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)

    @field_validator("question")
    @classmethod
    def strip_mq(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Question cannot be empty")
        return cleaned


class AIModerateRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class GenericResponse(BaseModel):
    model_config = ConfigDict(extra="allow")
    ok: bool = True
    message: Optional[str] = None
    data: Optional[Any] = None
