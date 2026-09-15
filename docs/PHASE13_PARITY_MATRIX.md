# Phase 13 migration parity gates

The Node implementation passed the Phase 13 migration/release gates. Active source is `backend-node/`. This matrix is retained as historical migration evidence; Phase 14 retired the tracked reference implementation and comparison runner. Browser/live-provider acceptance remains unverified. See [final evidence and limitations](PHASE13_REPORT.md).

Reference baseline (2026-09-13): 636 backend tests passed (114.33 seconds), 105 frontend tests, lint/build, disposable migration guards, seed idempotency, startup, health/readiness. 30 application tables, 96 API paths. Test counts alone do not establish parity.

| Python service/repository/router family | Nest domain | Tables | API families | Required parity cases |
| --- | --- | --- | --- | --- |
| config/security/errors/rate_limit | config/common/health | none | root/health/ready | strict production config, exact CORS, safe errors/logs/request IDs, local limiter, dependency-free health |
| auth/sessions/account/identity | auth/accounts | users, user_sessions, refresh_credentials, account_tokens | auth/account/sessions | existing Argon2/JWT/digests, current DB role/session, refresh replay, reset/revocation races, private outbox |
| google_identity | auth/google | external_identities, oauth_attempts | Google start/callback/disconnect | maintained OIDC, state/nonce/PKCE/claims, no auto-link, current proof and password fallback |
| admin_user/lecturer_requests | admin | users, lecturer_access_requests | admin/users/lecturer-requests | Admin targets read-only, CLI bootstrap, immutable decisions, User-lock ownership/teaching/enrollment constraints |
| catalog | catalog | categories, subjects | categories/subjects | sorted public arrays, normalization, duplicates, reference conflicts, idempotent seeds |
| course/schedule | courses | academic_terms, courses, course_instructors, course_enrollments, resource_courses, course_schedules, course_schedule_overrides | terms/courses/schedules | pending-safe cards, manager-only roster, durable removals, archive restrictions, term identity, timezone/DST/override containment |
| teaching/notification | discussions/notifications | course_announcements, resource_questions, resource_question_replies, notifications | announcements/questions/replies/notifications | course-specific context, authored history/soft moderation, generic transactional notices/current authorized links |
| resource/resource_access/review | resources/reviews | resources, resource_reviews | resources/mine/manage/review-queue/stats/review/history | SQL access before pagination, server ownership, serialized material edits/review, immutable audit/archival |
| resource_file/storage/file_validation | files/storage | resource_files | policy/files/preview/download | streamed limit/signature validation, private generated paths, quarantine compensation, PDF inline/history-free, opened-object-before-download-event |
| download_history/view_history/saved_resource | histories/saved-resources | download_history, resource_view_history, saved_resources | histories/saves/status/views | immutable snapshots/unknown legacy, current navigation/search, self scope, approved saves, 60-second suppression |
| analytics/course_analytics | analytics | users/resources/engagement | analytics/course engagement | uploader-scoped/global aggregates, course-only named data, PostgreSQL DISTINCT current active Students |
| media | media | media_progress | stream-session/stream/progress | path-bound short credential, current auth per range, 200/206/416, disconnect cleanup, no history, monotonic progress/95% hint |
| document_extraction/knowledge | knowledge | resource_knowledge_documents, resource_knowledge_chunks | files/knowledge | bounded isolated Node PDF/DOCX/PPTX extraction, locators, no external parts/OCR, failure isolation, retained chunks/GIN/tsvector |
| assistant/provider/history | assistant | assistant_exchanges and authorized joins | assistant capabilities/query/history | independent deterministic facts, SQL auth before rank/provider, bounded context, no tools/rosters/history replay, server citations, last 20 self snapshots |
| migrations/bootstrap/validation/benchmark | Prisma/scripts | all 30 + alembic_version | CLI only | real-schema introspection, frozen SQL, exact catalog comparator, fresh Node deployment, existing-data adoption without rebuild |

