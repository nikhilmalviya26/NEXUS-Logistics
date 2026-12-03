"""End-to-end API tests (FastAPI TestClient + a throw-away SQLite file).

    pip install -r requirements-dev.txt
    pytest -v
"""
import os
import tempfile

_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["ENVIRONMENT"] = "development"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)
EMAIL, PASSWORD = "ops@bhopalswift.in", "Secret#123"


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def token():
    r = client.post("/api/auth/register", json={
        "full_name": "Rajesh Kulkarni", "company_name": "Bhopal Swift", "email": EMAIL,
        "phone": "98260 44120", "password": PASSWORD})
    assert r.status_code == 201, r.text
    otp = r.json()["development_otp"]
    assert len(otp) == 6

    # unverified accounts cannot log in
    r = client.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert r.status_code == 403

    # wrong OTP is rejected, right OTP verifies and returns a JWT
    assert client.post("/api/auth/verify-email", json={"email": EMAIL, "otp": "000000" if otp != "000000" else "111111"}).status_code == 400
    r = client.post("/api/auth/verify-email", json={"email": EMAIL, "otp": otp})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]

    r = client.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert r.status_code == 200
    return r.json()["access_token"]


def test_duplicate_registration(token):
    r = client.post("/api/auth/register", json={"full_name": "X Y", "email": EMAIL, "password": "Secret#123"})
    assert r.status_code == 409


def test_bad_login(token):
    assert client.post("/api/auth/login", json={"email": EMAIL, "password": "nope-nope"}).status_code == 401


def test_me_and_unauthorized(token):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers=auth_headers("garbage")).status_code == 401
    r = client.get("/api/auth/me", headers=auth_headers(token))
    assert r.status_code == 200 and r.json()["email"] == EMAIL
    for path in ("/api/parcels", "/api/riders", "/api/disruptions", "/api/dashboard/summary"):
        assert client.get(path).status_code == 401, path


