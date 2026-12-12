"""Reusable JWT authentication and RBAC role/zone dependencies."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.schemas.auth import UserProfile, UserRole
from app.services.auth_service import AuthService

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> UserProfile:
    """Validate Bearer JWT token and return the authenticated user profile."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    auth_service: AuthService = request.app.state.auth_service
    user = auth_service.verify_token(credentials.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_role(*allowed_roles: UserRole) -> Callable[..., UserProfile]:
    """Return a FastAPI dependency enforcing that the user has one of allowed_roles."""

    async def _check_role(
        user: Annotated[UserProfile, Depends(get_current_user)],
    ) -> UserProfile:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized for this operation",
            )
        return user

    return _check_role


def ensure_zone_access(user: UserProfile, zone_id: str | None) -> None:
    """Restrict field_operator users to their assigned farm zones."""
    if user.role != "field_operator":
        return
    if zone_id is None or zone_id not in user.assigned_zones:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Field operator is not assigned to zone '{zone_id or 'unknown'}'",
        )
