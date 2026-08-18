# EduVault Project Specification

## Problem

University learning materials are often spread across email, chat groups, course portals, and personal drives. Students struggle to locate the latest trusted version, lecturers lack one consistent publishing workflow, and administrators have limited oversight of shared academic files.

## Objective

EduVault will provide a single, searchable, role-aware learning resource library. It will make approved resources easy for students to discover while giving lecturers and administrators a clear upload and review process.

## Target users

### Student

- Search and filter approved resources
- View approved resource and attachment information
- Download authorized materials
- Save approved resources and review separate download/view activity histories

### Lecturer

- Upload files with titles, descriptions, categories, and subjects
- Edit or remove owned resources
- Track pending, approved, rejected, and archived states
- See an administrator's rejection reason

### Administrator

- Review pending uploads and approve or reject them with a reason
- Manage users, roles, categories, and subjects
- Archive resources and monitor download/activity records
- Review useful platform statistics

## Planned features

- Public landing page and authenticated application shell
- Registration, login, JWT sessions, password hashing, and role authorization
- Category and subject management
- Resource metadata CRUD and multi-file support
- Private local file storage behind a replaceable storage interface
- Administrator approval queue
- Student library search, filters, previews, and authorized downloads
- Download history, favorites, activity records, and useful statistics
- Responsive light, dark, and system themes

Phase 1 reference mocks remain isolated for design history. Since Phase 3, the production library, resource details, lecturer workspace, and catalog administration use the versioned API and PostgreSQL records.

## Resource lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending: Lecturer uploads
    Pending --> Approved: Administrator approves
    Pending --> Rejected: Administrator rejects
    Rejected --> Pending: Metadata or attachment changes
    Approved --> Pending: Metadata or attachment changes
    Approved --> Archived: Administrator archives
    Rejected --> Archived: Resource retired
    Archived --> [*]
```

Only approved resources appear in the public/student library. Metadata edits and attachment additions/deletions are material changes: an approved or rejected resource returns to pending and its current approval/rejection fields are cleared. Every earlier decision remains in immutable `ResourceReview` history. Approval requires at least one attachment; rejection requires meaningful administrator feedback.

## Major entities

- **User:** identity, role, active state, and ownership/audit relationships
- **Category:** broad material classification such as Lecture Notes or Lab Materials
- **Subject:** academic course information, including a unique code
- **Resource:** title, description, uploader, classification, moderation state, and review information
- **ResourceFile:** private storage metadata for one file attached to a resource
- **ResourceReview:** immutable administrator decision, reason, reviewer, and decision time for a resource
- **DownloadHistory:** immutable personal transfer event connecting a user, resource, optional attachment, and download time
- **SavedResource:** unique personal bookmark relationship between a user and resource
- **ResourceViewHistory:** authenticated accessible Resource Detail event, separate from downloads

## Architecture

```text
React + Vite + TypeScript
           |
           | REST / JSON at /api/v1
           v
       FastAPI
        /    \
       v      v
PostgreSQL   Private file storage
```

The system is a modular monolith, not a microservice system. FastAPI controls every physical-file download; the local storage directory is never mounted publicly. PostgreSQL stores attachment metadata while generated UUID filenames and bytes remain behind the storage service boundary, allowing a future S3-compatible implementation without changing resource business logic.

Phase 4 accepts PDF, legacy Word/PowerPoint, OOXML Word/PowerPoint, ZIP, and MP4 files. It performs extension, declared-MIME, and structure/signature checks while streaming through temporary storage. Antivirus scanning and video streaming remain outside the current scope.

Phase 5 provides a pending-only administrator queue, complete resource/attachment review, approve and reject actions, permanent decision timelines, and role-scoped dashboard counts. PostgreSQL row locking prevents stale concurrent decisions, and resource-state changes and audit inserts are atomic. Review history remains immutable.

Phase 6 uses the same backend authorization policy for preview and download. PDF previews are authenticated inline streams fetched by Axios and displayed through short-lived browser Blob URLs; credentials never appear in a URL and previewing never creates a history event. An explicit download creates exactly one `DownloadHistory` row after authorization and a successful private-object open, before streaming begins. Users can query only their own searchable, sortable, paginated history. Resource archival retains events, and attachment deletion sets the optional attachment reference to null rather than deleting the event.

Phase 7 adds persistent saved resources and explicit authenticated view events. Saving is restricted to currently approved content; the relationship remains when an edit makes a resource private, but list and status APIs stop returning its metadata until re-approval. A view means an authenticated user successfully opened an accessible Resource Detail page through the explicit view endpoint. Same-user/same-resource events within 60 seconds are suppressed. Personal history is self-scoped, lecturer analytics aggregate only owned resources, and administrator analytics expose global counts and approved top resources without individual student identities. PostgreSQL performs counts, month filtering, grouping, and top-five ranking. React routes load lazily so the initial application shell no longer carries every page.

Phase 8 hardens the completed product without adding a new business module. Login, registration, and upload endpoints have environment-configured process-local sliding-window protection. Each response receives safe correlation and browser security headers; unexpected failures are logged server-side with a request ID and return no internal exception text. JSON application logs cover startup/shutdown, authorization rejection, upload/storage failures, review decisions, readiness failures, and unexpected exceptions without recording passwords, JWTs, credentials, or private contents. `/health` remains a liveness check while `/ready` verifies PostgreSQL and private-storage availability. Production configuration rejects placeholder secrets, wildcard/invalid CORS origins, non-PostgreSQL URLs, and unsafe storage configuration.

The final frontend retains route-level lazy loading and adds a crash boundary, explicit access-denied page, keyboard-contained mobile navigation, skip link, form-error associations, removal of stale phase/demo affordances, and consistent loading/error/retry behavior. The project remains intentionally limited to local private storage, PDF-only inline preview, authorized download for other supported formats, and a single application instance; cloud storage, antivirus, video streaming, conversion, notifications, password recovery, social login, AI, comments, ratings, and messaging are not implemented.
