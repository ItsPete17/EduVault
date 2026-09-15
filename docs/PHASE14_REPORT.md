# Phase 14: Final Cleanup and Release Preparation

## 1. Scope

Phase 14 completes the transition to a single supported application stack:

- React, Vite, and TypeScript in `frontend/`
- NestJS, TypeScript, Prisma, and PostgreSQL in `backend-node/`
- private runtime storage in `backend-node/storage/`

The tracked FastAPI implementation has been retired. Normal installation, testing,
database validation, release validation, and runtime startup no longer require
Python. No Git history operations were performed.

This phase was intentionally limited to release cleanup. It did not add cloud
deployment, external AI, LMS features, new account semantics, or database schema
changes. The existing REST architecture, security controls, resource lifecycle,
session model, and role boundaries were preserved.

## 2. Audit findings

The audit found four categories of legacy coupling:

1. The active backend `.env` still pointed `STORAGE_PATH` at
   `backend/storage`.
2. Tracked FastAPI source, Alembic migrations, Python tests, and a root FastAPI
   reference README remained in the repository.
3. Optional Node comparison/adoption tooling still launched Python or consumed
   frozen FastAPI artifacts.
4. A small number of UI labels and setup documents still described FastAPI as
   the backend to start.

The active database itself was already on the final Prisma migration and did not
need a schema or data rewrite.

## 3. FastAPI dependencies found

The legacy dependencies were the storage path in the private Node environment;
tracked Python application, migration, requirement, and pytest files; optional
reference/differential tests; Python subprocess calls in adoption tooling; a frozen
FastAPI OpenAPI contract; stale setup documentation; and two frontend status
labels. They were migration-era dependencies, not missing NestJS product features.

## 4. How each dependency was removed

The tracked `backend/` implementation and `README_FASTAPI_REFERENCE.md` were
removed. The following Node-side historical comparison components were also
retired:

- the reference capture script and FastAPI HTTP helper
- the differential integration suite and support module
- the Python password-compatibility suite
- the frozen FastAPI OpenAPI reference
- the `test:reference` and `test:all` package scripts

Useful, runtime-independent fixtures were retained under `backend-node/test/fixtures/`.
The database-adoption test now constructs its historical fixture directly with
Node/PostgreSQL and the frozen baseline SQL; it does not start Alembic or Python.
The HTTP contract suite now validates the final NestJS contract directly.

No active package script, release step, database validator, test, or application
runtime invokes Python.

## 5. Final active directory structure

The supported application layout is:

```text
EduVault/
|-- frontend/       React/Vite client
|-- backend-node/   NestJS/Prisma API and private runtime data
|-- docs/           architecture, setup, operational, and phase records
|-- README.md       canonical fresh-clone instructions
`-- .env.example    root environment pointer
```

Ignored local remnants under `backend/` may still exist on the development
machine. They contain private legacy environment, virtual-environment, mail, and
storage state and were deliberately not deleted or moved automatically.

## 6. Storage relocation strategy

The active storage root is now `backend-node/storage`, with the backend default
configured as:

```dotenv
STORAGE_PATH=storage
```

Relative storage paths resolve from `backend-node/`. Existing deployments can
continue to use an explicit absolute path, but should copy and verify their data
before changing it.

## 7. Data and file preservation verification

For this workspace, all three stored objects were copied from the legacy storage
root while retaining their generated relative names and bytes:

- object count: 3
- total size: 950,127 bytes
- source/destination SHA-256 comparison: all matched
- `ResourceFile` records checked: 3
- files present at the new root: 3
- recorded sizes matched: 3
- missing files: 0
- derived knowledge documents still linked: 1

The old copy remains available as a recovery copy. After a manual browser smoke
test confirms preview, download, and MP4 playback from the new root, the user may
remove `D:\Study\chuyenDe3\EduVault\backend`. That deletion is intentionally not
part of this automated phase because the directory contains ignored private data.

## 8. Final Node-only architecture

NestJS is the only supported API runtime. The documented local origins are
consistent throughout active setup:

- frontend: `http://127.0.0.1:5173`
- backend: `http://127.0.0.1:8000`

Vite development hosting is pinned to `127.0.0.1`, and account links continue to
use `FRONTEND_URL`. No API key or backend-only configuration is exposed through
the React environment.

## 9. Developer bootstrap procedure

The root and backend READMEs now document a fresh-clone workflow using current
commands only: `npm ci`, Prisma client generation and migration deployment,
seeding, NestJS development startup, and Vite startup. Account bootstrap uses the
current Node CLI. Administrator passwords are entered through the CLI rather than
placed in shell history or source files.

The user lifecycle documentation reflects the implemented flow:

1. public registration creates a Student account;
2. the user may submit a lecturer request;
3. an active administrator reviews the request;
4. instructor assignment remains a separate administrator action.

## 10. Documentation changes

