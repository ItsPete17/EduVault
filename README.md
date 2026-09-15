# EduVault

EduVault is a university Digital Learning Resource Management System for Students, Lecturers and Administrators.

The Phase 13 backend is **Node.js + NestJS + TypeScript**, using **Prisma and PostgreSQL**. The React frontend and versioned REST contracts are retained. This is a modular monolith with layered domain modules, not microservices.

Migration verification and remaining manual acceptance are recorded in [Phase 13 report](docs/PHASE13_REPORT.md). The user's existing database, private files, environment and running services have **not** been automatically migrated or switched.

## Stack and layout

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, TypeScript 6, Vite 8, Tailwind CSS, React Router, Lucide, Axios |
| Backend | Node 24, TypeScript 5.9, NestJS 12, validated REST/JSON contracts |
| Database | PostgreSQL, Prisma 7, parameter-bound SQL for authorization/search/aggregates |
| Private storage | Streamed local files behind an authorization-enforcing storage service |
| Identity | Argon2, HS256 access JWTs, PostgreSQL sessions, rotating HttpOnly refresh cookies, optional Google OIDC |

```text
EduVault/
├── frontend/                 # React application, unchanged by the migration
├── backend-node/             # ACTIVE backend source, CLI, tests and release tools
│   ├── src/                  # Nest domain modules and private document workers
│   ├── prisma/               # Schema and frozen Phase 12 baseline
│   ├── scripts/              # Node validation, adoption and timing tools
│   └── test/                 # Jest/Supertest/PostgreSQL and reference comparisons
├── backend/                  # LEGACY/FROZEN FastAPI reference; not a runtime dependency
├── README_FASTAPI_REFERENCE.md
└── docs/
```

The safer two-directory layout deliberately avoids moving the existing `.env`, Python virtual environment, private uploads or outbox. Do not run both backends as independent writers against a database during adoption. No Python process, Alembic command or legacy package is required to run, build, test normally, seed or freshly deploy the Node backend. Only explicitly selected historical comparison tools use Python.

## Product capabilities

- Student-only immediate registration, password recovery, profile, password/session management and Lecturer applications.
- CLI-only administrator creation; guarded normal-account management; current database roles and revocable sessions.
- Catalog disciplines, term-specific classes, instructor assignments, durable enrollment/removal, schedules, overrides and announcements.
- PUBLIC/COURSE resource audiences, private attachments, material-change resubmission, immutable review decisions and archival.
- Authenticated inline PDF previews, explicit downloads, immutable safe history snapshots, approved-only saves and separate deduplicated views.
- Private MP4 full/single-range delivery and self-scoped progress. Completion is an engagement hint, never attendance.
- Course-scoped educational Q&A, soft moderation and transactional generic in-app notifications.
- Aggregate personal/uploader/Admin analytics; named engagement only for the current class instructor or Admin.
- Bounded private PDF/DOCX/PPTX text extraction, PostgreSQL full-text retrieval, deterministic learning assistance and optional grounded generation.
- Responsive light/dark/system themes, lazy-loaded routes, accessible interactions and safe loading/error states.

## Prerequisites

Use Node **24.15 or newer on the 24.x line**, npm 11+, and PostgreSQL 15+. Validation used Node 24.16.0 and npm 11.13.0 on Windows. Runtime dependencies are pinned in the Node lockfile. Tests need a PostgreSQL role with permission to create and remove **its own disposable databases**; production application roles should not have that permission.

## Fresh Node installation

These steps are for a genuinely empty database. For an existing Phase 12 database, use the adoption section instead.

Create your own PostgreSQL role/database and choose a private password:

```sql
CREATE USER eduvault WITH PASSWORD 'choose-your-own-password';
CREATE DATABASE eduvault OWNER eduvault;
```

From PowerShell at the repository root:

```powershell
cd backend-node
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit the private `backend-node/.env`. At minimum set `DATABASE_URL`, a strong `SECRET_KEY`, `APP_TIMEZONE`, `STORAGE_PATH`, `FRONTEND_URL`, exact `CORS_ORIGINS`, and the email-backend fields described below. Use the Node URL scheme `postgresql://`, not `postgresql+psycopg://`. Do not overwrite an existing environment file.

```powershell
npm run db:deploy
npm run cli -- seed-catalog
npm run cli -- create-admin --full-name "EduVault Administrator" --email admin@university.edu
npm run dev
```

