# Frozen FastAPI reference setup

Historical Phase 1–12 documentation retained for comparison and recovery. This is NOT the active setup. Use README.md and backend-node/ for current development. Never run historical migrations on an adopted database.

# EduVault

EduVault is a university Digital Learning Resource Management System. Phase 11 adds a complete account/identity lifecycle—verification, recovery, settings, lecturer applications, optional Google OIDC and revocable sessions—while preserving the Phase 1–10 learning resource and course ecosystem.

The project remains a focused React → REST/FastAPI → PostgreSQL modular monolith with private local storage. Video streaming, production email/push delivery, social comments/ratings, private messaging, AI, cloud storage, grades, attendance, and assessment/submission workflows remain outside scope.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript 6, Tailwind CSS 4, React Router, Lucide, Axios |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic, Alembic, pwdlib/Argon2, PyJWT |
| Database | PostgreSQL with Psycopg 3 |
| Storage | Private local backend directory behind a replaceable storage service |

## Implemented features — Phases 1–10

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
- Backend isolated and PostgreSQL regression suites, plus Vitest/Testing Library frontend regression tests
- Academic terms and paginated My Classes / Admin Class Management with multiple instructors, secure rotating codes, pending/active/removed enrollment, and retained historical classes
- PUBLIC / COURSE resource audiences, multi-class sharing without file duplication, re-review on audience changes, and centralized access-loss handling
- Weekly institutional-timezone schedules, cancellations/time/room overrides, announcements, scoped educational questions/replies, and in-app notifications
- Current-cohort course metrics, distinct-student counts, and instructor/Admin-only paginated seen/not-seen and downloaded/not-downloaded reports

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
├── backend/migrations/    # Alembic revisions 0001 through 0007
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

Phase 7 introduced `React.lazy` and `Suspense` at route boundaries. The Phase 6 baseline placed `545.80 kB` in one initial JavaScript entry and triggered Vite's 500 kB warning. Phase 10 retains separate class, resource, and administration route/feature chunks and stays below the unchanged 500 kB chunk-warning threshold. See the current validation section below.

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

This requires `APP_ENV=development` or `test`, a reachable PostgreSQL server, and `CREATEDB` permission. It creates its own randomly named test database and temporary private storage, checks empty migration through `20260912_0007`, schema drift, legacy-history preservation, Phase 9 snapshot/file/review/save/view preservation, previous/head round trips, protected downgrade refusal, all backend tests (including the dedicated course PostgreSQL suite), catalog seed idempotency, real FastAPI startup, OpenAPI, health, and readiness. It removes only its generated database/storage afterward; it never migrates the existing development database or reuses `TEST_DATABASE_URL`. Give a dedicated test role these permissions if the application role does not have them; production application roles should not need `CREATEDB`.

For repeatable read-only development timings against an already running local API:

```powershell
.\.venv\Scripts\python.exe -m app.scripts.benchmark_smoke --base-url http://127.0.0.1:8000/api/v1 --samples 5
```

The loopback-only tool measures health, readiness, search, and pagination, reporting status codes plus minimum/median/p95/maximum milliseconds. It performs no upload, authenticated mutation, or load test. Record dataset size, hardware, sample count, and cold/warm state alongside results; localhost results are not a production SLA. Streaming tests generate bounded temporary data around a 2 MiB test limit without changing the 100 MB default.

Historical Phase 9 baseline (superseded by the Phase 10 validation below): **293 backend tests passed** (287 isolated + six PostgreSQL tests), **37 frontend tests passed**, lint/build/compile/import/dependency checks passed, and migrations/bootstrap/startup/readiness passed on a fresh disposable PostgreSQL database. The JavaScript entry was **375.96 kB / 124.40 kB gzip**, with no Vite chunk warning. Five-request localhost medians were health **0.925 ms**, readiness **1.617 ms**, search **3.958 ms**, and pagination **3.093 ms**; these used an empty resource catalogue with five seeded categories/subjects, not a representative loaded dataset. A pre-existing Windows pytest cache-path conflict emitted one non-failing `PytestCacheWarning`; `python -m pytest -p no:cacheprovider` runs without writing that cache. Manual/browser checklist items have not been marked passed.

## Phase 9 history and account policies

