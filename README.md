# EduVault

EduVault is a university Digital Learning Resource Management System. The completed Phase 8 release candidate combines the Phase 1–7 learning-resource workflow with request-abuse protection, structured logging, correlation IDs, security headers, readiness checks, safer runtime configuration, final accessibility/responsive polish, and comprehensive regression guidance.

The project intentionally remains a focused modular monolith. Video streaming, notifications, comments, ratings, messaging, recommendations, cloud storage, and antivirus integration are outside the current scope.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript 6, Tailwind CSS 4, React Router, Lucide, Axios |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic, Alembic, pwdlib/Argon2, PyJWT |
| Database | PostgreSQL with Psycopg 3 |
| Storage | Private local backend directory behind a replaceable storage service |

## Implemented features — Phases 1–8

- Responsive landing, dashboard, library, login, registration, resource detail, lecturer, and admin catalog routes
- Light, dark, and system themes with the existing EduVault visual identity
- Student-only public registration, OAuth2-compatible login, Argon2 hashes, and expiring JWT access tokens
- Backend-enforced `student`, `lecturer`, and `admin` authorization
- PostgreSQL-backed category and subject CRUD with normalization, duplicate prevention, and safe conflict responses
- PostgreSQL-backed resource metadata create, detail, update, ownership, management listing, and archival
- Approved-only public library queries with server-side search, category/subject filters, pagination, and allowlisted sorting
- Lecturer **My Resources**, metadata creation/editing, status/rejection visibility, and safe archive confirmation
- Multiple PDF, DOC, DOCX, PPT, PPTX, ZIP, and MP4 attachments per resource
- Chunked multipart uploads with a configurable size limit, generated UUID filenames, and temporary-file cleanup
- Extension, declared MIME, and signature/container validation without a native file-sniffing dependency
- Public attachment metadata for approved resources and authenticated streaming downloads with IDOR protection
- Authenticated inline PDF preview through temporary browser Blob URLs with no JWTs in URLs and no preview history events
- One persistent `DownloadHistory` event per authorized explicit download, linked to its attachment while that attachment exists
- Self-scoped download-history API and responsive history page with search, sorting, pagination, and retained events after archival or attachment deletion
- Persistent unique saved-resource relationships with approved-only list/status queries and safe reappearance after re-approval
- Explicit authenticated Resource Detail view events with a documented 60-second duplicate-suppression window
- Combined personal Activity History for downloads and recently viewed resources without private-metadata leakage
- PostgreSQL aggregate personal, lecturer-owned, and administrator analytics with UTC monthly boundaries and limited top-resource rankings
- Lecturer/admin attachment management with upload progress, drag-and-drop, friendly errors, and delete confirmation
- Compensating file cleanup when metadata commits fail and quarantine/restore behavior when deletion commits fail
- Administrator-only pending queue with server-side search, filters, pagination, sorting, and attachment counts
- Attachment-gated approval, reasoned rejection, row-locked stale-decision protection, and atomic audit persistence
- Permanent resource review history for administrators and owning lecturers across edit/resubmission cycles
- Real role dashboards for student saved/download/view summaries, lecturer-owned engagement, and aggregate administrator operations
- Route-level React lazy loading with dedicated page chunks and a substantially smaller initial entry bundle
- Dependency-free, process-local sliding-window limits for login, registration, and attachment upload, configured through environment variables
- Safe `X-Request-ID` correlation, structured JSON application logs, controlled unexpected-error responses, and low-risk browser security headers
- Separate liveness and database/private-storage readiness endpoints
- Production-aware startup configuration validation for secrets, PostgreSQL, CORS, storage, token lifetime, upload size, rate limits, and log level
- React error boundary, explicit access-denied experience, keyboard-trapped mobile navigation, skip link, reduced-motion support, and improved form-error associations
- Administrator catalog management UI with accessible inline editing and deletion confirmation
- Nested API summaries for category, subject, and uploader data without exposing password hashes
- Idempotent catalog seed command and safe interactive administrator/lecturer bootstrap commands
- 229 isolated backend tests plus five optional marked PostgreSQL integration tests (no SQLite substitute)

Production pages contain no mock resource or analytics data. Test fixtures remain isolated under `backend/tests`.

## Project structure

