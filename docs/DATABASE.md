# Database Design

EduVault uses PostgreSQL through SQLAlchemy 2. Alembic owns schema changes. The initial design keeps resource metadata separate from stored file metadata, which allows one learning resource to contain multiple files later.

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

Phase 2 stores Argon2 hashes in `hashed_password` and uses the existing role enum. Public registration always writes `student`; privileged roles are created only through explicit interactive backend bootstrap commands, not public input. Authentication required no schema change, so no Phase 2 migration was added.

Phase 3 also provides an interactive lecturer bootstrap command for development and demonstrations. It uses the same Argon2 security service and is never exposed as a public registration endpoint.

### Category

Describes a resource format or teaching purpose such as Lecture Notes, Slides, Assignments, References, or Lab Materials. Both name and URL-friendly slug are unique.

### Subject

Represents a course or academic subject. The short subject code is unique and indexed so it can be used for lookup and filtering.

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

`resource_file_id` is nullable for backward compatibility and uses `ON DELETE SET NULL`. Deleting an attachment therefore preserves the event and its parent resource context while omitting unavailable file metadata from the API. Archiving a resource is only a status transition and also preserves its history. Physical deletion of the related user or resource remains a controlled cascading maintenance behavior.

### SavedResource

Stores a persistent personal bookmark with a unique constraint on `(user_id, resource_id)`. Duplicate saves return a controlled conflict. The row remains when an approved resource becomes pending, rejected, or archived, but all normal saved-list and saved-status queries join the current `Resource` and require `approved`; private metadata is therefore never returned through the bookmark relationship. Re-approval makes the same saved row visible again. Future controlled physical user/resource deletion cascades the relationship.

### ResourceViewHistory

Stores an authenticated successful Resource Detail view independently from `DownloadHistory`. Application logic queries the latest same-user/same-resource event and suppresses another insert during the following 60 seconds. Indexed user/time, resource/time, and user/resource/time paths support personal history, monthly aggregates, ranking, and suppression checks.

Archival is a status transition and does not remove view rows. Personal view-history responses retain the timestamp but set the resource summary to null whenever the current user can no longer access that resource. Physical user/resource deletion remains a future controlled cascade, consistent with existing download-history ownership.

## Deletion and moderation rules

- Users, categories, and subjects referenced by a resource use restrictive or nullable relationships so academic ownership is not silently lost.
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

The current schema head is `20260819_0004`, added by `backend/migrations/versions/20260819_0004_engagement_analytics.py`. It follows the untouched `0001`–`0003` revisions and creates `saved_resources` plus `resource_view_history`, their ownership/resource foreign keys, uniqueness rule, and query indexes. From `backend`:

```powershell
python -m alembic upgrade head
```

PostgreSQL is the required database. SQLite is not used as a silent development substitute.
