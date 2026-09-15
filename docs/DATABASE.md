# Database Design

## Current ownership — Phase 13 Prisma

The active Node backend uses Prisma 7 with PostgreSQL. `backend-node/prisma/schema.prisma` contains **31 models**: thirty application tables and the retained historical `alembic_version` table. Prisma deployment/adoption adds its own `_prisma_migrations` ledger, making **32 public tables** including both ledgers. It does not add a new product table or rename historical columns.

The immutable SQL baseline `20260913000000_phase12_baseline` was captured from the real Alembic 0009 schema. SQL, rather than an ORM approximation, preserves enum values, defaults, sequences, FK actions, check constraints, partial uniqueness and generated tsvector/GIN search. In particular, a user has many lifetime Lecturer requests; only pending requests have a partial unique index. Prisma's inverse relation must remain an array.

Fresh databases use `npm run db:deploy` entirely from Node tooling. Populated 0009 databases use [manual adoption](PHASE13_DATABASE_ADOPTION.md), never replayed CREATE TABLE statements. Dry-run checks drift; acknowledged apply records the baseline and verifies all-row hashes, sequence state and physical object identities without rewriting application data. No normal database was adopted during development. Future schema changes belong to reviewed Prisma migrations; retained Alembic files are reference only.

Application connections explicitly use UTC session time; `APP_TIMEZONE` controls institutional schedules separately. PostgreSQL retains existing timestamp precision/data. JavaScript JSON timestamp serialization uses milliseconds; adoption never truncates stored historical values. See [verification evidence](PHASE13_REPORT.md).

## Historical schema introduction — Phase 12

`20260913_0009_learning_experience.py` follows `20260912_0008`. There are **30 mapped tables**. Revisions 0001–0008 are unchanged. New frozen DDL creates only additive learning tables; resources, reviews, users, courses, sessions, enrollments and histories are never rewritten. Earlier head/table counts below are historical.

| Table | Fields and constraints |
| --- | --- |
| `media_progress` | Unique `(user_id, resource_file_id)`; first_started_at, last/max position, optional duration, last_watched_at, completed_at, created/updated timestamps. Application rejects nonfinite values and bounds positions to 24 hours; SQL nonnegative/max constraints. Atomic upsert preserves first start and max/completion. User/file FKs cascade; course removal preserves progress. File deletion removes progress, not historical downloads. |
| `resource_knowledge_documents` | One per file; pending/ready/failed/not_supported, extractor version/time, safe error summary, SHA-256 content hash, character/chunk counts. File FK cascades. Hash/internal fields are not public API data. |
| `resource_knowledge_chunks` | Document FK cascade; unique `(knowledge_document_id, chunk_index)`; bounded text, safe locator, timestamp, generated stored `to_tsvector('simple', text)` with GIN search index. |
| `assistant_exchanges` | User FK cascade, question (2,000 chars), bounded response JSONB snapshot, creation timestamp, user/time index. User-row lock serializes retention to newest twenty. No sharing or Admin conversation browser. |

Chunks are private derived data, not public metadata. No embeddings/vector service. Ranked PostgreSQL retrieval combines current approval, audience, membership, role and optional scope in SQL before LIMIT/provider use. Indexes may remain physically present while a resource is pending/rejected/archived but are never eligible for assistant retrieval. File deletion cascades indexes; reindex replaces chunks under the Resource lock. Historic answer JSON is already-delivered content: listing disables inaccessible links and never refreshes newly private metadata. Generation never replays saved answers.

The disposable validator snapshots every column in all **26 pre-Phase-12 tables**, compares exact rows through upgrade and safe 0009→0008→0009 roundtrip, checks Alembic drift and verifies progress downgrade refusal. Downgrade also refuses while saved assistant answers exist. Otherwise derived indexes can be discarded/rebuilt. Never delete live history to force downgrade; use a reviewed backup/recovery plan. Migration does not parse/backfill old attachments; owner/Admin indexing is explicit after upgrade.

