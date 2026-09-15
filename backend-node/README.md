# EduVault Node backend

This is the active Phase 13 backend source. The unchanged `../backend/` is frozen FastAPI reference, not a production dependency. Source migration does not automatically switch an existing running service or adopt its database. See [release evidence](../docs/PHASE13_REPORT.md) and the [root setup guide](../README.md).

## Runtime and local setup

Use Node.js 24.15–24.x, PostgreSQL, NestJS 12, Prisma 7 and TypeScript 5.9. Validation used Node 24.16.0/npm 11.13.0 on Windows. Dependencies are pinned in `package-lock.json`. The Node application, build, normal tests, fresh migrations, release validator, administrator/catalog CLI and document workers do not invoke Python. Optional historical reconstruction/adoption comparison tests deliberately use the retained FastAPI installation to establish their reference.

From `backend-node`, install with `npm ci`, copy `.env.example` to a private `.env`, and configure a separate test database. Do not copy real credentials into documentation or Git. Use Node's `postgresql://` URL rather than Python's `postgresql+psycopg://` spelling. Use port 8013 if the reference API already occupies 8000, updating the callback URL consistently.

```text
npm run prisma:generate
npm run db:deploy
npm run db:status
npm run cli -- seed-catalog
npm run cli -- create-admin --full-name "Administrator" --email admin@example.edu
npm run dev
```

Passwords are entered in hidden terminal prompts. For controlled automation, `--password-stdin` accepts exactly two lines (password and confirmation); never put passwords in command arguments. Administrator creation is CLI-only. `create-lecturer` is also available; neither command changes an existing account or assigns instructors.

`npm run build` then `npm start` runs compiled production code. Build/typecheck regenerate Prisma source. The development launcher compiles TypeScript decorator metadata and directly supervises server/compiler children, with graceful shutdown/restart. `/openapi.json`, `/docs/` and `/redoc` are generated from the actual controllers. `/api/v1/health` is dependency-free; `/api/v1/ready` checks PostgreSQL and private storage without exposing connection details.

## Existing database

Do **not** run `db:deploy` directly against a populated historical database. Read `../docs/PHASE13_DATABASE_ADOPTION.md`. Adoption is manual, dry-run by default, checks exact Alembic 0009 schema compatibility, and records only the Prisma baseline after explicit operator acknowledgement.

## Maintenance and safety

```text
npm run cli -- purge-identity
npm run cli -- purge-identity --apply --retention-days 7
npm run cli -- approve-development --resource-id 1 --admin-email admin@example.edu
```

Purge defaults to reporting counts. Apply deletes only security state expired beyond the retention window (minimum seven days); refresh credentials cascade with those expired sessions. It preserves users, identities, recent revoked sessions, lecturer requests, and learning/history data. Development approval is rejected outside `APP_ENV=development` and reuses the immutable audited review service.

Use `http://127.0.0.1:5173` for the local frontend and `http://127.0.0.1:8000` for this backend; keep that hostname consistent in `FRONTEND_URL`, `CORS_ORIGINS`, `GOOGLE_REDIRECT_URI` and browser access. Access JWTs remain frontend-memory-only; refresh, media and OAuth cookies remain host-only/HttpOnly. Keep `SECRET_KEY` stable when moving an existing installation. Private uploads and the development outbox must never be publicly served. Relative storage paths resolve from `backend-node`; an existing deployment must explicitly retain the previous **absolute** storage/outbox directories.

`EMAIL_BACKEND=development` writes private password-reset `{recipient,purpose,link}` JSON messages to `EMAIL_OUTBOX_PATH` and is available only in development/test. Public Student registration sends no email and creates no account token. `EMAIL_BACKEND=resend` uses the official server-side SDK for password reset and requires `RESEND_API_KEY` plus a valid `EMAIL_FROM`; staging/production additionally requires an explicit valid `FRONTEND_URL`. Keep the key only in the private backend environment. Configure and verify the sender domain in Resend before deployment; see the root setup guide for the exact steps.

Staging/production requires a strong secret, explicit institutional `APP_TIMEZONE`, secure cookie-compatible HTTPS origins, and never permits development mail fallback. The process-local limiter and two-worker extraction limit reset on restart and do not coordinate multiple instances. PDF/DOCX/PPTX workers have bounded file/expanded-text/page/chunk/runtime/memory budgets. The Node permission model is defense in depth, not a hardened OS sandbox; document parsers do not execute uploaded instructions or fetch external parts.

Assistant generation is disabled by default. Deterministic schedule/activity/aggregate answers and authorized PostgreSQL text search work without an AI provider. The optional official OpenAI Node SDK uses the configured model, Responses API, no tools, no stored provider conversation, and bounded authorized excerpts only. SDK responses and time are bounded; failures preserve safe source links. No real provider calls are made by tests.

## Verification

```text
npm run typecheck
npm run lint
npm test
npm run test:reference
npm run test:all
npm run db:validate
npm run validate:release
npm audit --omit=dev
npm run benchmark -- --base-url http://127.0.0.1:8000/api/v1 --samples 5
```

`npm test` is Node-only; `test:reference` runs the three optional historical suites; `test:all` includes both. Set `TEST_DATABASE_URL` for a dedicated PostgreSQL role with disposable database creation permission. Tests create and remove only databases owned by their invocation and temporary private directories; they never reset/migrate the database named in the URL. A legacy `.env` fallback is only a migration-development convenience, not a runtime or normal-test requirement. The release validator requires explicit Node configuration and launches no Python.

`adoption.integration.spec.ts` reconstructs Alembic 0001–0009 and fills every application table before validating Node adoption, credentials and post-adoption writes. The differential harness compares JSON/status/security headers and exact binary bytes. Existing Argon2 hashes are accepted; newly generated hashes retain the parameter ordering recognized by the frozen Python password library. Frozen Unicode casefold and 1,124 synthetic email vectors cover legacy identity normalization without runtime Python.

The release validator covers strict lint/types/build, Prisma validation, normal regressions, fresh deployment/status/catalog parity, seed idempotency, CLI accounts, compiled real HTTP lifecycle and bounded loopback timing. Timing is a smoke check, not load/SLA evidence. Manual browser/device and live-provider acceptance remain separate and unchecked.