Reference test families: auth, identity, identity_hygiene, google_claims, admin_users, catalog_resources, course_validation, courses, resource_files, reviews, download_history, engagement, history_privacy, learning, health, hardening, nfr, rate_limit and their PostgreSQL variants. Node coverage uses Jest/Nest testing/Supertest plus independent disposable PostgreSQL contexts. The dual-implementation HTTP harness compares methods/status/body/header contracts, normalizing timestamp representations/generated instants without hiding IDs, role or privacy differences.

All domain families above, disposable schema/data adoption, controller inventory, Node-only startup/seed/lifecycle and frontend regression gates passed. Manual production cutover still requires backup/restore and browser/operator acceptance; no existing service was automatically retired.

## Baseline provenance and representation

During Phase 13, a now-retired capture helper reconstructed unchanged migrations in an owned disposable database and captured the SQL/catalog evidence used to freeze the Prisma baseline. Phase 14 retains the resulting baseline/schema fixture but removes the Python capture and HTTP-differential tooling from the final project.

The frozen SQL retains check constraints, partial unique index, generated tsvector and GIN index. It changes only the public-schema creation to IF NOT EXISTS, removes psql-only restrict commands, and restores search_path after the dump for Prisma's ledger. The comparator excludes only `_prisma_migrations` metadata. PostgreSQL 18 represents string-array casts differently after dump/restore; a narrowly matched varchar-string-array-to-text-array equivalence is canonicalized, with all actual values, predicates and constraints still compared. Raw snapshots remain available for review.

Dependencies are exact-pinned with a lockfile. Targeted overrides update multer to 2.3.0, deepmerge-ts to 8.0.2 and mysql2 to 3.24.4; initial nine high advisory chains are eliminated by npm audit. mysql2 is a transitive Prisma tooling dependency, not an EduVault database provider. PostgreSQL remains the sole application database.

## Final automated checkpoint (2026-09-15)

- Post-repair combined run: 119 tests / 24 suites passed (250.861 s): 112 Node cases and seven historical cases, including three adoption regressions. Final release validation independently passed the 112-test Node subset (21 suites, 149.397 s), fresh migration/status/catalog comparison, seed idempotency, CLI bootstrap and compiled real-HTTP lifecycle.
- Existing adoption now treats `pg_attribute.attisdropped=true` gaps as physical history while retaining strict logical live-column order and all column semantics. The exact `download_history` slot-5 tombstone passes dry-run/apply/repeat preservation; missing/extra/reordered/type/nullability/default/FK/index drift still rejects. The frozen baseline and normal database were not changed.
- Thirty-nine actual PostgreSQL-backed cases include all domain lifecycles, populated adoption and three dual-runtime comparisons. Counts do not include each individual request/assertion: the differential harness covers 399 reads, 31 write/validation/form cases and 21 binary/cross-credential cases.
- Actual Nest controller method/path inventory matches all 96 reference paths. Runtime strict response DTOs, body/query validation and generated authentication/binary schemas are covered. Unexpected private response fields fail closed. Framework-level differences are explicit in the final report.
- Existing-data adoption checks every application table's rows, constraints/indexes, sequences and physical relation identities. Existing hashes/JWT/digests/media credentials and post-adoption writes work. No normal database was adopted.
- PostgreSQL connections explicitly use UTC session time; institutional schedules separately use APP_TIMEZONE. Independent-client checks verify persisted instants. Historical timestamps/data are not rewritten.
- Full identity normalization includes frozen Unicode casefold and 1,124 synthetic reference email vectors; both runtimes accept new Node Argon2 output as well as historical hashes.
- Continuous course learning lifecycle covers review, PDF/MP4 bytes, progress, histories/saves/views, discussions/notifications, deterministic/controlled-provider assistant and analytics. Enrollment removal blocks every current-content surface and provider invocation; re-enrollment restores eligible access without rewriting history.
- Node extraction is bounded and permission-restricted with external RSS monitoring; no Python runtime. Provider tests use synthetic responses/signed claims, not live credentials.
- Frontend: 105 tests / nine files, lint and production build passed; no source changes. Browser automation could not initialize, so real browser/device/codec/provider acceptance stays unchecked.
- Final security review, differences, measured timing, operational limitations and all required confirmations are in [PHASE13_REPORT.md](PHASE13_REPORT.md). This is automated release evidence, not an independent penetration test or production deployment.
