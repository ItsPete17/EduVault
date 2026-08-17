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

- [ ] Category and subject administration
- [ ] Resource metadata create/read/update/delete endpoints
- [ ] Lecturer ownership rules
- [ ] Replace relevant library mock data with API responses
- [ ] Validation, pagination, and error states

## Phase 4 — File upload and file management

- [ ] Secure multipart upload flow
- [ ] Filename, type, size, and extension validation
- [ ] One-to-many resource file management
- [ ] Authorized file retrieval service
- [ ] Cleanup, failure recovery, and storage tests

## Phase 5 — Admin approval workflow

- [ ] Pending review queue
- [ ] Approve, reject-with-reason, and archive actions
- [ ] Lecturer status and rejection feedback
- [ ] Workflow audit tests

## Phase 6 — Student library and downloads

- [ ] Server-side search, filtering, sorting, and pagination
- [ ] Resource detail page
- [ ] Supported PDF preview
- [ ] Authorized downloads and history records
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
