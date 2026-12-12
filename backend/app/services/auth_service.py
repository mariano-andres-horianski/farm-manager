"""JWT authentication, Argon2 password verification, and demo account seeding."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import UserRow
from app.schemas.auth import UserProfile, UserRole

TOKEN_EXPIRE_SECONDS = 8 * 3600

_PASSWORD_HASH = PasswordHash.recommended()

# Cache Argon2 hashes for the 3 seeded demo accounts so repeated test startups stay fast.
_DEMO_SEED_SPECS: list[tuple[str, str, str, UserRole, str, list[str]]] = [
    (
        "user-admin",
        "admin@agripulse.local",
        "Elena Vance (Admin)",
        "admin",
        "admin123",
        ["field-north", "greenhouse-alpha", "utilities"],
    ),
    (
        "user-agronomist",
        "agronomist@agripulse.local",
        "Mateo Silva (Agronomist)",
        "agronomist",
        "agro123",
        ["field-north", "greenhouse-alpha", "utilities"],
    ),
    (
        "user-operator",
        "operator@agripulse.local",
        "Lucas Gomez (Field Operator)",
        "field_operator",
        "oper123",
        ["field-north", "greenhouse-alpha"],
    ),
]

_CACHED_SEED_HASHES: dict[str, str] = {
    uid: _PASSWORD_HASH.hash(pw) for uid, _, _, _, pw, _ in _DEMO_SEED_SPECS
}


class _StoredUser:
    """In-memory user record paired with its Argon2 password hash."""

    def __init__(self, profile: UserProfile, password_hash: str) -> None:
        self.profile = profile
        self.password_hash = password_hash


class AuthService:
    """Manages AgriPulse user accounts, Argon2 verification, and HS256 JWT tokens."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession] | None,
        jwt_secret: str,
    ) -> None:
        self.session_factory = session_factory
        self.jwt_secret = jwt_secret
        self._users_by_email: dict[str, _StoredUser] = {}
        self._users_by_id: dict[str, _StoredUser] = {}

    async def initialize(self) -> None:
        """Load persisted users from PostgreSQL and idempotently seed demo accounts."""
        if self.session_factory is not None:
            async with self.session_factory() as session:
                rows = (await session.scalars(select(UserRow))).all()
                for row in rows:
                    profile = UserProfile(
                        id=row.id,
                        email=row.email,
                        full_name=row.full_name,
                        role=row.role,  # type: ignore[arg-type]
                        assigned_zones=list(row.assigned_zones or []),
                        is_active=row.is_active,
                    )
                    stored = _StoredUser(profile, row.password_hash)
                    self._users_by_email[profile.email.lower()] = stored
                    self._users_by_id[profile.id] = stored

        now = datetime.now(UTC)
        new_rows: list[UserRow] = []
        for uid, email, full_name, role, _, zones in _DEMO_SEED_SPECS:
            if email.lower() in self._users_by_email:
                continue
            pw_hash = _CACHED_SEED_HASHES[uid]
            profile = UserProfile(
                id=uid,
                email=email,
                full_name=full_name,
                role=role,
                assigned_zones=list(zones),
                is_active=True,
            )
            stored = _StoredUser(profile, pw_hash)
            self._users_by_email[email.lower()] = stored
            self._users_by_id[uid] = stored
            if self.session_factory is not None:
                new_rows.append(
                    UserRow(
                        id=uid,
                        email=email,
                        full_name=full_name,
                        role=role,
                        password_hash=pw_hash,
                        assigned_zones=list(zones),
                        is_active=True,
                        created_at=now,
                    )
                )

        if new_rows and self.session_factory is not None:
            async with self.session_factory() as session:
                session.add_all(new_rows)
                await session.commit()

    def authenticate(self, email: str, password: str) -> UserProfile | None:
        stored = self._users_by_email.get(email.strip().lower())
        if stored is None or not stored.profile.is_active:
            return None
        if not _PASSWORD_HASH.verify(password, stored.password_hash):
            return None
        return stored.profile

    def get_demo_user(self, role: UserRole) -> UserProfile | None:
        for stored in self._users_by_id.values():
            if stored.profile.role == role and stored.profile.is_active:
                return stored.profile
        return None

    def list_users(self) -> list[UserProfile]:
        return [s.profile for s in self._users_by_id.values()]

    def create_access_token(self, user: UserProfile) -> tuple[str, int]:
        now = datetime.now(UTC)
        exp = now + timedelta(seconds=TOKEN_EXPIRE_SECONDS)
        payload: dict[str, Any] = {
            "sub": user.id,
            "email": user.email,
            "role": user.role,
            "zones": user.assigned_zones,
            "iat": int(now.timestamp()),
            "exp": int(exp.timestamp()),
        }
        token = jwt.encode(payload, self.jwt_secret, algorithm="HS256")
        return token, TOKEN_EXPIRE_SECONDS

    def verify_token(self, token: str) -> UserProfile | None:
        try:
            payload = jwt.decode(token, self.jwt_secret, algorithms=["HS256"])
        except jwt.InvalidTokenError:
            return None

        user_id = payload.get("sub")
        if not isinstance(user_id, str):
            return None

        stored = self._users_by_id.get(user_id)
        if stored is None or not stored.profile.is_active:
            return None
        return stored.profile
