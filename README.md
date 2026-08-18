# EduVault

EduVault is a university Digital Learning Resource Management System. Phase 6 completes the student access loop with authenticated inline PDF previews, secure explicit downloads, and a persistent personal download history while preserving the private-storage and administrator-review boundaries from earlier phases.

Video streaming, notifications, favorites, and aggregate download analytics remain intentionally reserved for later phases.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript 6, Tailwind CSS 4, React Router, Lucide, Axios |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic, Alembic, pwdlib/Argon2, PyJWT |
| Database | PostgreSQL with Psycopg 3 |
| Storage | Private local backend directory behind a replaceable storage service |

## Implemented features — Phases 1–6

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
- Lecturer/admin attachment management with upload progress, drag-and-drop, friendly errors, and delete confirmation
- Compensating file cleanup when metadata commits fail and quarantine/restore behavior when deletion commits fail
- Administrator-only pending queue with server-side search, filters, pagination, sorting, and attachment counts
- Attachment-gated approval, reasoned rejection, row-locked stale-decision protection, and atomic audit persistence
- Permanent resource review history for administrators and owning lecturers across edit/resubmission cycles
- Real administrator and lecturer dashboard counts scoped by role
- Real student total-download count, recent-download activity, and recent approved resources
- Administrator catalog management UI with accessible inline editing and deletion confirmation
- Nested API summaries for category, subject, and uploader data without exposing password hashes
- Idempotent catalog seed command and safe interactive administrator/lecturer bootstrap commands
- 172 isolated backend tests plus four optional marked PostgreSQL integration tests (no SQLite substitute)

Phase 1 mock resources remain only in `frontend/src/data` as design reference. No production page imports them.

## Project structure

```text
EduVault/
├── frontend/src/
│   ├── components/        # Product components and UI primitives
│   ├── data/              # Isolated legacy design-reference mocks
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
```

`STORAGE_PATH` is resolved by the backend process and is never published as a static directory. `MAX_UPLOAD_SIZE_MB` accepts a positive whole number and defaults to `100` for development.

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
| `http://127.0.0.1:5173/download-history` | Authenticated user's personal download history |
| `http://127.0.0.1:5173/my-resources` | Lecturer-owned resource workspace |
| `http://127.0.0.1:5173/resources/new` | Lecturer/admin metadata creation |
| `http://127.0.0.1:5173/admin/reviews` | Administrator pending-review queue |
| `http://127.0.0.1:5173/admin/reviews/:id` | Administrator review detail and decision |
| `http://127.0.0.1:5173/admin/catalog` | Administrator category/subject management |
| `http://127.0.0.1:8000/docs` | OpenAPI/Swagger documentation |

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
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
```

```powershell
cd frontend
npm run lint
npm run build
```

The normal test suite uses in-memory repository doubles and temporary per-test storage directories. It never opens SQLite, writes to `backend/storage`, or uses the configured development database. To run the optional PostgreSQL catalog, attachment, review, and download-history lifecycle tests, create a dedicated database whose name contains `test`, set `TEST_DATABASE_URL`, and run:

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

Uploads are not publicly mounted, and API responses omit stored filenames and internal storage paths. Files are validated for format consistency, but malware and antivirus scanning are outside the current student-project scope.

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
