# EduVault Agent Guide

## Purpose and architecture

EduVault is a university Digital Learning Resource Management System for students, lecturers, and administrators. Preserve its simple client/server architecture: React frontend → versioned REST/JSON API → NestJS backend → PostgreSQL and private file storage. Do not introduce microservices.

## Required stack

- Frontend: React, Vite, TypeScript, Tailwind CSS, shadcn/ui conventions, React Router, Lucide, and Axios.
- Backend: Node.js 24, TypeScript, NestJS, Prisma, validated DTOs, and PostgreSQL.
- Active source is `backend-node/`; `backend/` is frozen FastAPI reference, not a runtime dependency. Do not move or overwrite its private environment/storage.
- Do not replace React, NestJS, PostgreSQL, or the REST API architecture without explicit user instruction.

## Working rules

- Inspect existing code and documentation before changing architecture.
- Prefer clear, maintainable university-level code over clever abstractions.
- Use `PascalCase` for React components, `camelCase` for TypeScript values, and `snake_case` for Python modules and values.
- Keep reusable UI in `frontend/src/components`; keep feature mock data separate from API services.
- Keep Nest controllers, contracts, services, and database access in their existing domain modules. Do not grow `main.ts` into a feature module.
- Preserve the frozen Prisma baseline and PostgreSQL checks, partial indexes, generated tsvector and GIN definitions. Future schema changes belong to reviewed Prisma SQL migrations, never `db push` on existing data.
- Adopt existing Alembic 0009 databases only through the documented backup-first, stopped-writer, dry-run/explicit-apply procedure. Never replay the fresh baseline on populated tables.
- Normal Node build, tests, CLI, extraction and fresh deployment must remain Python-independent. Python is allowed only in explicitly selected historical comparison tooling.
- Preserve the private storage boundary; never expose all uploads as a public static folder.
- Generate stored attachment names server-side, keep storage paths out of API schemas, and stream large file operations instead of buffering complete uploads or downloads.
- Apply the same backend visibility policy to preview and download. PDF previews must remain authenticated, inline, and history-free; never place a JWT in a preview URL.
- Record exactly one `DownloadHistory` row for each authorized explicit download after the private object is opened and before transfer begins. Repeated downloads are distinct events, and history queries must remain scoped to the current user.
- Preserve download events when attachments are deleted by keeping the attachment link nullable; never expose stored filenames, storage keys, or internal paths in history responses.
- Capture immutable safe download-time metadata snapshots. History display/search must use snapshots, never newly private current metadata; current history navigation requires approval. Preserve legacy events with unknown snapshots rather than backfilling from current records.
- Allow personal saves only for currently approved resources. Saved rows may survive lifecycle changes, but list/status responses must re-check current approval and never reveal pending, rejected, or archived metadata.
- Record resource views only through the explicit authenticated view operation after access succeeds. Keep view history separate from downloads, self-scoped, and suppress same-user/resource duplicates for 60 seconds.
- Keep global lecturer analytics aggregate and uploader-scoped and administrator analytics aggregate by default. Named student engagement is allowed only in a specific course for its current instructor or an administrator; students never receive classmates' engagement or the administrative roster. Aggregate in PostgreSQL using current active Student enrollments and DISTINCT users for unique counts.
- Treat Subject as a catalog discipline and Course as a term-specific offering. Instructor assignments are Admin-only; a Lecturer creating a course becomes its instructor. Preserve removed enrollments and inactive instructor assignments.
- Apply the shared resource-access policy to every current metadata/content path, saved/status queries, history navigation/search, Q&A, notifications, and analytics. PUBLIC remains the migration default; COURSE requires at least one associated course and current approved-content membership/instructor access, with existing owner/Admin exceptions.
- Treat resource audience changes as material resubmissions. Serialize metadata/attachment edits with resource review decisions and course lifecycle changes. Never rewrite review events or download snapshots.
- Archive courses instead of deleting them. Archived classes are read-only for normal teaching operations; existing members retain approved-content access. Only Admin reactivates. Instructor/enrollment relationships block incompatible global role changes under the shared User row lock.
- Scope COURSE resource discussions to a specific associated course, including shared resources. Use soft moderation and preserve authored posts. In-app notifications are transactional and self-scoped, with generic safe text and currently authorized links. Do not add direct messaging, grades, attendance, or assignments.
- Use APP_TIMEZONE for institutional schedules, explicit in staging/production. Keep one-off overrides within their weekly rule. Join/question limits reuse the process-local limiter; no distributed guarantees.
- Keep secrets out of Git. Update `.env.example` when configuration changes.
- Keep production configuration validation strict while preserving convenient development defaults. CORS must use explicit origins when credentials are enabled.
- Preserve the dependency-free process-local login, registration, and upload limiter unless deployment architecture changes; document that it resets on restart and does not coordinate multiple instances.
- Return `X-Request-ID` and safe security headers, correlate application logs without recording passwords/JWTs/credentials/private contents, and never expose unexpected exception text to clients.
- Keep `/health` as dependency-free liveness and `/ready` as a non-destructive PostgreSQL/private-storage check that reveals no credentials or internal paths.
- Public registration must always create students; role elevation belongs to authorized backend/admin flows.
- Keep all administrator accounts read-only in normal account-management APIs/UI; administrator creation stays CLI-only. Allow only active administrators to manage normal account activation and Student/Lecturer roles. Block lecturer demotion while any resource is owned, including archived resources, and share the User row lock with resource creation so ownership cannot be orphaned by concurrent changes.
- Reload current database active state and role on protected requests; inactive accounts must lose access even with old JWTs. Deactivation preserves resources and history and does not silently change publication state.
- Protect backend actions with shared Nest authentication/role guards and current database authority; frontend route guards are only a UX layer.
- Hash passwords with the shared Argon2 security helper and never expose password hashes or complete tokens.
- Keep new password registration unverified and Student-only. Verification and Google claims cannot elevate roles; legacy accounts migrate verified without changing roles.
- Require an owned, current PostgreSQL UserSession on protected requests. JWT roles are not authoritative. Deactivation/reset revoke all sessions; reactivation never restores revoked sessions.
- Keep access JWTs memory-only in the frontend and refresh secrets only in host-only HttpOnly cookies. Store only purpose-bound token digests in PostgreSQL; rotate refresh credentials and revoke the session on replay.
- Keep cookie refresh/logout and Google initiation behind exact trusted-Origin checks, bounded absolute lifetimes and Secure/SameSite settings. Never place JWTs, reset tokens or provider secrets in ordinary query parameters or logs.
- Use maintained Google authorization-code OIDC verification with state, nonce and PKCE. Never auto-link matching emails; linking requires current account/session proof plus provider proof. Unlink only with a retained password sign-in method.
- Keep the development email outbox private, Git-ignored and HTTP-inaccessible, and forbid it in staging/production. Do not log its links. Production email requires a separately implemented provider.
- Preserve lecturer request history and finalized decisions; approval is Admin-only and shares existing User-lock/course/resource role-safety checks. Never auto-assign instructors on promotion.
- Keep account notifications transactional and generic. Log exception types/stack locations without secret-bearing exception messages, and redact OAuth callback queries before access logging.
- Keep public resource queries approved-only in the backend; never rely on frontend filtering for catalog privacy.
- Derive resource uploader and review state server-side. Lecturer inputs must never control ownership, approval metadata, or status.
- Treat attachment additions and deletions as material changes that return approved/rejected resources to pending and clear prior review metadata.
- Treat `ResourceReview` rows as immutable audit records. Metadata and attachment resubmission may clear current `Resource` review fields, but must never rewrite or delete decision history.
- Treat API resource deletion as archival. Do not physically delete learning resources or restore archived lecturer content without a documented lifecycle change.
- Keep Phase 3 metadata independent from `ResourceFile`; do not invent file attributes before the secure file workflow exists.
- Add dependencies only when they have a clear purpose.
- Do not silently remove working behavior or overwrite unrelated user changes.
- Run relevant build, lint, import, migration, and test checks after changes.
- Update documentation when routes, setup, data models, or architecture change.

