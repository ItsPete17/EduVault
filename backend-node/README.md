# EduVault NestJS backend

`backend-node/` is EduVault's only active backend. It uses Node.js 24, NestJS, TypeScript, Prisma and PostgreSQL. Normal operation and every current test/release command are Python-independent.

## Setup

```powershell
npm ci
Copy-Item .env.example .env
```

Configure `DATABASE_URL` and a unique `SECRET_KEY`. Local development uses:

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

Relative storage/outbox paths resolve from this directory. Both locations are private and Git-ignored.

For a new empty database:

```powershell
npm run db:deploy
npm run cli -- seed-catalog
npm run cli -- create-admin --full-name "EduVault Administrator" --email "admin@university.edu"
npm run dev
```

The account command requests the password through hidden interactive input. Public HTTP registration always creates a Student and requires no email verification.

For a populated historical 0009 database, do not replay the baseline. Follow [PHASE13_DATABASE_ADOPTION.md](../docs/PHASE13_DATABASE_ADOPTION.md): stop writers, back up PostgreSQL and private storage, run the dry-run, then explicitly acknowledge and apply adoption.

## CLI

```powershell
npm run cli -- seed-catalog
npm run cli -- create-admin --full-name "Name" --email "admin@example.edu"
npm run cli -- create-lecturer --full-name "Name" --email "lecturer@example.edu"
npm run cli -- purge-identity
npm run cli -- approve-development --resource-id 1 --admin-email admin@example.edu
```

`create-admin` and `create-lecturer` are server-side bootstrap tools, not public routes. Normal Lecturer promotion remains Student request → Admin approval.

## Email

`EMAIL_BACKEND=development` writes password-reset JSON to `private-mail/`. `EMAIL_BACKEND=resend` uses the server-only `RESEND_API_KEY` and `EMAIL_FROM`. Staging/production reject development delivery and require explicit secure configuration.

## Validation

```powershell
npm run prisma:generate
npm run typecheck
npm run lint
npm run build
npm test
npm run test:adoption
npm run db:status
npm run db:validate
npm run validate:release
npm audit
```

`npm test` covers the final NestJS behavior. `test:adoption` is an explicit Node/PostgreSQL preservation test for historical 0009 databases; it does not launch Alembic or Python. The release validator creates only invocation-owned disposable databases and temporary private storage.

The generated API documentation is available at `/docs/`, with OpenAPI JSON at `/openapi.json`. Liveness is `/api/v1/health`; readiness is `/api/v1/ready`.
