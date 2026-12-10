from pydantic import BaseModel, ConfigDict, Field, field_validator


def _normalize_name(value: str) -> str:
    value = value.strip()
    if len(value) < 2:
        raise ValueError("Name must contain at least 2 non-whitespace characters")
    return value


def _validate_password_length(value: str) -> str:
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 UTF-8 bytes")
    return value


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)

    _normalize_name_field = field_validator("name")(_normalize_name)
    _password_bytes = field_validator("password")(_validate_password_length)


class PasswordResetRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    recovery_code: str = Field(min_length=32, max_length=40)
    new_password: str = Field(min_length=8, max_length=128)

    _normalize_name_field = field_validator("name")(_normalize_name)
    _password_bytes = field_validator("new_password")(_validate_password_length)

    @field_validator("recovery_code")
    @classmethod
    def normalize_recovery_code(cls, value: str) -> str:
        code = value.replace("-", "").replace(" ", "").upper()
        if len(code) != 32 or any(char not in "0123456789ABCDEF" for char in code):
            raise ValueError("Enter a valid recovery code")
        return code


class LoginRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=1, max_length=128)

    _normalize_name_field = field_validator("name")(_normalize_name)
    _password_bytes = field_validator("password")(_validate_password_length)


class UserOut(BaseModel):
    id: str
    name: str
    role: str

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RegistrationResponse(TokenResponse):
    recovery_codes: list[str]