EduVault uses PostgreSQL through Prisma. The design keeps resource metadata separate from stored file metadata so one learning resource can contain multiple files. The Alembic validator and downgrade notes above describe frozen historical reference tooling, not the active migration workflow.

All persisted timestamps use PostgreSQL timezone-aware values. Application code should treat them as UTC and convert only for display.

## Entity relationships

```mermaid
erDiagram
    USER ||--o{ RESOURCE : uploads
    USER |o--o{ RESOURCE : approves
    CATEGORY ||--o{ RESOURCE : classifies
    SUBJECT ||--o{ RESOURCE : belongs_to
    RESOURCE ||--o{ RESOURCE_FILE : contains
    USER ||--o{ RESOURCE_REVIEW : records
    RESOURCE ||--o{ RESOURCE_REVIEW : audited_by
    USER ||--o{ DOWNLOAD_HISTORY : creates
    RESOURCE ||--o{ DOWNLOAD_HISTORY : records
    RESOURCE_FILE |o--o{ DOWNLOAD_HISTORY : transferred_as
    USER ||--o{ SAVED_RESOURCE : bookmarks
    RESOURCE ||--o{ SAVED_RESOURCE : saved_as
    USER ||--o{ RESOURCE_VIEW_HISTORY : views
    RESOURCE ||--o{ RESOURCE_VIEW_HISTORY : viewed_as

    USER {
        int id PK
        string full_name
        string email UK
        string hashed_password
        enum role
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    CATEGORY {
        int id PK
        string name UK
        string slug UK
        text description
        datetime created_at
    }

    SUBJECT {
        int id PK
        string name
        string code UK
        text description
        datetime created_at
    }

    RESOURCE {
        int id PK
        string title
        text description
        int uploader_id FK
        int category_id FK
        int subject_id FK
        enum status
        int approved_by FK
        datetime approved_at
        text rejection_reason
        datetime created_at
        datetime updated_at
    }

    RESOURCE_FILE {
        int id PK
        int resource_id FK
        string original_filename
        string stored_filename UK
        string storage_path
        string mime_type
        string extension
        bigint file_size
        datetime created_at
    }

    RESOURCE_REVIEW {
        int id PK
        int resource_id FK
        int reviewer_id FK
        enum decision
        text reason
        datetime created_at
    }

    DOWNLOAD_HISTORY {
        int id PK
        int user_id FK
        int resource_id FK
        int resource_file_id FK
        datetime downloaded_at
    }

    SAVED_RESOURCE {
        int id PK
        int user_id FK
        int resource_id FK
        datetime created_at
    }

    RESOURCE_VIEW_HISTORY {
        int id PK
        int user_id FK
        int resource_id FK
        datetime viewed_at
    }
```

## Entities in plain English

### User

Stores account identity and the `student`, `lecturer`, or `admin` role. Passwords will only be stored as strong hashes. A user can upload resources, approve resources when authorized, and have many download records. Email is unique and indexed.

Phase 2 stores Argon2 hashes in `hashed_password` and uses the existing role enum. Public registration always writes `student`; administrator creation remains an explicit interactive backend bootstrap operation. Phase 9 adds administrator-authorized Student/Lecturer role changes and normal-account activation using existing columns. All administrator accounts are read-only through account-management APIs. Phase 11 extends User with verification/security timestamps, nullable Google-only password hashes and the separate identity tables documented below.

Phase 3 also provides an interactive lecturer bootstrap command for development and demonstrations. It uses the same Argon2 security service and is never exposed as a public registration endpoint.

### Category

Describes a resource format or teaching purpose such as Lecture Notes, Slides, Assignments, References, or Lab Materials. Both name and URL-friendly slug are unique.

### Subject

Represents an academic subject/catalog discipline, distinct from the term-specific Course offering. The short subject code is unique and indexed so it can be used for lookup and filtering.

### Resource

Stores academic metadata and workflow state. The uploader, category, and subject are required. The approving administrator, approval time, and rejection reason are optional because a new resource starts as `pending`.

