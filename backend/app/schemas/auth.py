"""Authentication, RBAC role, and device command proxy schemas."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

UserRole = Literal["admin", "agronomist", "field_operator"]


class UserProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    role: UserRole
    assigned_zones: list[str]
    is_active: bool = True


class LoginRequest(BaseModel):
    email: str
    password: str


class DemoLoginRequest(BaseModel):
    role: UserRole


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserProfile


class DeviceCommandRequest(BaseModel):
    action: str
    value: bool | float | str | None = None


class DeviceCommandResult(BaseModel):
    device_id: str
    status: str
    message: str
