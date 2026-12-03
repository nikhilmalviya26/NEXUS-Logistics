# Files created / modified

## Backend (starter kit → `backend/`)
| File | Change |
|---|---|
| `app/main.py` | Rewritten on top of the starter: same auth endpoints; parcels/riders/disruptions now return joined data (rider name/vehicle, per-rider assigned/delivered/active counts), typed PATCH bodies, rider validation, **new** `DELETE /parcels/{id}`, `DELETE /riders/{id}`, auto tracking numbers, richer `/dashboard/summary` (zones, recent activity, open disruptions), UTC-aware timestamps, serves `frontend/` at `/app`, `/` redirects to Login, refuses default SECRET_KEY outside development |
| `app/schemas.py` | Validated enums (statuses, priority, severity…), optional tracking number, `ParcelUpdate` / `RiderUpdate`, `rider_id` on parcels |
| `app/core/config.py` | Default origins include :8000; `FRONTEND_DIR` |
| `.env.example`, `requirements-dev.txt` | Updated / new |
| `app/seed.py` (new) | Optional demo user + Bhopal sample data |
| `tests/test_api.py` (new) | pytest API suite |
| unchanged | `app/db.py`, `app/security.py`, `app/dependencies.py`, `app/models/*`, `requirements.txt` |

## Frontend (`frontend/`)
| File | Change |
|---|---|
| `nexus_logistics_dashboard_desktop/code.html` | Hard-coded numbers/alerts/progress/activity replaced by containers filled from the API; ids added; header profile/badge/bell wired; sample-data label on AI suggestions |
| `nexus_logistics_parcel_management_desktop/code.html` | Demo rows + inline script replaced by API-driven table; modal now create **and** edit (added Zone + Status fields, error box); pagination/filters wired; "Routes" link fixed |
| `nexus_logistics_riders_management_desktop/code.html` | Same approach; modal create/edit (added Vehicle Type + Availability); drawer gained Edit / Remove; "Routes" link fixed |
| `nexus_logistics_disruptions_management_desktop/code.html` | Cards/panel from API; added **Log Disruption** modal; "Recommended Recovery Action (OR-Tools)" label became "Incident Details" (no optimiser exists); "Routes" link fixed |
| `nexus_logistics_routes_optimization_desktop/code.html`, `..._ai_predictions_...`, `..._analytics_...` | Auth guard + real user in header + logout + sample-data notice; "Routes" link fixed on Analytics. Content unchanged |
| `nexus_logistics_login`, `_create_account`, `_email_verification`, `_forgot_password`, `_reset_password` | **New stand-ins** (originals were not provided) |
| `frontend-integration/api-client.js`, `auth.js` | Replace the starter versions (same ids/contract + validation, loading states, OTP paste/resend cooldown, reset via link) |
| `frontend-integration/ui.js`, `app-shell.js`, `page-dashboard.js`, `page-parcels.js`, `page-riders.js`, `page-disruptions.js`, `page-demo.js` | New |