- New explicit downloads retain immutable title, category name, subject name/code, original filename, extension, and size snapshots. History and dashboard text use these snapshots, never newly private live metadata. Search uses snapshot title/filename only.
- Pending, rejected, and archived resources return `available: false` with null current resource/file summaries, for every role on this personal history surface. Re-approval restores current navigation; it does not rewrite the snapshot. Deleted attachments retain historical snapshot text.
- Migration `0006` preserves legacy events with null snapshots. The UI labels their historical metadata unavailable; it never backfills from potentially private current records. Downgrading removes snapshot values, not events. Apply `python -m alembic upgrade head` to the development database before starting this version; release validation intentionally does not migrate it.
- View history already rechecks current viewer access; saved lists/status remain approved-only. Regression tests cover pending, rejected, and archived changes and search privacy.
- Only active administrators can list/manage users. Normal accounts can change between Student and Lecturer; demotion is blocked with `409` if any owned resource exists, including archived resources. Account updates and resource creation lock the same uploader row to protect ownership during concurrent role changes.
- All administrator accounts, including the signed-in administrator, are read-only in this API/UI. There is no account-delete or create/promote-to-admin endpoint. Administrator creation remains the interactive bootstrap CLI.
- Deactivation preserves resources and histories; approved resources remain public. Login and subsequent protected requests reject inactive users, including existing JWTs. The frontend clears the stale session and explains the sign-in requirement. Phase 11 permanently revokes sessions on deactivation; reactivation permits fresh login but never restores old JWT access.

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
- MP4 streaming, document conversion, production email/push notifications, social comments, ratings, direct messaging and recommendations are not implemented. Phase 11 adds development email, password recovery and optional Google OIDC; in-app notifications and educational resource Q&A remain available.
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

## Phase 10 — Course and teaching workspace

Subject remains the catalog discipline; Course is a specific offering in an Academic Term. Course identity is unique by term, normalized code, and normalized section. Administrators manage terms and instructor assignments; a Lecturer creating a class automatically becomes its instructor. Multiple lecturers can teach one class. Enrollments retain pending, active, and removed rows; removing an instructor disables the assignment rather than deleting it.

Students use `/classes` and `/classes/join`; lecturers use `/classes`; administrators use `/admin/courses` and `/admin/terms`. The class hub at `/classes/:courseId` contains approved resources, schedules, announcements, and resource questions. Only its instructors/Admin receive roster, settings, and named engagement controls. All roles have self-scoped `/notifications`. New routes are lazy-loaded and use real API data.

### Audience, lifecycle, and privacy

Existing resources migrate to `public`. Approved public metadata remains anonymously browsable; attachment bytes still require authentication. A `course` resource requires 1–50 associated courses. Students need active enrollment in at least one associated course; assigned instructors, the lecturer owner, and Admin have the documented access exceptions. Approval does not make course-only content public.

The shared backend policy covers library/search, detail, file metadata, authenticated preview/download, saves/status, view recording/history, current download-history navigation, Q&A, and notification links. Changing audience or course associations is a material resubmission to pending, preserving immutable review events and download snapshots. A shared resource/file is not duplicated per class.

Enrollment removal immediately revokes current private access; saved relationships and historical events remain. Download history displays safe download-time snapshots, with unavailable current links after access loss. View history does not reveal newly inaccessible current metadata. Archived classes retain authorized historical reads but reject normal teaching writes; only Admin reactivates them.

### Teaching operations

Enrollment modes are `open_with_code`, `approval_required`, and `closed`. Authenticated Students can join with a random, unique 12-character hexadecimal code; only instructors/Admin see or rotate it. Instructors/Admin can directly enroll active Students by email, approve/reject requests, and remove/re-enroll students.

Weekly schedules use institutional wall times, date ranges within the term, and Monday=0 through Sunday=6. A one-off override cancels or changes an actual occurrence's time/location. Announcements support pinning and archival. Resource Q&A supports chronological replies, author edits, instructor/Admin resolution and soft moderation. Course-only discussions require a specific associated course, preventing cross-section conversations from leaking through a shared resource. There is no private messaging.

In-app notifications are written transactionally with enrollment, announcement, review, and discussion events. Text is generic and safe; current target authorization is rechecked when listing links. Read state is self-scoped. Email/push delivery is not implemented.

### Configuration and bounded queries

