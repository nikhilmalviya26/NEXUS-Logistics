# NEXUS Logistics – integrated app (frontend + FastAPI + SQLite)

```
NEXUS_Logistics/
├── backend/                       FastAPI + SQLAlchemy + JWT (SQLite file: backend/nexus.db, created automatically)
│   ├── app/  (main.py, schemas.py, seed.py, models/, security.py …)
│   ├── tests/test_api.py          pytest suite for the API
│   └── requirements.txt / requirements-dev.txt / .env.example
└── frontend/                      your pages, one folder per page (as your links expect)
    ├── nexus_logistics_*_desktop/code.html     7 app pages (dashboard, parcels, riders, routes, disruptions, AI, analytics)
    ├── nexus_logistics_login | create_account | email_verification | forgot_password | reset_password /code.html
    └── frontend-integration/      api-client.js, ui.js, app-shell.js, auth.js, page-*.js
```

The backend **serves the frontend itself**, so there is one process, one port and no CORS to configure.

## Install & run

### Windows (PowerShell)
```powershell
cd NEXUS_Logistics\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1          # if blocked: .\.venv\Scripts\activate.bat
py -m pip install -r requirements.txt
copy .env.example .env                # optional; defaults also work in development
py -m app.seed                        # optional: demo user + Bhopal sample data
py -m uvicorn app.main:app --reload
```

### macOS / Linux
```bash
cd NEXUS_Logistics/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                  # optional
python -m app.seed                    # optional
python -m uvicorn app.main:app --reload
```

Open **http://127.0.0.1:8000** (redirects to Login). API docs: http://127.0.0.1:8000/docs
Always start uvicorn from the `backend` folder (the SQLite file and `.env` are resolved relative to it).

**Demo login** (only after `app.seed`): `demo@nexus.in` / `Demo@12345`.
**Or register a real account:** Create Account → the 6-digit code is shown on the verification page
(development mode returns it from the API because no email provider is configured) → Verify → you are logged in.
Forgot password works the same way: a "Continue to reset password" link appears (development only).

### Run the API tests
```bash
pip install -r requirements-dev.txt
pytest -v
```

### Using VS Code Live Server instead (optional)
Serve the `frontend` folder on :5500 and keep uvicorn on :8000. The frontend then calls `http://<same host>:8000/api`
and `FRONTEND_ORIGINS` in `.env` already allows :5500/:5501. To point elsewhere:
`<script>window.NEXUS_API_BASE = "https://your-host/api";</script>` before `api-client.js`.
Do not open the HTML files by double-click (`file://`) – use one of the two ways above.

## How it works
* **Auth:** login/OTP-verify return a JWT stored in `localStorage` (`nexus_access_token`). `app-shell.js` runs in the `<head>` of every
  app page: no/expired token → redirect to Login (page never shown); the token is validated with `GET /api/auth/me`; any `401`
  clears the session and returns to Login. Header shows the real user and has a Log out button.
* **Data:** Dashboard, Parcels, Riders and Disruptions render from the database via `/api/dashboard/summary`, `/parcels`, `/riders`, `/disruptions`.
  Each has loading, empty, error (with Retry), success-toast and form-validation states.
* **Routes / AI Predictions / Analytics:** no backend API exists for them, so they keep their sample content and show a "Sample data" notice.

## Using your own Login / Register / Verify / Forgot / Reset pages
Those five pages were not in the files I received, so I built stand-ins in your design system. To use your originals, drop them into the
same folders and add before `</body>`:
```html
<script src="../frontend-integration/api-client.js"></script>
<script src="../frontend-integration/auth.js"></script>
```
`auth.js` looks for: `login-form` (`login-email`, `login-password`) · `register-form` (`reg-password`, `reg-confirm`; name/company/email/phone are
found by id `reg-name|reg-company|reg-email|reg-phone` or by the original placeholders) · 6× `[data-otp-input]` + `resend-code-btn` ·
`forgot-form` (`forgot-email`) · `reset-form` (`new-password`, `confirm-new-password`; the token/email come from the link query string or sessionStorage).

## Known limitations
* No email provider: OTP / reset token are returned by the API in `ENVIRONMENT=development` only. Production needs real email delivery
  (and `ENVIRONMENT=production`, which hides them and requires a strong `SECRET_KEY`).
* No rate limiting / OTP attempt limit; JWTs cannot be revoked server-side (logout is client-side; tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES`).
* Single shared workspace: all users see the same parcels/riders/disruptions (no per-company separation, no roles).
* Parcel list is loaded fully and paginated in the browser (fine for thousands, not for very large fleets).
* Not implemented (no data/API behind them): ETA, route optimisation / OR-Tools, "Apply Split", live map/GPS, total distance KPI, AI predictions, analytics,
  Bulk Import, Balance Workload. Their buttons show an explanatory message instead of faking a result.
