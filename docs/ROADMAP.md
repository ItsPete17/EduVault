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

- [x] Pending-only administrator review queue with filters, pagination, sorting, and attachment counts
- [x] Attachment-gated approval and reject-with-reason actions
- [x] Atomic decisions, row-lock stale-review protection, and immutable review audit history
- [x] Lecturer status, rejection feedback, resubmission behavior, and owned history
- [x] Real role-scoped administrator and lecturer dashboard summaries
- [x] Workflow authorization, validation, lifecycle, failure, and optional PostgreSQL tests

## Phase 6 — Student library and downloads

- [x] Server-side search, filtering, sorting, and pagination (delivered in Phase 3)
- [x] Resource metadata detail page (delivered in Phase 3)
- [x] Authenticated inline PDF preview with temporary Blob URLs
- [x] Authorized attachment downloads (delivered in Phase 4)
- [x] Persistent per-transfer download history records
- [x] Self-scoped searchable, sortable, paginated download-history view
- [x] Student download totals and recent-download dashboard activity
- [x] Accessible loading, empty, and error states

## Phase 7 — History, analytics, and dashboard improvements

- [x] Download history views (delivered in Phase 6)
- [x] Persistent saved resources with approved-only privacy filtering
- [x] Explicit authenticated resource-view history with duplicate suppression
- [x] Combined personal download and recently-viewed activity UI
- [x] Lecturer and administrator resource-status summaries (delivered in Phase 5)
- [x] Personal, lecturer-owned, and aggregate administrator engagement analytics
- [x] Replace dashboard mock data with resource and personal download APIs
- [x] Route-level React code splitting and removal of the initial chunk-size warning
- [x] Saved/view/analytics authorization, aggregation, lifecycle, and PostgreSQL tests

## Phase 8 — Testing, hardening, and final-project delivery

- [x] Meaningful hardening regression coverage plus complete PostgreSQL lifecycle tests
- [x] Authentication, authorization, private-file, saved/history, analytics, CORS, configuration, and dependency security review
- [x] Process-local authentication/upload rate protection with controlled `429` responses
- [x] Structured application logging, safe request correlation IDs, security headers, and controlled unexpected-error responses
- [x] Process health and PostgreSQL/private-storage readiness endpoints
- [x] Accessibility, form-state, access-denied, error-boundary, mobile-navigation, responsive, and reduced-motion polish
- [x] Query and database-index review with a new additive hardening migration
- [x] Production environment guidance plus synchronized PostgreSQL/private-storage backup and restore plan
- [x] Final API/database/project documentation and complete manual regression checklist

Phase 8 is the final planned implementation phase. Presentation/report artifacts can now be created from the tested release candidate without expanding product scope.