New environment settings are documented in `backend/.env.example`: `APP_TIMEZONE` (development default `Asia/Ho_Chi_Minh`, explicitly required in staging/production), `JOIN_RATE_LIMIT_REQUESTS`, `QUESTION_RATE_LIMIT_REQUESTS`, and `COURSE_RATE_LIMIT_WINDOW_SECONDS`. Defaults allow 10 join attempts and 20 question/reply posts per 60 seconds. Like existing limits, these are process-local, reset on restart, and do not coordinate multiple instances. `tzdata` supplies portable IANA timezone data, including Windows.

Lists are paginated, with at most 100 rows per page. Each class has at most 100 active weekly rules. Upcoming expansion covers at most 31 days, 500 matching rules, and 100 returned sessions. Class cards use one bounded upcoming feed and seven-day aggregate activity; a timetable link remains available when a class's next session is outside that feed. Some selector option lists are bounded to their first 100 results.

Course analytics aggregate in PostgreSQL over current active Student accounts with active enrollment and currently approved course resources. Unique counts use DISTINCT users, not event totals. Seen/not-seen and downloaded/not-downloaded use the same current cohort denominator. Historical events are not enrollment-time or originating-course snapshots: a shared resource event may count in each currently eligible class. Global Lecturer analytics remain uploader-scoped aggregates; named students are available only to the specific class's instructors/Admin.

### Upgrade and validation

The development database was not altered by release validation. Before running Phase 10 against an existing development database, activate the backend environment and run:

```powershell
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m alembic check
python -m uvicorn app.main:app --reload
```

For automated release verification, from `backend` run `python -m app.scripts.validate_release`. It creates a new random PostgreSQL database and temporary private storage, checks empty bootstrap, legacy and populated-data preservation, protected downgrade and re-upgrade, full tests, startup, OpenAPI, liveness, and readiness, then removes only its own temporary fixtures. Never point destructive migration tests at the development database. From `frontend`, run `npm run test:run`, `npm run lint`, and `npm run build`.

Manual browser/device acceptance remains separate from automated DOM/API tests. Use the unchecked Phase 10 sections in `docs/FINAL_TEST_CHECKLIST.md`. No deployment, report diagrams, screenshots, academic prose, or out-of-scope LMS features were added.

### Historical automated verification — Phase 10

Final release validation passed **402 backend tests**: 317 isolated tests plus **85 PostgreSQL cases** (79 Phase 10 and six previous integration tests). Frontend validation passed **59 tests** across six files, lint, and TypeScript/Vite production build. Python compileall, pip check, all 20 model-table mappings, and generation of OpenAPI with 65 paths passed.

The final JavaScript entry is **332.88 kB / 108.16 kB gzip**, below the unchanged 500 kB warning threshold; the lazy class detail chunk is **24.74 kB / 6.09 kB gzip**. Shared API code is 48.08 kB / 18.27 kB gzip. Route-level splitting is retained.

The disposable PostgreSQL run passed revisions 0001–0007 from empty, alembic check, preservation of all nine prior tables, legacy unknown and populated download snapshots, latest downgrade/re-upgrade, refused unsafe downgrade, catalog seed idempotency, FastAPI startup/OpenAPI, /health, and /ready. Its temporary database and private storage were cleaned up; normal development data was not migrated or modified by this validation.

Supported Windows Computer Use and browser-control initialization both failed before UI observation with `windows sandbox failed: helper_unknown_error: setup refresh had errors`. No unsupported workaround was used. Browser workflows, responsive visual acceptance, and real-device checks remain **unverified**, with all manual checklist items intentionally unchecked.

## Phase 11 — Account, identity, and security lifecycle

Migration `20260912_0008_account_identity.py` adds verification/security timestamps and six identity tables. Existing users become verified without changing their role, password hash, resources, course relationships, or histories. Existing stateless JWTs are intentionally rejected: sign in again after upgrading. Revisions 0001–0007 are unchanged. The normal development database was **not** migrated by validation; back up and explicitly run `python -m alembic upgrade head` from the backend environment before using Phase 11.

### Account and email flows

