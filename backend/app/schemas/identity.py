from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, StrictBool, field_validator
from app.core.validation import normalize_email, validate_password_length
from app.schemas.course import PageQuery


class IdentityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmailInput(IdentityInput):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalized(cls, value):
        return normalize_email(str(value))


class TokenInput(IdentityInput):
    token: SecretStr = Field(min_length=20, max_length=200)


class NewPassword(IdentityInput):
    new_password: SecretStr

    @field_validator("new_password")
    @classmethod
    def password_policy(cls, value):
        validate_password_length(value.get_secret_value())
        return value


class ResetPassword(NewPassword, TokenInput):
    pass


class PasswordChange(NewPassword):
    current_password: SecretStr = Field(min_length=1, max_length=128)


class Reauthenticate(IdentityInput):
    current_password: SecretStr | None = Field(default=None, max_length=128)


class GoogleStart(Reauthenticate):
    remember_me: StrictBool = False
    purpose: Literal["login", "link"] = "login"


class ProfileUpdate(IdentityInput):
    full_name: str = Field(min_length=2, max_length=120)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value):
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least two characters")
        return cleaned


class LecturerRequestInput(IdentityInput):
    reason: str = Field(min_length=20, max_length=2000)
    department: str | None = Field(default=None, max_length=120)
    staff_identifier: str | None = Field(default=None, max_length=80)

    @field_validator("reason", "department", "staff_identifier")
    @classmethod
    def clean(cls, value):
        return value.strip() if value is not None else None

    @field_validator("reason")
    @classmethod
    def meaningful_reason(cls, value):
        if len(value) < 20:
            raise ValueError("Explain your request in at least 20 characters")
        return value


class LecturerRequestReview(IdentityInput):
    decision: Literal["approved", "rejected"]
    reason: str | None = Field(default=None, min_length=10, max_length=1000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value):
        if value is not None and len(value.strip()) < 10:
            raise ValueError("Provide at least 10 characters of feedback")
        return value.strip() if value else None


class LecturerRequestQuery(PageQuery):
    status: Literal["pending", "approved", "rejected", "cancelled"] | None = None


class LecturerRequestRead(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    reason: str
    department: str | None
    staff_identifier: str | None
    status: str
    review_reason: str | None
    reviewed_at: datetime | None
    created_at: datetime
