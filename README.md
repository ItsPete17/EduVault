# EduVault

EduVault is a university Digital Learning Resource Management System. The final application is a modular monolith:

```text
React + TypeScript + Vite
        |
        | REST/JSON under /api/v1
        v
Node.js 24 + NestJS + TypeScript + Prisma
        |
        +-- PostgreSQL
        +-- private backend-node/storage
```

`backend-node/` is the only backend source and runtime. Python, FastAPI and Alembic are not required for development, tests, builds, database deployment, document extraction or release validation. Phase 12 and Phase 13 documents retain the historical migration record.

## Project layout

```text
frontend/                 React application
backend-node/             NestJS API, Prisma schema, CLI, tests and release tools
backend-node/storage/     Private uploads; contents are Git-ignored
backend-node/private-mail Development password-reset outbox; Git-ignored
docs/                     Architecture, API, database and phase reports
```

## Fresh-clone setup

Prerequisites:

- Node.js `>=24.9.0 <25` and its bundled npm
- PostgreSQL with permission to create the application database

Clone the repository, then configure the backend:

```powershell
cd backend-node
npm ci
Copy-Item .env.example .env
```

Edit `backend-node/.env`. At minimum, set a private PostgreSQL `DATABASE_URL`, a strong unique `SECRET_KEY`, and keep these canonical local values:

```dotenv
APP_ENV=development
HOST=127.0.0.1
PORT=8000
FRONTEND_URL=http://127.0.0.1:5173
CORS_ORIGINS=["http://127.0.0.1:5173"]
STORAGE_PATH=storage
EMAIL_BACKEND=development
EMAIL_OUTBOX_PATH=private-mail
AI_PROVIDER=disabled
```

Use a Node PostgreSQL URL such as `postgresql://user:password@127.0.0.1:5432/eduvault`. Do not commit the private `.env`.

Create the empty PostgreSQL database, then deploy and seed it:

```powershell
npm run db:deploy
npm run cli -- seed-catalog
npm run cli -- create-admin --full-name "EduVault Administrator" --email "admin@university.edu"
```

The Admin command prompts twice for a hidden password. It never accepts a password as a command-line argument, and no existing Admin password or database dump is required.

Start the API:

```powershell
npm run dev
```

In a second terminal, configure and start the frontend:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite is configured to bind this host by default; the API is [http://127.0.0.1:8000](http://127.0.0.1:8000).

Public registration creates an immediately usable Student account. A Student may request Lecturer access, which requires explicit Admin approval. Admin accounts remain CLI-only.

## Private storage and existing databases

Relative `STORAGE_PATH=storage` resolves inside `backend-node/`. Uploads are never mounted as public static files; authenticated preview, download and MP4 range endpoints use the shared access policy.

For a fresh database, use `npm run db:deploy`. Do not run that command directly against an unadopted populated Alembic 0009 database. Follow [the backup-first adoption procedure](docs/PHASE13_DATABASE_ADOPTION.md), which is retained for existing installations and is implemented entirely with Node and PostgreSQL tooling.

## Password recovery email

Registration sends no email. With `EMAIL_BACKEND=development`, forgot-password writes a random JSON message to `backend-node/private-mail/`. It is private, Git-ignored and has no HTTP endpoint.

To inspect the newest local message:

```powershell
Get-ChildItem private-mail/*.json | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content
```

Optional real recovery email uses Resend:

```dotenv
EMAIL_BACKEND=resend
RESEND_API_KEY=<secret>
EMAIL_FROM=EduVault <no-reply@verified-domain.example>
FRONTEND_URL=http://127.0.0.1:5173
```

Use a verified sending domain before a real deployment. Provider secrets stay server-side.

## Validation

From `backend-node/`:

```powershell
npm ci
npm run prisma:generate
npm run typecheck
npm run lint
npm run build
npm test
npm run test:adoption
npm run db:status
npm run validate:release
npm audit
```

`TEST_DATABASE_URL` may point to a development/test PostgreSQL server whose role can create databases. Tests and release validation create uniquely named disposable databases and remove only those owned fixtures.

From `frontend/`:

```powershell
npm ci
npm run test:run
npm run lint
npm run build
npm audit
```

## Security and scope

Access JWTs remain memory-only in the frontend; refresh and media credentials use HttpOnly cookies backed by current PostgreSQL sessions. Protected operations reload current account authority. Passwords use Argon2, public registration is Student-only, reset tokens are hashed/expiring/single-use, and successful reset revokes all sessions.

Cloud hosting, object storage, distributed rate limiting and optional external AI generation are not part of the final local release. The structured grounded Assistant works with `AI_PROVIDER=disabled`.

See [the API contract](docs/API.md), [database design](docs/DATABASE.md), [manual checklist](docs/FINAL_TEST_CHECKLIST.md), and [Phase 14 report](docs/PHASE14_REPORT.md).
