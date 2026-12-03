from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

# ---- allowed values (kept in sync with the frontend dropdowns / filter pills) ----
ParcelStatus = Literal["Pending", "Assigned", "In Transit", "Delivered", "Failed", "RTO", "Cancelled"]
Priority = Literal["Standard", "High", "Urgent"]
PaymentType = Literal["Prepaid", "COD"]
RiderStatus = Literal["Available", "On Delivery", "Unavailable"]
DisruptionType = Literal["Breakdown", "Unavailable", "Urgent", "Cancellation", "Delay"]
Severity = Literal["Low", "Medium", "High"]

_strip = ConfigDict(str_strip_whitespace=True)


# ---------------- auth ----------------
class RegisterIn(BaseModel):
    model_config = _strip
    full_name: str = Field(min_length=2, max_length=120)
    company_name: Optional[str] = Field(default=None, max_length=160)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class VerifyEmailIn(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    id: str
    full_name: str
    company_name: Optional[str]
    email: EmailStr
    phone: Optional[str]
    is_verified: bool
    model_config = ConfigDict(from_attributes=True)


# ---------------- parcels ----------------
class ParcelIn(BaseModel):
    model_config = _strip
    # Optional: generated server-side (NX-BPL-#####) when omitted.
    tracking_number: Optional[str] = Field(default=None, max_length=40)
    customer_name: str = Field(min_length=1, max_length=120)
    customer_phone: Optional[str] = Field(default=None, max_length=30)
    address: str = Field(min_length=3)
    zone: Optional[str] = Field(default=None, max_length=100)
    status: ParcelStatus = "Pending"
    payment_type: PaymentType = "Prepaid"
    cod_amount: float = Field(default=0, ge=0)
    priority: Priority = "Standard"
    rider_id: Optional[str] = None


class ParcelUpdate(BaseModel):
    """PATCH body: only the fields present are changed. tracking_number is immutable."""
    model_config = _strip
    customer_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    customer_phone: Optional[str] = Field(default=None, max_length=30)
    address: Optional[str] = Field(default=None, min_length=3)
    zone: Optional[str] = Field(default=None, max_length=100)
    status: Optional[ParcelStatus] = None
    payment_type: Optional[PaymentType] = None
    cod_amount: Optional[float] = Field(default=None, ge=0)
    priority: Optional[Priority] = None
    rider_id: Optional[str] = None

    @model_validator(mode="after")
    def _required_fields_not_null(self):
        for name in ("customer_name", "address", "status", "payment_type", "priority", "cod_amount"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


# ---------------- riders ----------------
class RiderIn(BaseModel):
    model_config = _strip
    name: str = Field(min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=30)
    vehicle_number: Optional[str] = Field(default=None, max_length=30)
    vehicle_type: str = Field(default="2-Wheeler", max_length=30)
    capacity: int = Field(default=45, ge=1, le=500)
    status: RiderStatus = "Available"
    zone: Optional[str] = Field(default=None, max_length=100)


class RiderUpdate(BaseModel):
    model_config = _strip
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=30)
    vehicle_number: Optional[str] = Field(default=None, max_length=30)
    vehicle_type: Optional[str] = Field(default=None, max_length=30)
    capacity: Optional[int] = Field(default=None, ge=1, le=500)
    status: Optional[RiderStatus] = None
    zone: Optional[str] = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def _required_fields_not_null(self):
        for name in ("name", "vehicle_type", "capacity", "status"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


# ---------------- disruptions ----------------
class DisruptionIn(BaseModel):
    model_config = _strip
    disruption_type: DisruptionType
    description: str = Field(min_length=3, max_length=2000)
    severity: Severity = "Medium"
    rider_id: Optional[str] = None