```text
EduVault/
├── frontend/src/
│   ├── components/        # Product components and UI primitives
│   ├── features/auth/     # Session state, route guards, and auth API
│   ├── hooks/             # Health and debounce hooks
│   ├── layouts/           # Responsive role-aware app shell
│   ├── pages/             # Library, resource, lecturer, admin, and auth routes
│   ├── services/          # Axios client plus catalog/resource services
│   └── types/             # TypeScript domain types
├── backend/app/
│   ├── api/               # Versioned FastAPI endpoints and dependencies
│   ├── core/              # Configuration, enums, security, and exceptions
│   ├── db/                # SQLAlchemy metadata and PostgreSQL session
│   ├── middleware/        # Request IDs, safe 500 responses, and security headers
│   ├── models/            # Phase 1 SQLAlchemy entities
│   ├── repositories/      # PostgreSQL data-access layer
│   ├── schemas/           # Validated request and response models
│   ├── scripts/           # Explicit bootstrap, seed, and demo commands
│   └── services/          # Authentication, catalog, resource, and storage rules
├── backend/migrations/    # Alembic environment and initial schema revision
├── backend/tests/         # Isolated API tests and optional PostgreSQL test
└── docs/                  # Specification, roadmap, database, and API reference
```

## Prerequisites

- Node.js 22.12 or newer and npm 11 or newer
- Python 3.12 or newer
- PostgreSQL 15 or newer

## 1. PostgreSQL setup

Create a dedicated development role and database as a PostgreSQL administrator. Choose your own password.

```sql
CREATE USER eduvault WITH PASSWORD 'choose-a-development-password';
CREATE DATABASE eduvault OWNER eduvault;
```

Keep the password only in `backend/.env`; never commit it.

## 2. Backend setup

From the repository root in PowerShell:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set at least these values in `backend/.env`:

```dotenv
DATABASE_URL=postgresql+psycopg://eduvault:your-password@localhost:5432/eduvault
SECRET_KEY=replace-with-a-long-random-value
STORAGE_PATH=storage
MAX_UPLOAD_SIZE_MB=100
RATE_LIMIT_ENABLED=true
AUTH_RATE_LIMIT_REQUESTS=10
AUTH_RATE_LIMIT_WINDOW_SECONDS=60
UPLOAD_RATE_LIMIT_REQUESTS=30
UPLOAD_RATE_LIMIT_WINDOW_SECONDS=60
LOG_LEVEL=INFO
```

`STORAGE_PATH` is resolved by the backend process and is never published as a static directory. `MAX_UPLOAD_SIZE_MB` accepts a positive whole number and defaults to `100` for development.

`APP_ENV` accepts `development`, `test`, `staging`, or `production`. Staging/production refuse obvious placeholder or short secrets. `CORS_ORIGINS` must be a JSON array of explicit HTTP(S) origins; wildcard origins are rejected because credentialed CORS is enabled. The rate limiter is intentionally in-process for this single-instance university project and resets on process restart.

Generate a development secret with `python -c "import secrets; print(secrets.token_hex(32))"`. Apply the schema and seed the required catalog:

```powershell
python -m alembic upgrade head
python -m app.scripts.seed_catalog
```

`seed_catalog` is explicit and idempotent. It creates only categories and subjects—never users, passwords, or resources.

Create development accounts through the safe interactive commands. Passwords are prompted without appearing in shell history:

```powershell
python -m app.scripts.create_admin --full-name "EduVault Administrator" --email "admin@university.edu"
python -m app.scripts.create_lecturer --full-name "Taylor Lecturer" --email "lecturer@university.edu"
```

Public `/auth/register` requests always create students and cannot select a role.

Start FastAPI:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## 3. Frontend setup

Open a second PowerShell terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

The frontend defaults to `http://127.0.0.1:8000/api/v1`. Change `VITE_API_BASE_URL` only when the backend address changes.

## Important URLs