The `resource_status` PostgreSQL enum allows `pending`, `approved`, `rejected`, and `archived`. A combined status/creation-time index prepares common review and library queries.

Phase 3 applies these lifecycle rules in the service layer:

- new lecturer/administrator metadata starts as `pending`;
- editing `pending` metadata keeps it pending;
- editing `rejected` metadata returns it to pending and clears rejection feedback;
- materially editing `approved` metadata returns it to pending and clears prior approval metadata;
- `DELETE /api/v1/resources/{id}` archives the row instead of physically deleting it;
- lecturers cannot edit or restore archived resources.

### ResourceFile

Stores one attachment's metadata separately from the learning resource, allowing many files per resource. It records a normalized human-facing original filename, a UUID-based internal stored filename, a private relative storage key, canonical MIME type, lowercase extension, raw byte size, and creation time. `file_size` cannot be negative.

Phase 4 never returns `stored_filename` or `storage_path` in API schemas. Uploads are staged and validated before their record is committed; a failed commit removes the newly stored object. Deletion first moves the physical file into private quarantine, commits removal of the row and resource lifecycle update, restores the file if that commit fails, and removes the quarantined copy after success. A missing object produces a controlled API error rather than leaking filesystem details.

### ResourceReview

Stores one permanent administrator decision for a resource. `decision` uses the PostgreSQL `review_decision` enum (`approved`, `rejected`); a rejection stores its normalized reason, while an approval stores no reason. The reviewer and creation time are assigned by the backend.

The table is append-only in the application: there are no update or delete repository operations. A decision insert and the related `Resource` status/approval-field update share one transaction. Review history is indexed by resource and creation time and remains intact when a reviewed resource is edited, resubmitted, or has its attachments changed.

### DownloadHistory

Records one successful authorized explicit transfer initiation, including the user, resource, requested attachment, and server-assigned time. Previewing a PDF does not create a row. Repeated downloads create repeated rows.

`resource_file_id` is nullable for backward compatibility and uses `ON DELETE SET NULL`. Deleting an attachment preserves its event and historical snapshot; current file metadata becomes unavailable. Archival also preserves history. Physical deletion of the related user or resource remains a controlled cascading maintenance behavior, not a normal account/resource API operation.

Revision `20260911_0006` adds seven nullable historical columns to `download_history` (the relationship diagram above shows keys only for this entity):

| Column | PostgreSQL type | Download-time value |
| --- | --- | --- |
| `resource_title_snapshot` | varchar(220) | Authorized resource title |
| `category_name_snapshot` | varchar(100) | Category display name |
| `subject_name_snapshot` | varchar(150) | Subject display name |
| `subject_code_snapshot` | varchar(30) | Subject code |
| `original_filename_snapshot` | varchar(255) | Human-facing filename, never a storage key |
| `extension_snapshot` | varchar(30) | Validated extension |
| `file_size_snapshot` | bigint | Attachment size in bytes |

New downloads populate these fields after authorization/object open and before transfer begins. Application code does not rewrite snapshots. Legacy rows retain null values: current records cannot safely reconstruct what was historically visible, so migration performs no backfill. History search matches only snapshot title/filename. Live resource/file summaries require current approval; pending/rejected/archived summaries are null for every history viewer. Re-approval restores navigation without changing the historical text. Descriptions, storage paths, and stored filenames are never snapshots or history response fields.

### SavedResource

Stores a persistent personal bookmark with a unique constraint on `(user_id, resource_id)`. Duplicate saves return a controlled conflict. The row remains when an approved resource becomes pending, rejected, or archived, but all normal saved-list and saved-status queries join the current `Resource` and require `approved`; private metadata is therefore never returned through the bookmark relationship. Re-approval makes the same saved row visible again. Future controlled physical user/resource deletion cascades the relationship.

### ResourceViewHistory

Stores an authenticated successful Resource Detail view independently from `DownloadHistory`. Application logic queries the latest same-user/same-resource event and suppresses another insert during the following 60 seconds. Indexed user/time, resource/time, and user/resource/time paths support personal history, monthly aggregates, ranking, and suppression checks.

