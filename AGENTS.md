# EduVault Agent Guide

## Purpose and architecture

EduVault is a university Digital Learning Resource Management System for students, lecturers, and administrators. Preserve its simple client/server architecture: React frontend → versioned REST/JSON API → FastAPI backend → PostgreSQL and private file storage. Do not introduce microservices.

## Required stack

- Frontend: React, Vite, TypeScript, Tailwind CSS, shadcn/ui conventions, React Router, Lucide, and Axios.
- Backend: Python, FastAPI, SQLAlchemy 2, Pydantic, Alembic, and PostgreSQL.
- Do not replace React, FastAPI, PostgreSQL, or the REST API architecture without explicit user instruction.

## Working rules

- Inspect existing code and documentation before changing architecture.
- Prefer clear, maintainable university-level code over clever abstractions.
- Use `PascalCase` for React components, `camelCase` for TypeScript values, and `snake_case` for Python modules and values.
- Keep reusable UI in `frontend/src/components`; keep feature mock data separate from API services.
- Keep FastAPI routers, schemas, services, repositories, and models in their existing modules. Do not grow `main.py` into a feature module.
- Preserve the private storage boundary; never expose all uploads as a public static folder.
- Generate stored attachment names server-side, keep storage paths out of API schemas, and stream large file operations instead of buffering complete uploads or downloads.
- Apply the same backend visibility policy to preview and download. PDF previews must remain authenticated, inline, and history-free; never place a JWT in a preview URL.
- Record exactly one `DownloadHistory` row for each authorized explicit download after the private object is opened and before transfer begins. Repeated downloads are distinct events, and history queries must remain scoped to the current user.
- Preserve download events when attachments are deleted by keeping the attachment link nullable; never expose stored filenames, storage keys, or internal paths in history responses.
- Capture immutable safe download-time metadata snapshots. History display/search must use snapshots, never newly private current metadata; current history navigation requires approval. Preserve legacy events with unknown snapshots rather than backfilling from current records.
- Allow personal saves only for currently approved resources. Saved rows may survive lifecycle changes, but list/status responses must re-check current approval and never reveal pending, rejected, or archived metadata.
- Record resource views only through the explicit authenticated view operation after access succeeds. Keep view history separate from downloads, self-scoped, and suppress same-user/resource duplicates for 60 seconds.
- Keep lecturer analytics aggregate and uploader-scoped, administrator analytics aggregate by default, and student identities out of lecturer resource-performance responses. Perform counts and rankings in PostgreSQL rather than loading complete histories into application memory.
- Keep secrets out of Git. Update `.env.example` when configuration changes.
- Keep production configuration validation strict while preserving convenient development defaults. CORS must use explicit origins when credentials are enabled.
- Preserve the dependency-free process-local login, registration, and upload limiter unless deployment architecture changes; document that it resets on restart and does not coordinate multiple instances.
- Return `X-Request-ID` and safe security headers, correlate application logs without recording passwords/JWTs/credentials/private contents, and never expose unexpected exception text to clients.
- Keep `/health` as dependency-free liveness and `/ready` as a non-destructive PostgreSQL/private-storage check that reveals no credentials or internal paths.
- Public registration must always create students; role elevation belongs to authorized backend/admin flows.
- Keep all administrator accounts read-only in normal account-management APIs/UI; administrator creation stays CLI-only. Allow only active administrators to manage normal account activation and Student/Lecturer roles. Block lecturer demotion while any resource is owned, including archived resources, and share the User row lock with resource creation so ownership cannot be orphaned by concurrent changes.
- Reload current database active state and role on protected requests; inactive accounts must lose access even with old JWTs. Deactivation preserves resources and history and does not silently change publication state.
- Protect backend actions with `get_current_user` or `require_roles`; frontend route guards are only a UX layer.
- Hash passwords with the shared Argon2 security helper and never expose password hashes or complete tokens.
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

## Design direction

Maintain a modern, clean, premium academic product: generous spacing, strong typography, restrained color, subtle borders and shadows, accessible focus states, responsive layouts, and Lucide icons. Preserve light, dark, and system themes through semantic CSS tokens. Avoid Bootstrap-like styling, neon effects, excessive gradients, emoji icons, and decorative clutter.