| URL | Purpose |
| --- | --- |
| `http://127.0.0.1:5173/library` | Real approved-resource library |
| `http://127.0.0.1:5173/resources/:id` | Metadata and authorized attachments |
| `http://127.0.0.1:5173/saved-resources` | Authenticated user's approved saved collection |
| `http://127.0.0.1:5173/download-history` | Authenticated user's download and view activity |
| `http://127.0.0.1:5173/my-resources` | Lecturer-owned resource workspace |
| `http://127.0.0.1:5173/resources/new` | Lecturer/admin metadata creation |
| `http://127.0.0.1:5173/admin/reviews` | Administrator pending-review queue |
| `http://127.0.0.1:5173/admin/reviews/:id` | Administrator review detail and decision |
| `http://127.0.0.1:5173/admin/catalog` | Administrator category/subject management |
| `http://127.0.0.1:8000/docs` | OpenAPI/Swagger documentation |
| `http://127.0.0.1:8000/api/v1/health` | Process liveness |
| `http://127.0.0.1:8000/api/v1/ready` | PostgreSQL and private-storage readiness |

## Development-only review helper

The standard development workflow is the administrator UI at `/admin/reviews`. For scripted local setup only, a pending resource with at least one attachment can also be approved with:

```powershell
python -m app.scripts.approve_resource_for_development --resource-id 1 --admin-email admin@university.edu
```

The command refuses to run unless `APP_ENV=development`, requires an active administrator, and uses the same audited, attachment-gated review service as the API. It is not an HTTP endpoint or a production workflow.

## Validation and tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m compileall -q app tests
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
```

```powershell
cd frontend
npm run lint
npm run build
```

Phase 7 introduced `React.lazy` and `Suspense` at route boundaries. The Phase 6 baseline placed `545.80 kB` in one initial JavaScript entry and triggered Vite's 500 kB warning. The Phase 8 build keeps the shared entry near `375 kB`, creates separate page/feature chunks, and emits no chunk-size warning without changing the threshold.

The normal test suite uses in-memory repository doubles and temporary per-test storage directories. It never opens SQLite, writes to `backend/storage`, or uses the configured development database. To run the optional PostgreSQL catalog, attachment, review, download-history, and engagement-analytics lifecycle tests, create a dedicated database whose name contains `test`, set `TEST_DATABASE_URL`, and run:

```powershell
$env:TEST_DATABASE_URL = 'postgresql+psycopg://eduvault:password@localhost:5432/eduvault_test'
.\.venv\Scripts\python.exe -m pytest -m postgres
```

The test fails closed if `TEST_DATABASE_URL` matches `DATABASE_URL`, is not PostgreSQL, or does not name a test database.

## Manual review lifecycle verification

1. Sign in as a lecturer, create resource metadata, and add a PDF from the resource detail or edit page.
2. Sign in as an administrator, open **Review Queue**, inspect and download the attachment, then approve the submission.
3. Sign out and confirm the approved metadata appears in the public library; sign in as a student and preview a PDF, then verify that previewing alone does not add history.
4. Explicitly download the PDF, open **Download History**, and verify one event appears with its resource and attachment metadata. Download it again and verify a second event appears.
5. As the lecturer, edit the approved metadata and confirm the resource returns to **Pending review** while the approval remains in **Review history**.
6. As the administrator, reject the resubmission with meaningful feedback.
7. As the lecturer, confirm the current feedback and permanent decision timeline are visible, then edit and resubmit again.
8. Add or delete an attachment from an approved/rejected resource and confirm the current state resets to `pending` without deleting review or download history. Deleted attachment metadata becomes unavailable in the retained download event.
9. As a student, open an approved Resource Detail page, save it, download a file, and verify the dashboard plus **Saved Resources** and both **Activity History** tabs update.
10. As the lecturer, edit that approved resource and confirm saved/view APIs do not reveal its private metadata while the relationships/events remain; re-approve it as an administrator and confirm the saved item becomes available again.
11. Confirm lecturer analytics contain only owned aggregate resource engagement and administrator analytics contain global aggregates without individual student identities.

Uploads are not publicly mounted, and API responses omit stored filenames and internal storage paths. Files are validated for format consistency, but malware and antivirus scanning are outside the current student-project scope.

## Security and deployment configuration

- Passwords use Argon2; JWTs use HS256 with required identity, role, and expiration claims. Public registration always creates students.
- Backend dependencies and services enforce role, ownership, approved-only public visibility, private-file authorization, self-scoped history, and aggregate-only analytics.
- `X-Request-ID` accepts a safe client value or generates a new ID. It is returned on responses and included in application logs without logging JWTs, passwords, database credentials, or file contents.
- Responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Permissions-Policy`. Authenticated responses also use `Cache-Control: no-store`.
- A backend CSP was deliberately omitted: EduVault serves its React application separately, while FastAPI's development documentation loads assets that a generic API-wide CSP could break. Blob PDF preview remains authenticated and compatible.
- Login, registration, and upload limits are per process and direct client address. This is appropriate for the supported single-instance deployment; a future multi-instance deployment would require a shared limiter.
- Set `APP_ENV=production`, a unique `SECRET_KEY` of at least 32 characters, an explicit production `DATABASE_URL`, production frontend origins in `CORS_ORIGINS`, and a durable private `STORAGE_PATH` before release.
- Serve the React production build and FastAPI behind HTTPS at the deployment proxy. Keep PostgreSQL and private storage inaccessible from the public web server.

