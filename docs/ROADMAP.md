# EduVault Development Roadmap

Status key: `[x]` complete, `[~]` in progress, `[ ]` planned.

## Phase 1 — Foundation and modern UI shell

- [x] React/Vite/TypeScript frontend foundation
- [x] Tailwind token-based light, dark, and system themes
- [x] Landing, library, dashboard, login, and not-found pages
- [x] Responsive authenticated-style application shell
- [x] FastAPI modular foundation and versioned health endpoint
- [x] PostgreSQL SQLAlchemy models and initial Alembic migration
- [x] Private local storage service boundary
- [x] Frontend/backend health integration
- [x] Setup, API, database, roadmap, and agent documentation

## Phase 2 — Authentication and role-based authorization

- [x] Student registration and OAuth2-compatible login endpoints
- [x] Argon2 password hashing and safe credential failures
- [x] Signed JWT access tokens with expiration and invalid-token handling
- [x] Student, lecturer, and administrator authorization dependencies
- [x] Protected frontend routes, persisted session state, and logout
- [x] Role-aware account/navigation UI and initial administrator bootstrap
- [x] Isolated authentication tests and security documentation

## Phase 3 — Categories, subjects, and learning-resource CRUD

- [x] Category and subject administration
- [x] Resource metadata create/read/update/archive endpoints
- [x] Lecturer ownership and administrator management rules
- [x] API-backed library, detail, lecturer, and catalog-management pages
- [x] Server-side search, filtering, pagination, sorting, validation, and error states
- [x] Idempotent catalog seed and optional PostgreSQL integration-test path

## Phase 4 — File upload and file management

- [x] Secure multipart upload flow
- [x] Filename, type, size, and extension validation
- [x] One-to-many resource file management
- [x] Authorized file retrieval service
- [x] Cleanup, failure recovery, and storage tests

## Phase 5 — Admin approval workflow

- [ ] Pending review queue
- [ ] Approve, reject-with-reason, and archive actions
- [ ] Lecturer status and rejection feedback
- [ ] Workflow audit tests

## Phase 6 — Student library and downloads

- [x] Server-side search, filtering, sorting, and pagination (delivered in Phase 3)
- [x] Resource metadata detail page (delivered in Phase 3)
- [ ] Supported PDF preview
- [x] Authorized attachment downloads (delivered in Phase 4)
- [ ] Download history records
- [ ] Accessible loading, empty, and error states

## Phase 7 — History, analytics, and dashboard improvements

- [ ] Download history views
- [ ] Saved/favorite resources
- [ ] Lecturer and administrator summaries
- [ ] Useful resource and activity statistics
- [ ] Replace remaining dashboard mock data

## Phase 8 — Testing, hardening, and final-project delivery

- [ ] Expanded unit, integration, and end-to-end tests
- [ ] Authorization, upload, CORS, and dependency security review
- [ ] Accessibility and responsive QA
- [ ] Performance and database-index review
- [ ] Deployment configuration and backup plan
- [ ] Final report, diagrams, presentation, and demonstration script