- Public registration creates an active, **unverified Student**. Correct-password login returns controlled `403 verification_required` until verification; wrong-password/inactive/unknown login stays neutral.
- Verification and password-reset links use 256-bit random, purpose-bound, email-bound tokens. PostgreSQL stores only SHA-256 digests, expiry and consumption state. Verification defaults to 24 hours; reset to 30 minutes. Resend replaces previous same-purpose tokens after a 60-second per-account cooldown. Successful consumption invalidates all outstanding account tokens.
- Forgot-password and resend return the same neutral body for eligible, unknown, inactive, and ineligible accounts. This is response-level enumeration protection, not a constant-time protocol. Registration retains its generic duplicate conflict. Process-local per-client/path limits default to 10 attempts per 300 seconds; login/registration retain their separate existing limits.
- Settings supports full-name editing, safe profile information, password changes, connected Google accounts, sessions, and lecturer applications. Self-service role/status/email editing is not allowed. **Email change is explicitly deferred** until a separately reviewed new-address-verification and recovery design.
- Passwords remain Argon2, 8–128 characters, with passphrases accepted; blank/NUL-containing passwords are rejected without truncation. Change-password requires current proof and a different new password, preserves the current session and revokes every other session. Reset requires verified email, revokes **all** sessions, and never automatically signs in.
- Google-only users can establish a password through verified-email recovery before disconnecting Google. Recovery never activates a disabled account or changes its role.

### Development email outbox

No external mail account is needed. In development/test, `EMAIL_BACKEND=development` writes one random-named JSON message into `backend/private-mail/` (default when starting from backend). This directory is Git-ignored and has **no HTTP endpoint**. Locally inspect the newest message with PowerShell from backend:

```powershell
Get-ChildItem -LiteralPath .\private-mail -Filter *.json |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1 |
  Get-Content
```

Open its `link` locally. Treat these files as credentials: do not paste them into reports, logs, screenshots, issues, or Git; keep restrictive directory permissions/Windows ACLs and delete obsolete messages locally. Links carry tokens in the URL fragment; the frontend removes that fragment immediately and submits the token only in a POST body. Verification uses an explicit confirmation button to avoid link-scanner consumption.

Staging/production reject development email configuration; set `EMAIL_BACKEND=disabled` there until a real provider is separately implemented. No production provider is included. Registration returns controlled unavailability when delivery is disabled; forgot/resend remain neutral. A delivery failure is logged without the link; retry resend after cooldown.

### Sessions, Remember Me and cookies

A short-lived JWT (15 minutes by default; configurable 1–60) contains a session ID. Every protected request reloads current User active/verified state, current role, and the owned non-revoked/non-expired PostgreSQL session. JWT role claims never grant stale privileges. Revocation applies on the next backend request; it does not retroactively cancel an already authorized transfer.

Remember Me OFF uses a browser-session HttpOnly cookie and an 8-hour absolute server session (configurable 1–24 hours). ON adds cookie persistence and a 30-day absolute server session (configurable 1–90 days). Browser restore settings can preserve session cookies, but cannot extend the server expiry. Refresh never extends absolute expiry. Last-seen timestamps describe sign-in/refresh activity. At most 100 active sessions are listed/retained per user; a new sign-in at the cap revokes the oldest.

The refresh cookie is host-only, `HttpOnly`, `SameSite=Lax`, path `/api/v1/auth`, and `Secure` in staging/production. Cookie refresh/logout and Google initiation require an exact allowed `Origin`; browser password login also validates Origin when present. Non-browser cookie clients must explicitly send the trusted application Origin. Use same-site frontend/API hosts and HTTPS outside local development. Do not mix `localhost` and `127.0.0.1`: cookies are host-scoped.

Refresh rotates a random secret; only its digest is stored. Reuse of a consumed credential revokes that entire session, including the replacement. Strict replay handling deliberately requires sign-in after a lost/retried rotation response. Axios centralizes one refresh/retry, an in-tab single flight, and cross-tab Web Locks where supported. Browsers without Web Locks can require re-login after a refresh race; there is no unsafe replay grace window. Access JWTs live only in memory, never localStorage/sessionStorage. A non-secret storage event synchronizes logout, and focus/API checks reload current account authority. Network-offline logout clears local state but cannot guarantee server revocation; retry online or revoke that device elsewhere.

Self-service revoke-one, revoke-others and revoke-all actions are owner-scoped. Deactivation permanently revokes all sessions and account tokens; reactivation requires fresh sign-in. Admin can inspect safe auth summaries, revoke normal-user sessions, or send recovery email, never read/set a user's password. Administrator targets remain read-only in ordinary Admin management; self-service security remains available.