Archival is a status transition and does not remove view rows. Personal view-history responses retain the timestamp but set the resource summary to null whenever the current user can no longer access that resource. Physical user/resource deletion remains a future controlled cascade, consistent with existing download-history ownership.

## Query and index review

Phase 8 reviewed actual list, review, history, and analytics query shapes rather than adding broad speculative indexes. Existing indexes already cover unique email lookup, category/subject references, resource ownership/status/filter columns, resource-file lookup, immutable review timelines, user download history, saved-resource uniqueness/order, view suppression, and user/resource view ordering.

Revision `20260819_0005` adds only three measured query-path indexes:

- `resources(status, updated_at)` for the pending review queue's status filter and latest-submission ordering;
- `resources(uploader_id, created_at)` for lecturer-owned listings and common ownership/recency access;
- `download_history(downloaded_at)` for UTC month-boundary aggregate scans.

Analytics continues to use SQL `COUNT`, filtered aggregates, `GROUP BY`, and limited top-five queries. Phase 8 combines total/month counts for each event table into a single conditional-aggregate query, reducing repeated round trips without introducing a cache or loading histories into Python. PostgreSQL may still choose another plan for very small tables, which is expected.

## Deletion and moderation rules

- Users, categories, and subjects referenced by a resource use restrictive or nullable relationships so academic ownership is not silently lost.
- Administrator account updates never delete users. Lecturer demotion is blocked while any resource is owned, including archived resources. Resource creation and role changes lock the same User row; creation rechecks the active database role under that lock. Deactivation preserves ownership, events, and approved publication state.
- Phase 3 category/subject deletion first checks for resource references and returns a conflict instead of relying on a raw foreign-key error.
- Phase 3 never physically deletes a resource. The model's physical cascade behavior remains available only for future controlled maintenance because API deletion is safe archival.
- Phase 4 attachment deletion physically removes the `ResourceFile` row and its private object; it never physically deletes the parent `Resource`.
- Phase 6 attachment deletion sets matching `DownloadHistory.resource_file_id` values to null; it never removes those transfer events.
- Phase 7 resource lifecycle changes preserve saved and view rows while current-visibility joins prevent private metadata leakage.
- Adding or deleting an attachment resets approved/rejected resources to `pending` and clears `approved_by`, `approved_at`, and `rejection_reason`.
- Metadata and attachment resets clear only the resource's current review summary; they never rewrite or remove `ResourceReview` audit rows.
- A row-level lock on the pending resource serializes decisions so a concurrent stale reviewer cannot create a second decision for the same submission state.
- Deleting an approving administrator keeps the resource and sets `approved_by` to null.
- Resource status and role values are PostgreSQL enums for a small, stable domain vocabulary.

## Migration workflow

The current schema head is `20260912_0008` (see Phase 11 below). Revision `20260819_0004` creates `saved_resources` plus `resource_view_history`; revision `20260819_0005_hardening_indexes.py` adds the three reviewed performance indexes above. Revision `20260911_0006_download_snapshots.py` adds nullable snapshots without backfilling. Revisions `0001`–`0006` remain untouched by Phase 10. A downgrade to `0005` drops snapshot columns and their values, but preserves event rows; upgrading again leaves those historical values unknown. Back up before any downgrade. From `backend`:

```powershell
python -m alembic upgrade head
python -m alembic current
python -m alembic check
```

PostgreSQL is the required database. SQLite is not used as a silent development substitute.

## Phase 10 schema and preservation

Revision `20260912_0007_course_teaching.py` follows `20260911_0006`. It adds a checked, non-null `resources.visibility` column with server default `public`, plus eleven tables. Its PostgreSQL DDL is literal and self-contained rather than importing changing application models.