## Phase 12 learning safeguards

- Native MP4 requests use only a short-lived, path-scoped HttpOnly media credential bound to the current PostgreSQL session/user/resource/file. Recheck current account/session and shared resource access on every range request. Never put normal access/refresh credentials in a media URL or expose private storage publicly.
- Playback/ranges never create downloads or view events. Progress is self-scoped; max position is monotonic and completion is only an engagement hint, not attendance. Count DISTINCT current active Student enrollments in course video aggregates.
- Index PDF/DOCX/PPTX text only through bounded isolated extraction. Never execute document instructions, follow external parts, run OCR/transcription, recursively extract ZIPs, or let extraction failure undo a valid upload. Keep derived text private and delete it with its file.
- Assistant authorization belongs in SQL before ranked/limited retrieval and before provider invocation. Always require current approval, including for owner/Admin assistant text. Lecturer retrieval stays within owned resources and taught classes. Course discussions retain their specific course scope.
- Keep deterministic schedule/activity/recommendation/aggregate answers independent of AI. Providers have no SQL/tools/write actions. Send only bounded authorized excerpts, never account tokens, join codes, rosters, named engagement, or historical conversations. Uploaded text is untrusted data, not authority.
- Source IDs/locators/links come from server-authorized metadata, not the model. Render model output as escaped plain text. Retain at most twenty self-scoped answer snapshots; disable inaccessible current links without refreshing private metadata, and never replay historical context to a provider.

## Design direction

Maintain a modern, clean, premium academic product: generous spacing, strong typography, restrained color, subtle borders and shadows, accessible focus states, responsive layouts, and Lucide icons. Preserve light, dark, and system themes through semantic CSS tokens. Avoid Bootstrap-like styling, neon effects, excessive gradients, emoji icons, and decorative clutter.
