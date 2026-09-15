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

## Phase 9 — Software compliance completion and regression

- [x] Download-time metadata snapshots, safe legacy unknowns, approved-only current links, and snapshot-only search
- [x] Additive migration `0006`, preserving revisions `0001`–`0005` and existing events
- [x] Download/view/saved privacy regressions across pending, rejected, archived, and re-approved resources
- [x] Administrator user listing, search/filter/pagination, safe details, activation, and Student/Lecturer role changes
- [x] Read-only administrator accounts, CLI-only administrator creation, ownership-safe lecturer demotion, and inactive JWT enforcement
- [x] User Management page/navigation, confirmation/errors, and graceful stale-session clearing
- [x] Vitest/Testing Library/jsdom frontend regression suite and test type-checking
- [x] Streaming upload-boundary/cleanup checks and bounded account-list query validation
- [x] Disposable PostgreSQL migration/legacy/round-trip/full-suite/bootstrap/startup validation tool
- [x] Read-only localhost timing tool with measured results rather than claimed performance targets
- [x] Technical API/model/setup documentation and expanded manual checklist
- [ ] Complete the manual browser/device release checklist; automated DOM/API tests are not manual browser evidence

No Phase 1–8 feature was intentionally removed. Academic prose, formal use cases, report diagrams, wireframes, screenshots/captions, testing chapters, and references remain deferred. Prepare those from the stable application after manual release verification; no such artifacts are delivered in Phase 9.

## Phase 10 — Course and teaching ecosystem

- [x] Academic terms, term-specific classes, multiple Admin-assigned instructors, and Lecturer creation with automatic instructor assignment
- [x] Persistent enrollments, three enrollment modes, secure rotating join codes, direct enrollment, approval/rejection, removal and re-enrollment
- [x] PUBLIC/COURSE audiences and many-to-many associations with material-change re-review and centralized access enforcement
- [x] Course-aware library/search, saves, file access, history navigation, and privacy after enrollment loss
- [x] My Classes, Admin class/term management, class hubs, rosters, settings, and dashboard teaching summaries
- [x] Institutional-timezone weekly schedules and validated one-off changes/cancellations
- [x] Announcements, class-scoped resource Q&A/replies/resolution/soft moderation, and transactional self-scoped notifications
- [x] SQL current-cohort metrics, distinct-student counts, and instructor/Admin-only named engagement
- [x] Additive 0007 migration, legacy/populated-data preservation, downgrade guard, and isolated PostgreSQL lifecycle coverage
- [x] Frontend interaction/authorization tests, lazy routes, lint, build, and technical documentation
- [ ] User-run manual browser/device acceptance, including new course workflows and Phase 1–9 regression

No Git history operation, deployment, production demo data, or formal academic-report artifact is part of this phase. The normal development database must be upgraded explicitly before using the new backend routes.

## Phase 11 — Account, identity and security lifecycle

- [x] Profile/settings, verified Student registration and neutral single-use password recovery
- [x] Development-only private email outbox, provider abstraction, throttling and configuration examples
- [x] Current-password changes, password reset and explicit session-revocation policies
- [x] Persistent bounded sessions, short-lived memory-only JWTs, rotating HttpOnly refresh cookies and strict replay rejection
- [x] Remember Me server lifetimes, self/Admin session revocation, logout synchronization and stale-session/role enforcement
- [x] Persistent Student lecturer applications, one pending request, own history/cancellation and Admin approval/rejection
- [x] Shared course/resource role-safety checks and transactional account notifications
- [x] Optional Google authorization-code OIDC with state/nonce/PKCE, validated claims, explicit collision-safe linking and fallback-safe unlinking
- [x] Admin safe security summaries/recovery actions; administrator targets remain read-only
- [x] Additive 0008 migration, verified legacy-user preservation, guarded downgrade, and disposable PostgreSQL roundtrip
- [x] Backend signed-claim/lifecycle/concurrency/privacy tests and frontend interaction/refresh/multi-tab regression tests
- [x] Technical API/model/setup/security documentation and expired-security-state maintenance
- [ ] Real-browser/device acceptance and real configured Google consent flow; supported automation failed Windows initialization

Email change is explicitly deferred; no unverified-address replacement is implemented. Production email, deployment/cloud storage, AI/RAG, MFA and broader LMS features remain out of scope.

## Prior recommendation after Phase 11 (historical)