The canonical README and active backend README were rewritten for the final stack.
The API, database, roadmap, project specification, Phase 13 adoption/report files,
and final test checklist were updated to distinguish current procedures from
historical context. Active instructions no longer direct developers to start
FastAPI, install Python packages, run Alembic, or use the retired backend.

Phase 12 and Phase 13 historical records may still mention FastAPI when explaining
the migration history; those mentions are documentary, not supported runtime
instructions.

## 11. Secret and `.gitignore` checks

`.gitignore` now covers:

- frontend and backend local environment files while retaining examples
- private mail outboxes and actual storage contents
- build, generated, coverage, and test artifacts
- dependency trees, logs, dumps, backups, certificates, private keys, and generic
  secret files
- ignored legacy private state under `backend/`

The tracked-file signature scan found no real credential. Matches were limited to
documented placeholder connection strings and deliberately synthetic test values.
No API keys, passwords, JWTs, reset tokens, or private stored objects were added to
tracked source.

## 12. Tests executed

Backend commands executed were `npm ci`, `npm run prisma:generate`,
`npm run typecheck`, `npm run lint`, `npm run build`,
`npm test -- --runInBand`, `npm exec -- prisma validate`,
`npm run db:status`, `npm run db:validate`, `npm run test:adoption`,
`npm run validate:release`, and `npm audit`.

Frontend commands executed were `npm ci`, `npm test`, `npm run lint`,
`npm run build`, and `npm audit`. The Vite build includes the frontend TypeScript
check.

The automated suites retain coverage for registration and immediate login,
wrong-password and inactive-account rejection, PostgreSQL-backed sessions,
logout, neutral forgot-password and single-use reset behavior, lecturer requests
and administrator decisions, courses and schedules, resource review and audience
authorization, private files and histories, MP4 ranges/progress, engagement,
notifications, analytics, and authorization-before-retrieval structured Assistant
behavior with `AI_PROVIDER=disabled`.

## 13. Test counts and results

All checks below passed on the Phase 14 workspace:

| Check | Result |
| --- | --- |
| Backend clean install (`npm ci`) | Passed; 613 packages |
| Frontend clean install (`npm ci`) | Passed; 199 packages |
| Prisma client generation | Passed |
| Prisma schema validation | Passed |
| Prisma migration status | Passed; database up to date, 1 migration |
| Backend typecheck | Passed |
| Backend lint | Passed |
| Backend build | Passed |
| Backend test suite | Passed; 117 tests in 22 suites |
| Frontend tests | Passed; 101 tests in 9 files |
| Frontend lint | Passed |
| Frontend production build | Passed |
| Fresh database catalog validation | Passed |
| Existing-database adoption suite | Passed; 3 tests |
| Complete release validator | Passed |
| Backend `npm audit` | Passed; 0 vulnerabilities |
| Frontend `npm audit` | Passed; 0 vulnerabilities |

The release validator additionally exercised an owned disposable PostgreSQL
database, migration deployment/status, catalog comparison, repeatable seeding,
administrator and lecturer CLI bootstrap, compiled API startup, health/readiness,
OpenAPI/docs, immediate Student registration/login, resource/file review, PDF
preview, explicit download/history, saves, views, assistant authorization,
lecturer/admin analytics, and a bounded timing smoke test. It removed only the
disposable database it created.

Non-failing toolchain warnings remain for Jest VM modules, a future `pg` behavior
change around overlapping client queries, and a deprecated transitive `glob`
version reported during backend installation. Neither npm audit found a known
vulnerability.

## 14. Final known limitations

The login, registration, upload, schedule, and join/question rate limits remain
process-local; they reset on restart and do not coordinate multiple instances.
That documented limitation must be revisited if the deployment becomes
multi-instance. Browser codecs, external identity/email providers, and production
infrastructure cannot be fully validated by the local automated suite.

## 15. Explicitly deferred cloud work

Cloud deployment remains explicitly deferred. No object-storage provider, managed
database, deployment platform, container/orchestration layer, distributed cache,
message broker, domain, or DNS configuration was added.

## 16. Explicitly deferred optional AI generation

External AI-provider generation remains optional and deferred. The
deterministic/local structured Assistant and its authorization boundary are
unchanged, and `AI_PROVIDER=disabled` remains a supported configuration.

## 17. Manual browser tests still recommended

Automated checks do not replace these environment-dependent smoke tests:

- sign in through a real browser and confirm refresh/logout cookie behavior;
- preview a migrated PDF and explicitly download it;
- play and seek a migrated MP4 using range requests;
- complete the Google OIDC flow with real provider credentials;
- send verification/reset mail through a verified Resend domain;
- confirm production reverse-proxy, TLS, CORS, cookie, storage-permission, backup,
  restore, and monitoring configuration.

## 18. Python/FastAPI no longer required

The repository is ready for a final local real-browser acceptance pass and then
environment-specific deployment preparation. The supported source, normal test
path, database validation path, and release validator are Node-only. Python and
FastAPI are no longer required to build, test, validate, or run EduVault.