The CLI prompts for passwords without echoing them. Controlled automation may use `--password-stdin` with two matching lines; never put a password in an argument. `create-lecturer` is also available. Bootstrap never changes an existing account or automatically assigns courses. Seeding creates only missing categories/subjects.

The dev launcher compiles TypeScript decorator metadata, watches compilation, and supervises its actual server/compiler children. Production-style local startup is `npm run build` then `npm start`.

## Existing Phase 12 database: manual adoption only

Read [database adoption](docs/PHASE13_DATABASE_ADOPTION.md) before touching an existing installation.

1. Stop all writers. Back up PostgreSQL **and** private file bytes; verify restoration separately.
2. Keep the exact existing `SECRET_KEY`, database records and absolute storage/outbox locations. Changing the working directory must not silently select an empty upload directory.
3. Configure the private Node environment, then inspect and explicitly adopt:

```powershell
cd backend-node
npm ci
npm run db:adopt -- --dry-run
npm run db:adopt -- --apply --acknowledge-backup --expect-database eduvault
npm run db:status
npm run build
npm start
```

Replace `eduvault` with the actual database name. Do not execute the fresh baseline SQL on populated tables. Adoption validates exact historical 0009 schema/data/physical-object preservation and records the Prisma baseline without rebuilding application tables. The tool does **not** make the backup. No backup of the normal database is claimed by this migration.

After adoption, future schema changes belong to Prisma. Retain the frozen reference and verified backups for recovery; do not run new Alembic migrations on an adopted database.

## Frontend

In a second terminal:

```powershell
cd frontend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev -- --host 127.0.0.1 --port 5173
```

Preserve an existing frontend environment instead of overwriting it. Its API default remains `http://127.0.0.1:8000/api/v1`. Use the same hostname consistently on both applications, with exact trusted origins. No frontend rewrite is required for Node.