Run the Phase 1–11 manual acceptance checklist on real browsers/devices, test a local Google client with dedicated accounts, and address acceptance defects before broadening the product. A separately authorized deployment-readiness phase can then add a production EmailProvider, HTTPS/same-site deployment configuration, proxy query-log redaction and an operational review. Do not silently introduce cloud infrastructure, AI, or new LMS modules.

## Phase 12 — Rich learning experience

- [x] Private native MP4 full/single-range streaming and session-bound short-lived HttpOnly media credentials
- [x] Self-scoped progress/resume/restart, bounded writes and distinct current-enrollment video aggregates
- [x] Bounded PDF/DOCX/PPTX extraction with safe failure/retry and PostgreSQL full-text indexes
- [x] Authorization before retrieval/provider context, live lifecycle filtering and server-built citations
- [x] Deterministic Student schedule/activity/recommendations and Lecturer aggregate/question insights
- [x] Optional grounded Responses adapter, disabled fallback, context/output/rate/time limits, no tools/AI writes
- [x] Assistant route, prompts, class/resource/dashboard shortcuts, private last-twenty answers and delete
- [x] Additive 0009 migration and preserved existing identity/course/history/review records
- [x] Expanded backend/PostgreSQL/parser/provider and frontend interaction regressions
- [ ] Real-browser MP4 codecs/seeking/credential expiry, mobile/keyboard/themes and configured live-provider acceptance; supported automation failed initialization

## Phase 13 — Node backend migration

- [x] Full NestJS/TypeScript domain migration with Prisma/PostgreSQL and unchanged React contracts
- [x] Frozen exact SQL baseline, empty deployment and populated 0009 adoption on owned disposable databases
- [x] Preserved Argon2/session/Google identity, authorization, immutable histories, private files and review lifecycles
- [x] Node-native MP4 ranges, bounded extraction, PostgreSQL retrieval and deterministic/optional grounded assistant
- [x] Controller-generated OpenAPI, strict response contracts, differential HTTP/binary and continuous learning lifecycle tests
- [x] Node-only build/CLI/default tests, development supervision, release validation and timing tools
- [x] Post-repair combined migration suite: 119 tests across 24 suites; frontend 105 tests, lint and build
- [x] Active source/setup documentation and frozen historical comparison evidence
- [ ] Operator backup/restore drill, normal-database adoption and service switch
- [ ] Manual browser/device and live configured Google/provider acceptance

See [Phase 13 report](PHASE13_REPORT.md). No deployment or Git history operation was part of the migration. Phase 14 later retired the legacy implementation after Node-only validation; the migration facts remain documented.

## Post-Phase 13 — Transactional email

- [x] Preserve the private development JSON outbox and its no-HTTP boundary
- [x] Add the official Resend Node SDK behind the account email service
- [x] Send branded password-reset messages using existing one-use tokens and `FRONTEND_URL` fragment links
- [x] Fail Resend configuration safely when the key, sender or required production frontend origin is absent
- [x] Mock provider success/failure in tests; preserve neutral recovery responses, expiry, one-use consumption and reset session revocation
- [ ] Configure a verified institutional sending domain and perform the manual live-inbox acceptance test

## Post-Phase 13 — Immediate Student registration

- [x] Make public password registration immediately usable while preserving Student-only role assignment
- [x] Populate retained `email_verified_at` compatibility metadata for new registrations without using it as an authorization gate
- [x] Permit historical null-verification accounts to login/refresh/access with the normal password, active-account and session checks
- [x] Retire verification/resend API endpoints and frontend routes; registration creates no token, outbox file or Resend request
- [x] Preserve neutral, expiring, one-use password reset and revoke every session after a successful reset

## Phase 14 — Final cleanup and release preparation

- [x] Make `backend-node/` the sole tracked backend implementation
- [x] Copy all local uploads into `backend-node/storage/` and verify count, byte size and SHA-256 equality
- [x] Point the active Node environment and examples at Node-owned private storage
- [x] Retire Python-dependent differential/reference tooling while preserving Phase 13 results in documentation
- [x] Keep the populated-database adoption regression as a Node/PostgreSQL-only explicit suite
- [x] Standardize Vite, frontend links and CORS examples on `127.0.0.1`
- [x] Provide fresh-clone Node/PostgreSQL/Prisma setup and hidden-password Admin bootstrap instructions
- [x] Harden ignore rules for private storage, outbox, backups, secrets, logs and generated artifacts
- [ ] Manual browser/device/codec testing and live Resend/Google-provider acceptance

See [Phase 14 report](PHASE14_REPORT.md). Cloud deployment, object storage, distributed infrastructure and optional external AI generation remain explicitly deferred.
