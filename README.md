# EduVault

EduVault is a university Digital Learning Resource Management System. Phase 9 adds safe download-time history snapshots, conservative administrator account management, frontend automated regression tests, and repeatable PostgreSQL release validation to the Phase 1–8 learning-resource workflow and security hardening.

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
- Administrator user search, role/status filters, pagination, account details, activation, and safe Student/Lecturer role changes
- Download-time snapshots with approved-only current navigation and snapshot-only history search
- Backend isolated and PostgreSQL regression suites, plus 37 frontend component/integration tests

Production pages contain no mock resource or analytics data. Test fixtures remain isolated under `backend/tests` and `frontend/tests`.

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
│   ├── models/            # SQLAlchemy domain and history entities
│   ├── repositories/      # PostgreSQL data-access layer
│   ├── schemas/           # Validated request and response models
│   ├── scripts/           # Bootstrap, seed, isolated validation, and timing tools
│   └── services/          # Authentication, catalog, resource, and storage rules
├── backend/migrations/    # Alembic revisions 0001 through 0006
├── backend/tests/         # Isolated API tests and PostgreSQL integration tests
├── frontend/tests/        # Vitest + Testing Library regression tests
└── docs/                  # Specification, roadmap, database, and API reference
```

## Prerequisites

- Node.js 22.22.2+ on the 22.x line or 24.15+ on the 24.x line, and npm 11+ (validated with Node 24.16.0; test dependencies require these newer versions)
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
| `http://127.0.0.1:5173/admin/users` | Administrator account management |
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
npm run test:run
npm run lint
npm run build
```

Phase 7 introduced `React.lazy` and `Suspense` at route boundaries. The Phase 6 baseline placed `545.80 kB` in one initial JavaScript entry and triggered Vite's 500 kB warning. Phase 9 keeps the shared entry near `376 kB`, creates separate page/feature chunks including User Management, and emits no chunk-size warning without changing the threshold.

Frontend tests use Vitest, React Testing Library, user-event, jest-dom, and jsdom as development-only dependencies. `npm test` starts watch mode; `npm run test:run` type-checks test sources and runs once. The suite covers role guards, expired/inactive sessions, safe errors, library/saved flows, review/file validation, history privacy, PDF Blob cleanup, and account-management safety. DOM tests do not replace browser/device testing.

The normal test suite uses in-memory repository doubles and temporary per-test storage directories. It never opens SQLite, writes to `backend/storage`, or uses the configured development database. To run the optional PostgreSQL catalog, attachment, review, download-history, and engagement-analytics lifecycle tests, create a dedicated database whose name contains `test`, set `TEST_DATABASE_URL`, and run:

```powershell
$env:TEST_DATABASE_URL = 'postgresql+psycopg://eduvault:password@localhost:5432/eduvault_test'
.\.venv\Scripts\python.exe -m pytest -m postgres
```

The tests reject non-PostgreSQL or non-test database names and a test URL matching `DATABASE_URL`. Always use a separate disposable database, never another URL or credential pointing at the development database.

For the complete automated PostgreSQL release check, run from `backend`:

```powershell
.\.venv\Scripts\python.exe -m app.scripts.validate_release
```

This requires `APP_ENV=development` or `test`, a reachable PostgreSQL server, and `CREATEDB` permission. It creates its own randomly named test database and temporary private storage, checks empty migration through `20260911_0006`, schema drift, legacy-history preservation, a `0006 -> 0005 -> 0006` round trip, all backend tests (including six PostgreSQL tests), catalog seed idempotency, real FastAPI startup, OpenAPI, health, and readiness. It removes only its generated database/storage afterward; it never migrates the existing development database or reuses `TEST_DATABASE_URL`. Give a dedicated test role these permissions if the application role does not have them; production application roles should not need `CREATEDB`.

For repeatable read-only development timings against an already running local API:

```powershell
.\.venv\Scripts\python.exe -m app.scripts.benchmark_smoke --base-url http://127.0.0.1:8000/api/v1 --samples 5
```

The loopback-only tool measures health, readiness, search, and pagination, reporting status codes plus minimum/median/p95/maximum milliseconds. It performs no upload, authenticated mutation, or load test. Record dataset size, hardware, sample count, and cold/warm state alongside results; localhost results are not a production SLA. Streaming tests generate bounded temporary data around a 2 MiB test limit without changing the 100 MB default.

Latest Phase 9 automated validation: **293 backend tests passed** (287 isolated + six PostgreSQL tests), **37 frontend tests passed**, lint/build/compile/import/dependency checks passed, and migrations/bootstrap/startup/readiness passed on a fresh disposable PostgreSQL database. The JavaScript entry was **375.96 kB / 124.40 kB gzip**, with no Vite chunk warning. Five-request localhost medians were health **0.925 ms**, readiness **1.617 ms**, search **3.958 ms**, and pagination **3.093 ms**; these used an empty resource catalogue with five seeded categories/subjects, not a representative loaded dataset. A pre-existing Windows pytest cache-path conflict emitted one non-failing `PytestCacheWarning`; `python -m pytest -p no:cacheprovider` runs without writing that cache. Manual/browser checklist items have not been marked passed.

## Phase 9 history and account policies

- New explicit downloads retain immutable title, category name, subject name/code, original filename, extension, and size snapshots. History and dashboard text use these snapshots, never newly private live metadata. Search uses snapshot title/filename only.
- Pending, rejected, and archived resources return `available: false` with null current resource/file summaries, for every role on this personal history surface. Re-approval restores current navigation; it does not rewrite the snapshot. Deleted attachments retain historical snapshot text.
- Migration `0006` preserves legacy events with null snapshots. The UI labels their historical metadata unavailable; it never backfills from potentially private current records. Downgrading removes snapshot values, not events. Apply `python -m alembic upgrade head` to the development database before starting this version; release validation intentionally does not migrate it.
- View history already rechecks current viewer access; saved lists/status remain approved-only. Regression tests cover pending, rejected, and archived changes and search privacy.
- Only active administrators can list/manage users. Normal accounts can change between Student and Lecturer; demotion is blocked with `409` if any owned resource exists, including archived resources. Account updates and resource creation lock the same uploader row to protect ownership during concurrent role changes.
- All administrator accounts, including the signed-in administrator, are read-only in this API/UI. There is no account-delete or create/promote-to-admin endpoint. Administrator creation remains the interactive bootstrap CLI.
- Deactivation preserves resources and histories; approved resources remain public. Login and subsequent protected requests reject inactive users, including existing JWTs. The frontend clears the stale session and explains the sign-in requirement. Reactivation restores login; an otherwise unexpired old JWT can also become valid again because this is active-state enforcement, not a token-revocation system.

## Manual review lifecycle verification

1. Sign in as a lecturer, create resource metadata, and add a PDF from the resource detail or edit page.
2. Sign in as an administrator, open **Review Queue**, inspect and download the attachment, then approve the submission.
3. Sign out and confirm the approved metadata appears in the public library; sign in as a student and preview a PDF, then verify that previewing alone does not add history.
4. Explicitly download the PDF, open **Download History**, and verify one event appears with its resource and attachment metadata. Download it again and verify a second event appears.
5. As the lecturer, edit the approved metadata and confirm the resource returns to **Pending review** while the approval remains in **Review history**.
6. As the administrator, reject the resubmission with meaningful feedback.
7. As the lecturer, confirm the current feedback and permanent decision timeline are visible, then edit and resubmit again.
8. Add or delete an attachment from an approved/rejected resource and confirm the current state resets to `pending` without deleting review or download history. The current file link becomes unavailable while the historical filename/size snapshot remains.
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