| Local address | Purpose |
| --- | --- |
| [Application](http://127.0.0.1:5173/) | React app |
| [Swagger](http://127.0.0.1:8000/docs/) / [ReDoc](http://127.0.0.1:8000/redoc) | Actual controller-generated API documentation |
| [OpenAPI](http://127.0.0.1:8000/openapi.json) | Generated machine-readable contract |
| [Liveness](http://127.0.0.1:8000/api/v1/health) | Dependency-free liveness |
| [Readiness](http://127.0.0.1:8000/api/v1/ready) | Safe PostgreSQL/private-storage check |

## Transactional email

Local development remains dependency-free and does not require a Resend account:

```dotenv
EMAIL_BACKEND=development
EMAIL_OUTBOX_PATH=private-mail
FRONTEND_URL=http://127.0.0.1:5173
```

Password-reset messages are written as private JSON files under `backend-node/private-mail/` (or the configured absolute `EMAIL_OUTBOX_PATH`). From `backend-node`, inspect the newest message locally with `Get-ChildItem private-mail/*.json | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content`. Public Student registration does not create an email or account token. The directory is Git-ignored and has no HTTP route; never mount, publish or copy it into the frontend.

For real delivery, first add a domain you own to Resend, publish the Resend-provided SPF and DKIM DNS records, wait for the domain to show verified, and create a restricted sending API key. Then set these values only in the private backend environment:

```dotenv
EMAIL_BACKEND=resend
RESEND_API_KEY=<secret>
EMAIL_FROM=EduVault <no-reply@your-verified-domain.example>
FRONTEND_URL=https://learn.your-university.example
```

`EMAIL_FROM` must use the verified domain (including the exact subdomain, if one was verified). Restart the backend after changing configuration, create or select a disposable Student account, and complete the forgot/reset flow as a real-domain acceptance test. Registration is immediately usable and sends no transactional email. Automated tests use fakes and never send internet email. Staging/production rejects development delivery; selecting Resend fails startup when its key, sender, or explicit valid frontend origin is missing. `RESEND_API_KEY` is never a Vite variable and must not appear in frontend source or logs.

## Verification and maintenance

From `backend-node`:

```text
npm run lint
npm run typecheck
npm run build
npm test
npm run test:reference
npm run test:all
npm run db:validate
npm run validate:release
npm audit --omit=dev
npm run benchmark -- --base-url http://127.0.0.1:8000/api/v1 --samples 5
```

`npm test` is Node-only. `test:reference` deliberately uses the retained Python backend for adoption, HTTP differential and password-library compatibility tests; `test:all` includes both groups. Build/typecheck regenerate Prisma from source rather than relying on checked-in generated output.

Configure `TEST_DATABASE_URL` for a dedicated test role/server in the private environment. Validation uses it only to locate the maintenance server and creates newly named owned databases; it never resets, migrates or seeds the database named in that URL. `APP_ENV` must be development/test. The Node release tool checks dependencies, lint, types, build, schema, regressions, fresh deployment/status, seed idempotency, CLI accounts, real HTTP lifecycle and a bounded timing smoke. No Python is launched by it.

The timing smoke makes only four fixed loopback GET operations, 1–30 samples, without credentials, redirects or proxy environment variables. Its min/median/p95/max values are not a load test or production SLA.

```text
npm run cli -- purge-identity
npm run cli -- purge-identity --apply --retention-days 7
npm run cli -- approve-development --resource-id 1 --admin-email admin@university.edu
```

Identity purge defaults to dry-run and retains at least seven days of expired security state. Users, identities and learning/history data are preserved. The review helper is development-only and uses the normal immutable audited approval service.

Frontend verification remains `npm run test:run`, `npm run lint`, and `npm run build`. See [manual acceptance](docs/FINAL_TEST_CHECKLIST.md); automated HTTP/DOM tests do not prove real browser playback or mobile/theme acceptance.

## Security, configuration and limits

Private uploads and the development email outbox have no public HTTP mount. Store only server-generated file keys. PDF preview creates no download event; every authorized explicit download records exactly one snapshot after opening the private object and before transfer. MP4 ranges create neither views nor downloads.

Access JWTs stay in frontend memory. Refresh/media credentials are host-only HttpOnly cookies, with Secure in staging/production. Protected requests reload the active database user and owned live session; token roles do not grant authority. The retained nullable `email_verified_at` field is compatibility metadata, not an authorization gate; new password registrations populate it and historical null accounts may sign in. Deactivation/reset revoke sessions, and reactivation cannot restore them. Google uses state, nonce, PKCE and maintained signature/claim verification; email matches never automatically link accounts.

Development password-reset messages remain private JSON files under the configured outbox. Resend is the opt-in server-side production transport for reset delivery. Provider errors and responses are not returned to account endpoints, and delivery logs contain only the backend and message purpose—not recipients, links, tokens, credentials or provider payloads.

Staging/production requires a strong non-placeholder secret and explicit institutional timezone. Use HTTPS/same-site deployment and exact CORS origins. A future proxy must redact OAuth callback queries as well. Rate limits and the two-worker extraction cap are process-local, reset on restart and do not coordinate multiple instances.

Document extraction is bounded by file, expansion, page, chunk, text, time and monitored RSS budgets. Node permissions add defense in depth; polling RSS is not a hard OS sandbox and transient overshoot is possible. No OCR, transcription, external document-part fetching or executable document instructions are supported. MP4 validation does not transcode or guarantee browser codec support.

## Optional grounded generation

Keep `AI_PROVIDER=disabled` unless external processing is approved. Deterministic schedules/activity/recommendations/aggregates and authorized PostgreSQL search work without a model.

The optional official OpenAI SDK adapter requires `AI_PROVIDER=openai`, `AI_MODEL` and `AI_API_KEY` in the private backend environment only. It sends bounded authorized question/excerpts, has no tools or write actions, uses server-built citations, `store=false`, and never replays historical conversations. This is not a zero-retention guarantee. User-authored questions/material can contain personal information; no automatic PII scrubber is claimed. No real Google or AI credentials were provisioned or used in migration tests.

Cloud storage/hosting, Redis/distributed queues, antivirus, transcoding and deployment operations remain Phase 14 work. Real-domain Resend password-reset acceptance is manual because no credential or internet email is used by automated tests. Grades, attendance, assignments, exams, payments and direct messaging are not added.

## Documentation

- [Phase 13 implementation and verification](docs/PHASE13_REPORT.md)
- [Parity matrix](docs/PHASE13_PARITY_MATRIX.md)
- [Database adoption](docs/PHASE13_DATABASE_ADOPTION.md)
- [API](docs/API.md), [database](docs/DATABASE.md), [project specification](docs/PROJECT_SPEC.md)
- [Roadmap](docs/ROADMAP.md), [manual acceptance checklist](docs/FINAL_TEST_CHECKLIST.md)
- [Frozen FastAPI reference setup](README_FASTAPI_REFERENCE.md)