No startup path creates demo users, passwords, resources, or approvals. Catalog seeding and role bootstrap remain explicit CLI operations.

## Backup and restore

A complete EduVault backup always has two synchronized parts:

1. the PostgreSQL database, including `ResourceFile` metadata;
2. the configured private `STORAGE_PATH`, containing the physical uploaded files.

Database backup alone does **not** contain uploaded file bytes. Pause uploads or stop the backend briefly while taking both copies so metadata and storage remain synchronized.

Create a custom-format database backup from PowerShell. PostgreSQL will prompt for credentials when required:

```powershell
New-Item -ItemType Directory -Force -Path 'C:\EduVaultBackups'
pg_dump --format=custom --file 'C:\EduVaultBackups\eduvault.backup' --dbname 'postgresql://eduvault@localhost:5432/eduvault'
Copy-Item -LiteralPath 'C:\EduVault\backend\storage' -Destination 'C:\EduVaultBackups\storage' -Recurse
```

Restore into a **separate empty database** first; never overwrite the active developer database as an automated test:

```powershell
createdb --owner eduvault eduvault_restore
pg_restore --clean --if-exists --no-owner --dbname 'postgresql://eduvault@localhost:5432/eduvault_restore' 'C:\EduVaultBackups\eduvault.backup'
Copy-Item -LiteralPath 'C:\EduVaultBackups\storage' -Destination 'D:\EduVaultRestore\storage' -Recurse
```

Point a separate validation environment at `eduvault_restore` and `D:\EduVaultRestore\storage`, apply no destructive commands to the active database, then verify `/api/v1/ready`, representative resource metadata, previews, and downloads. Preserve timestamps and access permissions when using another backup tool.

## Current limitations

- Files use local private storage rather than S3-compatible object storage.
- File signatures and containers are validated, but no antivirus or malware-scanning service is integrated.
- Inline preview is PDF-only. DOC, DOCX, PPT, PPTX, ZIP, and MP4 remain authorized downloads.
- MP4 streaming, document conversion, email/push notifications, comments, ratings, messaging, recommendations, social login, and password recovery are not implemented.
- Rate limiting and JSON application logging are process-local; distributed infrastructure is intentionally outside this project's scope.
- Browser-based final regression remains a manual release step using [docs/FINAL_TEST_CHECKLIST.md](docs/FINAL_TEST_CHECKLIST.md).

## Troubleshooting

- **Database connection refused:** confirm PostgreSQL is running and `DATABASE_URL` targets the migrated `eduvault` database.
- **Create-resource form has no options:** run `python -m app.scripts.seed_catalog`.
- **Library says the API is unavailable:** start FastAPI on port 8000 and verify `VITE_API_BASE_URL`.
- **A saved login expires:** sign in again; “Remember me” does not bypass JWT expiration.
- **Catalog deletion returns 409:** one or more resources reference that category or subject; reclassify them before deletion.
- **Approved content becomes pending after editing:** this is intentional so material changes receive review again.
- **Upload is rejected as unsupported or mismatched:** confirm the extension is allowlisted and the file is a genuine, readable document/container—not a renamed file.
- **Upload exceeds the limit:** increase `MAX_UPLOAD_SIZE_MB` for local development if appropriate, then restart FastAPI.

## Project documentation

- [Project specification](docs/PROJECT_SPEC.md)
- [Development roadmap](docs/ROADMAP.md)
- [Database design](docs/DATABASE.md)
- [API reference](docs/API.md)