Optional maintenance from backend: `python -m app.scripts.purge_identity_tokens` is a dry run. Review counts before adding `--apply`. Only tokens/OAuth attempts/sessions expired for at least seven days are removed; refresh digests cascade with expired sessions. Current sessions, identity links, lecturer requests, users and learning/history data remain. No worker or Redis is required.

### Lecturer applications and course safety

Students submit a reason (20–2000 characters), optional department and staff identifier. One pending request per Student is enforced by both a User row lock and PostgreSQL partial uniqueness. Students see their own history and can cancel pending requests. Admin gets a paginated review queue with optional status/search, approves once, or rejects with meaningful feedback. Decisions are not rewritten; a subsequent application is a new row. Generic transactional notifications link to authorized settings/review pages.

Approval uses the same role-safety function as direct Admin promotion. Current pending/active Student enrollments must first be resolved; removed enrollments remain historical. Lecturer demotion remains blocked by owned resources (including archived) or active instructor assignments. Approval never assigns course instructors and does not delete course/resource/history records.

### Optional Google OIDC

Password flows work without Google configuration. Both client settings empty means a controlled unavailable Google action. For local testing, create a **Web application** OAuth client in Google Cloud, configure the consent screen/test users, and register the exact redirect `http://127.0.0.1:8000/api/v1/auth/google/callback`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and the matching `FRONTEND_URL` in untracked backend environment configuration. Never place the secret in Vite variables.

The server uses Authlib authorization code + S256 PKCE, random state/nonce, a 10-minute single-use state digest, and encrypted HttpOnly flow context. Authlib/JOSE validate RS256 signatures against Google's fixed JWKS endpoint, issuer, audience, expiry/issued-at, nonce, authorized party and applicable access-token hash; verified email is required. No provider access/refresh token is retained. No real Google network calls are made by tests.

New identities always become verified Students. A matching email **never silently links** an existing password account: sign in to that account, then explicitly connect Google with current-password proof and the initiating session. The callback rechecks that exact session and account before linking. Stable provider subject—not email or name—is the identity key. Existing Admin/Lecturer roles can be used only through deliberate authenticated linking; Google does not assign roles. Disconnect requires a retained password plus current-password proof and revokes other sessions.

Redirects use a fixed configured frontend route and an allowlisted result, never arbitrary return URLs or JWTs. OAuth callback query parameters are removed before Uvicorn access logging. Configure any future proxy/CDN access logs to omit callback query strings too. Exception logging excludes potentially credential-bearing error text.

