# EduVault

EduVault is a full-stack Digital Learning Resource Management System for a university. It provides the foundation for lecturers to upload materials, administrators to review them, and students to search, preview, and download approved resources.

Phase 2 adds secure authentication and role-aware authorization to the working Phase 1 foundation. Resource uploads, metadata CRUD, approval actions, and complete administration remain intentionally reserved for later phases.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript 6, Tailwind CSS 4, shadcn/ui conventions, React Router, Lucide, Axios |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic Settings, Alembic, pwdlib/Argon2, PyJWT |
| Database | PostgreSQL with Psycopg 3 |
| Storage | Private local backend directory behind a replaceable storage service |

## Current features — Phases 1 and 2

- Responsive landing, resource library, dashboard, and login routes
- Searchable/filterable library preview using clearly separated mock data
- Light, dark, and system themes saved in browser storage
- Responsive application shell with desktop sidebar and mobile navigation
- Central Axios client and visible FastAPI health connection status
- Versioned FastAPI router with `GET /api/v1/health`
- PostgreSQL configuration, six SQLAlchemy tables, relationships, constraints, and indexes
- Alembic configuration and an initial PostgreSQL migration
- Local storage service boundary with path traversal protection
- Backend health test and project documentation
- Student-only public registration with normalized, unique email addresses
- OAuth2-compatible password login and signed, expiring JWT access tokens
- Argon2 password hashing with timing-safe unknown-account handling
- Current-user endpoint and reusable backend role dependencies
- Persisted or session-only frontend login based on “Remember me”
- Protected dashboard, real account details, logout, and role-aware navigation
- Safe interactive bootstrap command for the initial administrator
- Isolated authentication tests that never connect to a real database

## Project structure

```text
EduVault/
├── frontend/
│   ├── src/
│   │   ├── components/       # Product components and shadcn-style UI primitives
│   │   ├── data/             # Explicit Phase 1 mock data
│   │   ├── hooks/            # Reusable React hooks
│   │   ├── layouts/          # Reusable application shell
│   │   ├── lib/              # Frontend helpers
│   │   ├── pages/            # Route-level views
│   │   ├── features/auth/    # Authentication state, storage, API, and route guards
│   │   ├── services/         # Central API client
│   │   └── types/            # TypeScript domain types
│   └── .env.example
├── backend/
│   ├── app/
│   │   ├── api/              # Versioned FastAPI routes
│   │   ├── core/             # Configuration and enums
│   │   ├── db/               # Metadata and database session
│   │   ├── models/           # SQLAlchemy models
│   │   ├── repositories/     # Future data-access layer
│   │   ├── schemas/          # Pydantic schemas
│   │   ├── services/         # Storage and future business services
│   │   └── utils/            # Shared backend utilities
│   ├── migrations/           # Alembic environment and revisions
│   ├── storage/              # Ignored local file content
│   ├── tests/
│   └── .env.example
├── docs/
├── AGENTS.md
└── README.md
```

## Prerequisites

- Node.js 22.12 or newer (Node 24 LTS/current is suitable)
- npm 11 or newer
- Python 3.12 or newer
- PostgreSQL 15 or newer
- Git and VS Code are recommended

The validated development machine used Node 24.16, npm 11.13, and Python 3.14.5.

## 1. PostgreSQL setup

Create a dedicated development role and database. Run these statements as a PostgreSQL administrator in `psql` or pgAdmin; choose your own password.

```sql
CREATE USER eduvault WITH PASSWORD 'choose-a-development-password';
CREATE DATABASE eduvault OWNER eduvault;
```

Do not commit that password. Put it only in `backend/.env`.

## 2. Backend setup

From the repository root in PowerShell:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set at least:

```dotenv
DATABASE_URL=postgresql+psycopg://eduvault:your-password@localhost:5432/eduvault
SECRET_KEY=replace-with-a-long-random-value
```

Generate a development secret with `python -c "import secrets; print(secrets.token_hex(32))"`. Access-token lifetime is controlled by the existing `ACCESS_TOKEN_EXPIRE_MINUTES` setting. EduVault refuses to start outside development/test when `SECRET_KEY` is shorter than 32 characters.

`CORS_ORIGINS` is a JSON array. The example allows only the usual Vite development origins.

Apply the initial migration:

```powershell
python -m alembic upgrade head
```

Create the first administrator after migrations are applied. The command prompts for the password without displaying it or placing it in shell history:

```powershell
python -m app.scripts.create_admin --full-name "EduVault Administrator" --email "admin@university.edu"
```

Public `/auth/register` requests cannot create lecturer or administrator accounts.

Start FastAPI from the `backend` directory:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## 3. Frontend setup

Open a second terminal from the repository root:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1
```

The default frontend environment points to `http://127.0.0.1:8000/api/v1`. Change `VITE_API_BASE_URL` only if the backend address changes, then restart Vite.

Platform-neutral environment copies are:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

## Important URLs

| URL | Purpose |
| --- | --- |
| `http://127.0.0.1:5173/` | Landing page |
| `http://127.0.0.1:5173/library` | Resource library preview |
| `http://127.0.0.1:5173/dashboard` | Student dashboard preview |
| `http://127.0.0.1:5173/login` | Account sign-in |
| `http://127.0.0.1:5173/register` | Student registration |
| `http://127.0.0.1:8000/api/v1/health` | Backend health endpoint |
| `http://127.0.0.1:8000/docs` | OpenAPI/Swagger documentation |
| `http://127.0.0.1:8000/redoc` | ReDoc API documentation |

## Alembic commands

Run these from `backend` with the virtual environment active:

```powershell
python -m alembic current
python -m alembic upgrade head
python -m alembic downgrade -1
python -m alembic revision --autogenerate -m "describe the schema change"
```

Always inspect autogenerated migrations before applying them. PostgreSQL must be running for online migration commands; static migration SQL can be checked without credentials using `python -m alembic upgrade head --sql`.

## Validation commands

```powershell
cd frontend
npm run lint
npm run build
```

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
```

The authentication suite uses a small in-memory repository test double, not SQLite and not the configured PostgreSQL database. It verifies registration, duplicate prevention, hashing, login, bearer-token validation, current-user access, privileged-role rejection, and role authorization.

## Troubleshooting

- **PowerShell blocks virtual-environment activation:** run `Set-ExecutionPolicy -Scope Process Bypass`, or call `.venv\Scripts\python.exe` directly.
- **Database connection refused:** confirm PostgreSQL is running, the `eduvault` database exists, and the credentials/port in `DATABASE_URL` are correct.
- **Dashboard shows API offline:** start FastAPI on port 8000 and confirm `VITE_API_BASE_URL`; the UI itself remains usable with mock data.
- **A saved login expires:** access tokens honor `ACCESS_TOKEN_EXPIRE_MINUTES`; sign in again after expiration. “Remember me” persists the token across browser restarts but does not bypass expiration.
- **Login always fails after setup:** apply migrations, create an account, and confirm the frontend/backend API URLs match.
- **CORS error:** use one of the origins listed in `CORS_ORIGINS`. Add an explicit trusted origin rather than using `*`.
- **Port already in use:** choose another port and update the matching backend, CORS, or frontend environment setting.

## Project documentation

- [Project specification](docs/PROJECT_SPEC.md)
- [Development roadmap](docs/ROADMAP.md)
- [Database design](docs/DATABASE.md)
- [API reference](docs/API.md)