| Table / model | Purpose and important constraints |
| --- | --- |
| `academic_terms` / AcademicTerm | Unique normalized code; name, start/end dates, active flag, timestamps; start strictly before end. Referenced terms remain historical; API does not delete them or change their dates. |
| `courses` / Course | Subject and term FKs; normalized code/section unique together within term; title/description, creator, unique join code, active/archived status, enrollment mode, timestamps. Subject/term are fixed after creation. |
| `course_instructors` / CourseInstructor | Unique course/user pair, active flag, timestamps. Removal deactivates rather than deletes. Only active Lecturer accounts can be assigned. |
| `course_enrollments` / CourseEnrollment | Unique course/user pair, pending/active/removed state and timestamps. Re-enrollment reuses the row. Account/enrollment changes do not delete engagement events. |
| `resource_courses` / ResourceCourse | Composite resource/course association; shares one resource and its private files across classes. COURSE requires at least one association at the service boundary. |
| `course_schedules` / CourseSchedule | Course FK, weekday 0–6, local start/end times, location, effective dates, active flag. Service bounds dates to the term. |
| `course_schedule_overrides` / CourseScheduleOverride | Unique schedule/date pair; changed/cancelled status, nullable replacement times/location and note. Service requires a real occurrence inside the weekly rule. |
| `course_announcements` / CourseAnnouncement | Course/author, title/body, pin and archive flags, timestamps. Normal API deletion archives. |
| `resource_questions` / ResourceQuestion | Resource, nullable course context, author, title/body, open/resolved state, pin/hidden flags, timestamps. |
| `resource_question_replies` / ResourceQuestionReply | Question/author, body, hidden flag, timestamps. Soft deletion preserves authorship and history. |
| `notifications` / Notification | Recipient, event type, optional course/resource/question references, read time and creation time. Safe message text is generated from event type, not copied private content. |

Foreign keys retain relational integrity; membership/assignment uniqueness and lookup indexes support authorization. The migration's exact constraints/indexes are authoritative. No private storage keys or paths are added to client schemas. Original review events and download snapshots are never rewritten.

### Safe migration and rollback

Upgrade leaves every existing resource PUBLIC, preserving previous approval state and access semantics. The disposable validator snapshots and compares all existing rows in users, categories, subjects, resources, resource_files, resource_reviews, saved_resources, resource_view_history, and download_history across 0006→0007 and a latest-revision round trip. This includes populated download snapshots and safe unknown legacy snapshots, attachment metadata, and immutable review events.

Downgrade refuses while any COURSE resource exists: removing audience enforcement must not silently publish private content. When allowed, downgrade drops the eleven new tables and visibility column, losing Phase 10 records. It does not delete pre-existing Phase 1–9 rows. Always back up PostgreSQL and matching private storage before a real downgrade; the validator uses only a newly created disposable database. Revisions 0001–0006 are unchanged.

### Transaction and authorization boundaries

Resource metadata/attachment edits and review decisions lock the Resource row. Audience changes also lock associated courses in stable order and require current instructor authority for Lecturer changes. Course teaching mutations lock the course and reject archived state. Membership/instructor changes and incompatible global role changes share User row locks; resource ownership's existing role-change protection remains intact.

PUBLIC/COURSE current access is implemented once in `services/resource_access.py`, with SQL predicates for filtering and scalar checks for individual resources. Current authorization is applied before count/pagination wherever private metadata is returned. Archived courses allow existing approved-content reads, not normal teaching writes. Historical download snapshots remain safe immutable event facts; current links separately require current access.

### Time and engagement definitions

Schedules store institutional local wall time, interpreted with `APP_TIMEZONE`; returned sessions include offset-aware timestamps and the IANA timezone. Nonexistent DST occurrences are skipped; ambiguous occurrences use fold 0. Overrides cannot create sessions outside the weekly rule. Event timestamps remain UTC; monthly analytics use the UTC month boundary.

Course metrics use currently active Student accounts with active enrollment and current approved COURSE associations. SQL aggregates event totals separately from DISTINCT user counts. Per-resource not-seen/not-downloaded equals current eligible enrollment minus the corresponding unique users. Removed/inactive students leave the denominator without deleting events; re-enrollment can bring their prior activity back into the current-cohort report. A resource shared between classes can contribute to each class: no originating-course or historical-membership snapshot is inferred. Global lecturer metrics remain aggregate/uploader-scoped; named course metrics are instructor/Admin-only.