Primary references: [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect), [Google backend ID-token verification](https://developers.google.com/identity/sign-in/web/backend-auth), [Authlib HTTP clients](https://docs.authlib.org/en/stable/oauth2/client/http/index.html).

### Frontend routes and validation

New lazy routes: `/settings?tab=profile|security|accounts|lecturer`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `/auth/callback`, and Admin-only `/admin/lecturer-requests`. Existing User Management gains a safe security summary and confirmation-based revocation. There are no direct production-page mocks.

Run `python -m app.scripts.validate_release` for disposable PostgreSQL migration/legacy/concurrency/lifecycle tests, and frontend `npm run test:run`, `npm run lint`, `npm run build`. See the Phase 11 record in [FINAL_TEST_CHECKLIST](docs/FINAL_TEST_CHECKLIST.md). The supported Windows computer/browser runtimes failed during initialization; no browser acceptance is claimed. Actual Google consent, multi-device behavior, mobile/keyboard/theme checks and private-email handling remain user-run checklist items. Email change, a production email provider, cloud deployment/storage, MFA, video streaming, AI/RAG, and broader LMS workflows are not included.

### Historical automated verification — Phase 11

**535 backend tests passed** (414 isolated + 121 PostgreSQL), **93 frontend tests passed**, clean lint and TypeScript/Vite build. Python compilation, pip check, 26 model mappings and 88 OpenAPI paths passed. Disposable migration/bootstrap/preservation/safe-roundtrip/concurrency checks and FastAPI startup/health/readiness passed; normal development data was not changed.

Main JS: **337.09 kB (109.51 kB gzip)**; lazy Settings: **9.23 kB (3.20 gzip)**; Recovery: **3.09 kB (1.41 gzip)**. Two upstream httpx-to-httpx2 deprecation warnings remain non-failing. See [the validation record and unchecked manual acceptance](docs/FINAL_TEST_CHECKLIST.md) for exact scope and limitations. Email change is explicitly deferred; actual Google/browser/device acceptance remains manual.

## Phase 12 — Secure video and grounded learning assistant

Current verification: **636 backend tests** (470 isolated + 166 PostgreSQL) and **105 frontend tests** pass; clean lint/build/import/dependency/migration checks. All prior regressions retained. Real browser/live-provider acceptance remains manual because supported browser tooling failed initialization.

Phase 12 supersedes earlier statements that video streaming and AI are deferred. React → versioned FastAPI REST → PostgreSQL/private storage remains unchanged. See [the Phase 12 implementation report](docs/PHASE12_REPORT.md), [API](docs/API.md), [database](docs/DATABASE.md), and [manual acceptance](docs/FINAL_TEST_CHECKLIST.md).

### Local upgrade and use

After reviewing/backing up your own database, install `backend/requirements.txt` into the backend virtual environment and run `python -m alembic upgrade head` from `backend`. Head is `20260913_0009`. This phase's automated validation migrates only disposable test databases, not your development database. Restart FastAPI/Vite. Keep Vite and the API on the same hostname (`127.0.0.1` on both, or `localhost` on both), with exact CORS origins. Existing attachments are not eagerly indexed by migration: owners/Admins can use **Index text** on Resource Detail. New uploads are indexed automatically when supported.

MP4 attachments now have **Watch** and a separate **Download** action. The native player supports seek, resume, restart, pause and fullscreen browser controls. A short-lived encrypted HttpOnly media cookie authorizes each range request against the current session and resource policy. URLs contain no JWT or refresh secret. Browser-supported codecs are required; MP4 container validation does not transcode or guarantee codec compatibility. Seek/completion can be client-reported, so video analytics are not attendance.

Open **Assistant** from navigation/dashboard or **Ask about this resource/class** from the learning workspace. Student schedule, announcements, new/unviewed/undownloaded/saved resources, lecturer replies and reasoned study suggestions work with `AI_PROVIDER=disabled` (default). Lecturer insights use authorized class aggregates and questions. `/assistant?courseId=…&resourceId=…` narrows server-side retrieval. Every new question is independent. The last twenty answers are stored privately as snapshots and can be deleted; old context is never replayed to AI.

### Optional AI and privacy

To enable grounded explanations, set `AI_PROVIDER=openai`, `AI_MODEL` to a Responses-compatible model available to your account, and `AI_API_KEY` in the **untracked backend environment only**. Both model/key must be present; partial configuration stays gracefully unavailable. No credential belongs in any `VITE_*` variable. No real provider was contacted during automated validation.

The adapter uses the fixed Responses endpoint with `store=false`, no tools, a 25-second deadline, 1,000 output-token default and bounded context. This is not a promise of zero provider retention: review provider policies and university data-processing consent before enabling it. It transmits the question and selected authorized document/question text with safe source titles/locators. EduVault does not add user names, emails, rosters, join codes or histories, but user-authored questions/documents may themselves contain personal information; no automatic PII scrubber is claimed. Leave generation disabled if external processing is not approved. Missing sources produce an honest no-evidence result, never an uncited general answer.

PDF/DOCX/PPTX extraction runs in at most two synchronous isolated child processes per application process. Defaults: 10 MiB file, 150 PDF pages/slides, 200,000 text characters, 200 chunks of 1,600 characters with 120-character overlap, 15 seconds, monitored 256 MiB worker RSS. ZIP container/XML expansion is separately bounded. RSS monitoring is not a hard OS sandbox; transient overshoot is possible. Failure leaves upload/download intact and offers owner/Admin retry. Legacy DOC/PPT, ZIP, MP4, image-only documents, OCR and transcription are not indexed.

Generation defaults to 10 requests/user/300 seconds; deterministic answers 120, reindex 6, media credential issuance 30, and progress writes 120 in that same configured window. Limits are dependency-free/process-local, reset on restart and do not coordinate multiple workers. There is no background indexing queue, embedding service, vector database, model-generated SQL, remote file retrieval, or AI write operation. All Phase 1–11 safeguards remain in force.