def test_forgot_and_reset_password(token):
    r = client.post("/api/auth/forgot-password", json={"email": EMAIL})
    reset = r.json()["development_reset_token"]
    assert client.post("/api/auth/reset-password", json={"email": EMAIL, "token": "bad", "new_password": "Another#456"}).status_code == 400
    assert client.post("/api/auth/reset-password", json={"email": EMAIL, "token": reset, "new_password": "Another#456"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 401
    assert client.post("/api/auth/login", json={"email": EMAIL, "password": "Another#456"}).status_code == 200


def test_rider_crud(token):
    h = auth_headers(token)
    r = client.post("/api/riders", headers=h, json={"name": "Vikram Singh", "vehicle_number": "MP-04-AB-1120", "capacity": 45, "zone": "Kolar Road"})
    assert r.status_code == 201, r.text
    rider = r.json()
    assert rider["status"] == "Available" and rider["assigned_parcels"] == 0

    assert client.post("/api/riders", headers=h, json={"name": "A", "capacity": 0}).status_code == 422

    r = client.patch(f"/api/riders/{rider['id']}", headers=h, json={"status": "On Delivery", "capacity": 40})
    assert r.status_code == 200 and r.json()["status"] == "On Delivery" and r.json()["capacity"] == 40
    assert client.patch(f"/api/riders/{rider['id']}", headers=h, json={"status": "Flying"}).status_code == 422
    assert client.patch("/api/riders/nope", headers=h, json={"capacity": 5}).status_code == 404

    assert any(x["id"] == rider["id"] for x in client.get("/api/riders", headers=h).json())
    assert client.get("/api/riders?search=Vikram", headers=h).json()[0]["id"] == rider["id"]


def test_parcel_crud_and_rider_counts(token):
    h = auth_headers(token)
    rider = client.post("/api/riders", headers=h, json={"name": "Amit Verma", "capacity": 45}).json()

    r = client.post("/api/parcels", headers=h, json={
        "customer_name": "Ananya Deshmukh", "address": "Plot 42, MP Nagar, Bhopal", "rider_id": rider["id"], "priority": "Urgent"})
    assert r.status_code == 201, r.text
    parcel = r.json()
    assert parcel["tracking_number"].startswith("NX-BPL-")
    assert parcel["status"] == "Assigned"           # rider supplied -> auto Assigned
    assert parcel["rider_name"] == "Amit Verma"

    assert client.post("/api/parcels", headers=h, json={"customer_name": "", "address": "x"}).status_code == 422
    assert client.post("/api/parcels", headers=h, json={"customer_name": "Z", "address": "Somewhere", "rider_id": "missing"}).status_code == 400
    assert client.post("/api/parcels", headers=h, json={"customer_name": "Z", "address": "Somewhere", "tracking_number": parcel["tracking_number"]}).status_code == 409

    r = client.patch(f"/api/parcels/{parcel['id']}", headers=h, json={"status": "Delivered"})
    assert r.status_code == 200 and r.json()["status"] == "Delivered"
    assert client.patch(f"/api/parcels/{parcel['id']}", headers=h, json={"status": "Teleported"}).status_code == 422
    assert client.patch(f"/api/parcels/{parcel['id']}", headers=h, json={"customer_name": None}).status_code == 422

    riders = {x["id"]: x for x in client.get("/api/riders", headers=h).json()}
    assert riders[rider["id"]]["assigned_parcels"] == 1 and riders[rider["id"]]["delivered_parcels"] == 1

    assert any(p["id"] == parcel["id"] for p in client.get("/api/parcels", headers=h).json())
    assert client.get("/api/parcels?status_filter=Delivered", headers=h).json()
    assert client.get("/api/parcels?search=Deshmukh", headers=h).json()

    # unassign by sending an explicit null
    r = client.patch(f"/api/parcels/{parcel['id']}", headers=h, json={"rider_id": None})
    assert r.status_code == 200 and r.json()["rider_id"] is None

    assert client.delete(f"/api/parcels/{parcel['id']}", headers=h).status_code == 200
    assert client.delete(f"/api/parcels/{parcel['id']}", headers=h).status_code == 404


def test_delete_rider_unassigns_parcels(token):
    h = auth_headers(token)
    rider = client.post("/api/riders", headers=h, json={"name": "Rohit Sharma"}).json()
    parcel = client.post("/api/parcels", headers=h, json={"customer_name": "Neha", "address": "Shahpura B-22", "rider_id": rider["id"]}).json()
    assert parcel["status"] == "Assigned"
    assert client.delete(f"/api/riders/{rider['id']}", headers=h).status_code == 200
    after = [p for p in client.get("/api/parcels", headers=h).json() if p["id"] == parcel["id"]][0]
    assert after["rider_id"] is None and after["status"] == "Pending"
    assert client.delete(f"/api/riders/{rider['id']}", headers=h).status_code == 404


def test_disruptions_and_dashboard(token):
    h = auth_headers(token)
    rider = client.post("/api/riders", headers=h, json={"name": "Deepak Patel", "vehicle_number": "MP-04-CD-4412"}).json()
    r = client.post("/api/disruptions", headers=h, json={"disruption_type": "Breakdown", "severity": "High", "description": "Engine failure at Arera E-4", "rider_id": rider["id"]})
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["status"] == "Open" and d["rider_vehicle"] == "MP-04-CD-4412"
    assert client.post("/api/disruptions", headers=h, json={"disruption_type": "Alien", "description": "xx"}).status_code == 422

    s = client.get("/api/dashboard/summary", headers=h).json()
    assert s["open_disruptions"] >= 1 and s["total_riders"] >= 1
    for key in ("total_parcels", "delivered_parcels", "in_transit_parcels", "failed_parcels", "active_riders",
                "unavailable_riders", "zones", "open_disruption_items", "recent_activity"):
        assert key in s, key

    r = client.patch(f"/api/disruptions/{d['id']}/resolve", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "Resolved"
    assert client.patch("/api/disruptions/nope/resolve", headers=h).status_code == 404
    assert any(x["id"] == d["id"] for x in client.get("/api/disruptions", headers=h).json())


def test_timestamps_are_utc_aware(token):
    p = client.get("/api/riders", headers=auth_headers(token)).json()[0]
    assert p["created_at"].endswith("+00:00")