## Phase 11 — Account identity and sessions

Head `20260912_0008_account_identity.py` follows `20260912_0007`. Its literal PostgreSQL DDL does not import evolving application models. No revisions 0001–0007 were edited. There are now 26 mapped tables.

User adds nullable timezone-aware `email_verified_at`, `last_login_at`, `password_changed_at`. `hashed_password` becomes nullable only for Google-only accounts; no dummy password is invented. Existing rows were marked verified once during the original upgrade, preserving hashes, roles, active states, IDs, timestamps and all prior related rows. The active Node registration path now populates `email_verified_at` for compatibility, but login and protected access do not use this column as an authorization gate. Historical null accounts remain usable subject to the normal password, active-account and session rules. CLI-created Admin/Lecturer accounts and validated new Google Students also populate it.

| Table | Data and constraints |
| --- | --- |
| user_sessions | UUID string PK; user FK; created/last-seen/expires/revoked timestamps; coarse device label; password/google method; remember flag. User/expiry index supports bounded active listing. Session ID identifies a session but is not a bearer credential. |
| refresh_credentials | SHA-256 purpose-bound digest PK, session FK with cascade, created and used timestamps. Retaining consumed digests until session expiry supports strict replay detection; no raw refresh secrets. |
| account_tokens | Digest PK; user FK; legacy checked verification/reset purpose; issuance-email binding; created/expires/consumed timestamps. Active issuance is reset-only; obsolete verification rows may remain for compatibility/retention. User/purpose and expiry indexes. No raw one-time secret. |
| external_identities | User FK, checked google provider, stable subject, created/updated timestamps. Unique provider/subject and user/provider. No Google tokens or profile-driven roles. |
| oauth_attempts | State digest PK, optional initiating user/session FKs, expiry and consumption timestamps. Raw nonce/state/PKCE verifier reside only in short-lived encrypted HttpOnly browser flow context. |
| lecturer_access_requests | User/reviewer FKs (restrict), reason, optional department/staff identifier, checked pending/approved/rejected/cancelled status, review reason/time, created/updated timestamps. Partial unique pending-per-user index; status/created and user indexes. Review decisions are finalized once, retained, and never silently overwritten. |

All security mutations acquire the shared User row lock before locking session/token/request rows. Rotation rechecks a locked credential after acquiring that lock, consumes it, inserts its replacement, and updates last-seen in one transaction. Replay revokes the session in a committed transaction before returning 401. Reset hashes the new password, consumes outstanding account tokens, revokes all sessions and inserts its notification atomically. Google link uniqueness and notification share one commit; linking rechecks its initiating session after provider validation. Google login rechecks the identity under the same User lock used by unlink. Lecturer approval and direct Admin promotion share course/resource safety checks under the User lock.

Existing stateless JWTs have no session ID and are rejected after upgrade. Deactivation revokes all current sessions/account tokens; reactivation never resurrects them. Existing course enrollment/instructor rows, owned resources, review audit events, private file metadata and immutable download snapshots are unchanged.

The disposable validator compares all 20 pre-Phase-11 tables/columns across upgrade and safe downgrade/re-upgrade (including composite-key association tables), verifies existing users are verified and roles retained, and checks schema drift. Downgrade refuses if any unverified/Google-only account or session row exists. A permitted downgrade loses Phase 11 identity/request/token records: use only a reviewed backup/recovery plan, never silently discard live security state.

Expiration is enforced on every use. Optional `python -m app.scripts.purge_identity_tokens` reports eligible counts; `--apply` removes only security rows expired for at least seven days and cascaded refresh digests. It never deletes active sessions, users, identity links, lecturer requests, notifications, resources or history. Development mail is private filesystem output, not a database table or public resource; raw links must never enter PostgreSQL, ordinary logs, or Git.
