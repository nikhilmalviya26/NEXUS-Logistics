import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db import Base, engine, get_db
from app.dependencies import get_current_user
from app.models.entities import Disruption, Parcel, Rider, User
from app.schemas import (
    DisruptionIn, ForgotPasswordIn, LoginIn, ParcelIn, ParcelUpdate, RegisterIn,
    ResetPasswordIn, RiderIn, RiderUpdate, UserOut, VerifyEmailIn,
)
from app.security import create_access_token, hash_password, new_otp, verify_password

if settings.environment != "development" and settings.secret_key.startswith("dev-only"):
    raise RuntimeError("Set a strong SECRET_KEY in the environment before running outside development.")

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.app_name,
    version="1.1.0",
    description="Backend API for NEXUS Logistics",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Parcel statuses that mean "no further delivery work is pending".
FINAL_PARCEL_STATUSES = ("Delivered", "Cancelled", "Failed", "RTO")
LOGIN_PAGE = "/app/nexus_logistics_login/code.html"


# ---------------- helpers ----------------

def iso(dt):
    """ISO-8601 with an explicit UTC offset (SQLite hands back naive datetimes)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def token_response(user):
    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
        "user": UserOut.model_validate(user).model_dump(),
    }


def rider_or_400(db: Session, rider_id):
    rider = db.get(Rider, rider_id)
    if not rider:
        raise HTTPException(status_code=400, detail="Selected rider does not exist")
    return rider


def parcel_out(p: Parcel, riders: dict):
    rider = riders.get(p.rider_id) if p.rider_id else None
    return {
        "id": p.id,
        "tracking_number": p.tracking_number,
        "customer_name": p.customer_name,
        "customer_phone": p.customer_phone,
        "address": p.address,
        "zone": p.zone,
        "status": p.status,
        "payment_type": p.payment_type,
        "cod_amount": p.cod_amount,
        "priority": p.priority,
        "rider_id": p.rider_id,
        "rider_name": rider.name if rider else None,
        "rider_vehicle": rider.vehicle_number if rider else None,
        "created_at": iso(p.created_at),
    }


def rider_counts(db: Session, rider_ids=None):
    """{rider_id: {'assigned': n, 'delivered': n, 'active': n}} from the parcels table."""
    q = db.query(Parcel.rider_id, Parcel.status, func.count(Parcel.id)).filter(Parcel.rider_id.is_not(None))
    if rider_ids is not None:
        q = q.filter(Parcel.rider_id.in_(list(rider_ids)))
    counts = {}
    for rider_id, status, n in q.group_by(Parcel.rider_id, Parcel.status).all():
        c = counts.setdefault(rider_id, {"assigned": 0, "delivered": 0, "active": 0})
        if status == "Cancelled":
            continue
        c["assigned"] += n
        if status == "Delivered":
            c["delivered"] += n
        if status not in FINAL_PARCEL_STATUSES:
            c["active"] += n
    return counts


def rider_out(r: Rider, counts: dict):
    c = counts.get(r.id, {"assigned": 0, "delivered": 0, "active": 0})
    return {
        "id": r.id,
        "name": r.name,
        "phone": r.phone,
        "vehicle_number": r.vehicle_number,
        "vehicle_type": r.vehicle_type,
        "capacity": r.capacity,
        "status": r.status,
        "zone": r.zone,
        "assigned_parcels": c["assigned"],
        "delivered_parcels": c["delivered"],
        "active_parcels": c["active"],
        "created_at": iso(r.created_at),
    }


def disruption_out(d: Disruption, riders: dict):
    rider = riders.get(d.rider_id) if d.rider_id else None
    return {
        "id": d.id,
        "disruption_type": d.disruption_type,
        "description": d.description,
        "severity": d.severity,
        "status": d.status,
        "rider_id": d.rider_id,
        "rider_name": rider.name if rider else None,
        "rider_vehicle": rider.vehicle_number if rider else None,
        "rider_zone": rider.zone if rider else None,
        "created_at": iso(d.created_at),
    }


def riders_by_id(db: Session):
    return {r.id: r for r in db.query(Rider).all()}


def new_tracking_number(db: Session):
    for _ in range(20):
        candidate = f"NX-BPL-{secrets.randbelow(90000) + 10000}"
        if not db.query(Parcel).filter(Parcel.tracking_number == candidate).first():
            return candidate
    raise HTTPException(status_code=500, detail="Could not generate a tracking number, please retry")


# ---------------- root / health ----------------

@app.get("/", include_in_schema=False)
def root():
    if settings.frontend_dir.is_dir():
        return RedirectResponse(LOGIN_PAGE)
    return {"message": "NEXUS Logistics API is running", "docs": "/docs"}


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "nexus-backend"}


# ---------------- AUTH ----------------

@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    email = payload.email.lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(status_code=409, detail="Email already registered")

    otp = new_otp()
    user = User(
        full_name=payload.full_name.strip(),
        company_name=payload.company_name,
        email=email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        is_verified=False,
        otp_hash=hash_password(otp),
        otp_expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    result = {
        "message": "Account created. Verify your email to continue.",
        "email": user.email,
        "verification_required": True,
    }
    # Development convenience only. In production send the OTP through an email provider.
    if settings.environment == "development":
        result["development_otp"] = otp
    return result


@app.post("/api/auth/verify-email")
def verify_email(payload: VerifyEmailIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    if not user or not user.otp_hash:
        raise HTTPException(status_code=400, detail="Invalid verification request")
    expiry = user.otp_expires_at
    if expiry and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if not expiry or expiry < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="OTP expired. Request a new code.")
    if not verify_password(payload.otp, user.otp_hash):
        raise HTTPException(status_code=400, detail="Incorrect verification code")
    user.is_verified = True
    user.otp_hash = None
    user.otp_expires_at = None
    db.commit()
    return {"message": "Email verified successfully", **token_response(user)}


@app.post("/api/auth/resend-otp")
def resend_otp(payload: ForgotPasswordIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    if not user or user.is_verified:
        return {"message": "If the account exists and is unverified, a new code has been generated."}
    otp = new_otp()
    user.otp_hash = hash_password(otp)
    user.otp_expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.commit()
    result = {"message": "A new verification code has been generated."}
    if settings.environment == "development":
        result["development_otp"] = otp
    return result


@app.post("/api/auth/login")
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive")
    if not user.is_verified:
        raise HTTPException(status_code=403, detail="Please verify your email before logging in")
    return token_response(user)


@app.get("/api/auth/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@app.post("/api/auth/forgot-password")
def forgot_password(payload: ForgotPasswordIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    result = {"message": "If the account exists, password reset instructions have been generated."}
    if not user:
        return result
    raw_token = secrets.token_urlsafe(32)
    user.reset_token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    user.reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=20)
    db.commit()
    if settings.environment == "development":
        result["development_reset_token"] = raw_token
    return result


@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    token_hash = hashlib.sha256(payload.token.strip().encode()).hexdigest()
    if not user or not user.reset_token_hash or not secrets.compare_digest(token_hash, user.reset_token_hash):
        raise HTTPException(status_code=400, detail="Invalid password reset token")
    expiry = user.reset_expires_at
    if expiry and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if not expiry or expiry < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Password reset token expired")
    user.password_hash = hash_password(payload.new_password)
    user.reset_token_hash = None
    user.reset_expires_at = None
    db.commit()
    return {"message": "Password reset successfully"}


# ---------------- DASHBOARD ----------------

@app.get("/api/dashboard/summary")
def dashboard_summary(db: Session = Depends(get_db), user=Depends(get_current_user)):
    by_status = dict(db.query(Parcel.status, func.count(Parcel.id)).group_by(Parcel.status).all())
    total_parcels = sum(by_status.values())

    rider_status = dict(db.query(Rider.status, func.count(Rider.id)).group_by(Rider.status).all())
    total_riders = sum(rider_status.values())
    active_riders = sum(rider_status.get(s, 0) for s in ("Available", "On Delivery", "Busy"))

    open_disruptions = db.query(Disruption).filter(Disruption.status == "Open").count()

    # Zone-wise delivery progress (cancelled parcels are excluded).
    zone_rows = (
        db.query(Parcel.zone, Parcel.status, func.count(Parcel.id))
        .filter(Parcel.status != "Cancelled")
        .group_by(Parcel.zone, Parcel.status)
        .all()
    )
    zones = {}
    for zone, status, n in zone_rows:
        z = zones.setdefault(zone or "Unzoned", {"zone": zone or "Unzoned", "total": 0, "delivered": 0})
        z["total"] += n
        if status == "Delivered":
            z["delivered"] += n

    riders = riders_by_id(db)
    open_items = (
        db.query(Disruption).filter(Disruption.status == "Open")
        .order_by(Disruption.created_at.desc()).limit(3).all()
    )

    latest_parcels = db.query(Parcel).order_by(Parcel.created_at.desc()).limit(6).all()
    latest_disruptions = db.query(Disruption).order_by(Disruption.created_at.desc()).limit(6).all()
    activity = [
        {"kind": "parcel", "created_at": iso(p.created_at), **parcel_out(p, riders)} for p in latest_parcels
    ] + [
        {"kind": "disruption", **disruption_out(d, riders)} for d in latest_disruptions
    ]
    activity.sort(key=lambda a: a["created_at"] or "", reverse=True)

    return {
        # original keys (kept for compatibility)
        "total_parcels": total_parcels,
        "pending_parcels": by_status.get("Pending", 0),
        "delivered_parcels": by_status.get("Delivered", 0),
        "total_riders": total_riders,
        "active_riders": active_riders,
        "open_disruptions": open_disruptions,
        # additions used by the dashboard UI
        "assigned_parcels": by_status.get("Assigned", 0),
        "in_transit_parcels": by_status.get("In Transit", 0),
        "failed_parcels": by_status.get("Failed", 0) + by_status.get("RTO", 0),
        "cancelled_parcels": by_status.get("Cancelled", 0),
        "available_riders": rider_status.get("Available", 0),
        "on_delivery_riders": rider_status.get("On Delivery", 0),
        "unavailable_riders": rider_status.get("Unavailable", 0),
        "zones": sorted(zones.values(), key=lambda z: -z["total"]),
        "open_disruption_items": [disruption_out(d, riders) for d in open_items],
        "recent_activity": activity[:6],
    }


# ---------------- PARCELS ----------------

@app.get("/api/parcels")
def list_parcels(status_filter: str | None = None, search: str | None = None,
                 db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(Parcel)
    if status_filter and status_filter.lower() != "all":
        q = q.filter(Parcel.status == status_filter)
    if search:
        term = f"%{search}%"
        q = q.filter((Parcel.tracking_number.ilike(term)) |
                     (Parcel.customer_name.ilike(term)) |
                     (Parcel.address.ilike(term)))
    riders = riders_by_id(db)
    return [parcel_out(p, riders) for p in q.order_by(Parcel.created_at.desc()).all()]


@app.post("/api/parcels", status_code=201)
def create_parcel(payload: ParcelIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    data = payload.model_dump()
    data["tracking_number"] = (data.get("tracking_number") or "").strip() or new_tracking_number(db)
    if db.query(Parcel).filter(Parcel.tracking_number == data["tracking_number"]).first():
        raise HTTPException(status_code=409, detail="Tracking number already exists")
    if data.get("rider_id"):
        rider_or_400(db, data["rider_id"])
        if data["status"] == "Pending":
            data["status"] = "Assigned"
    else:
        data["rider_id"] = None
    parcel = Parcel(**data)
    db.add(parcel)
    db.commit()
    db.refresh(parcel)
    return parcel_out(parcel, riders_by_id(db))


@app.patch("/api/parcels/{parcel_id}")
def update_parcel(parcel_id: str, payload: ParcelUpdate, db: Session = Depends(get_db),
                  user=Depends(get_current_user)):
    parcel = db.get(Parcel, parcel_id)
    if not parcel:
        raise HTTPException(status_code=404, detail="Parcel not found")
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("rider_id"):
        rider_or_400(db, changes["rider_id"])
    for key, value in changes.items():
        setattr(parcel, key, value)
    db.commit()
    db.refresh(parcel)
    return parcel_out(parcel, riders_by_id(db))


@app.delete("/api/parcels/{parcel_id}")
def delete_parcel(parcel_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    parcel = db.get(Parcel, parcel_id)
    if not parcel:
        raise HTTPException(status_code=404, detail="Parcel not found")
    db.delete(parcel)
    db.commit()
    return {"message": "Parcel deleted"}


# ---------------- RIDERS ----------------

@app.get("/api/riders")
def list_riders(status_filter: str | None = None, search: str | None = None,
                db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(Rider)
    if status_filter and status_filter.lower() != "all":
        q = q.filter(Rider.status == status_filter)
    if search:
        term = f"%{search}%"
        q = q.filter((Rider.name.ilike(term)) | (Rider.vehicle_number.ilike(term)) | (Rider.zone.ilike(term)))
    riders = q.order_by(Rider.created_at.desc()).all()
    counts = rider_counts(db, [r.id for r in riders]) if riders else {}
    return [rider_out(r, counts) for r in riders]


@app.post("/api/riders", status_code=201)
def create_rider(payload: RiderIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    rider = Rider(**payload.model_dump())
    db.add(rider)
    db.commit()
    db.refresh(rider)
    return rider_out(rider, {})


@app.patch("/api/riders/{rider_id}")
def update_rider(rider_id: str, payload: RiderUpdate, db: Session = Depends(get_db),
                 user=Depends(get_current_user)):
    rider = db.get(Rider, rider_id)
    if not rider:
        raise HTTPException(status_code=404, detail="Rider not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(rider, key, value)
    db.commit()
    db.refresh(rider)
    return rider_out(rider, rider_counts(db, [rider.id]))


@app.delete("/api/riders/{rider_id}")
def delete_rider(rider_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    rider = db.get(Rider, rider_id)
    if not rider:
        raise HTTPException(status_code=404, detail="Rider not found")
    # Parcels that were only "Assigned" go back to the pool; every parcel/disruption loses the link.
    db.query(Parcel).filter(Parcel.rider_id == rider_id, Parcel.status == "Assigned") \
        .update({Parcel.status: "Pending"}, synchronize_session=False)
    db.query(Parcel).filter(Parcel.rider_id == rider_id) \
        .update({Parcel.rider_id: None}, synchronize_session=False)
    db.query(Disruption).filter(Disruption.rider_id == rider_id) \
        .update({Disruption.rider_id: None}, synchronize_session=False)
    db.delete(rider)
    db.commit()
    return {"message": "Rider removed"}


# ---------------- DISRUPTIONS ----------------

@app.get("/api/disruptions")
def list_disruptions(db: Session = Depends(get_db), user=Depends(get_current_user)):
    riders = riders_by_id(db)
    items = db.query(Disruption).order_by(Disruption.created_at.desc()).all()
    return [disruption_out(d, riders) for d in items]


@app.post("/api/disruptions", status_code=201)
def create_disruption(payload: DisruptionIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    data = payload.model_dump()
    if data.get("rider_id"):
        rider_or_400(db, data["rider_id"])
    else:
        data["rider_id"] = None
    disruption = Disruption(**data)
    db.add(disruption)
    db.commit()
    db.refresh(disruption)
    return disruption_out(disruption, riders_by_id(db))


@app.patch("/api/disruptions/{disruption_id}/resolve")
def resolve_disruption(disruption_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    item = db.get(Disruption, disruption_id)
    if not item:
        raise HTTPException(status_code=404, detail="Disruption not found")
    item.status = "Resolved"
    db.commit()
    db.refresh(item)
    return disruption_out(item, riders_by_id(db))


# ---------------- FRONTEND (same-origin, so no CORS needed) ----------------
# Registered last so it never shadows an /api route.
if settings.frontend_dir.is_dir():
    app.mount("/app", StaticFiles(directory=str(settings.frontend_dir)), name="frontend")
