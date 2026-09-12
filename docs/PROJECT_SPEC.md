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
- Manage categories and subjects; list/search/filter users and inspect safe account details
- Activate/deactivate normal accounts and change Student/Lecturer roles subject to ownership safeguards
- View administrator accounts read-only; administrator creation remains CLI-controlled
- Archive resources and monitor aggregate download/activity statistics, not other users' personal history
- Review useful platform statistics

## Implemented features

- Public landing page and authenticated application shell
- Registration, login, JWT sessions, password hashing, and role authorization
- Category and subject management
- Resource metadata CRUD and multi-file support
- Private local file storage behind a replaceable storage interface
- Administrator approval queue
- Student library search, filters, previews, and authorized downloads
- Download history, favorites, activity records, and useful statistics
- Responsive light, dark, and system themes

Production pages use the versioned API and PostgreSQL records. Mock data exists only in isolated test fixtures.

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

Only approved resources appear in the library. Anonymous discovery is PUBLIC-only; authenticated discovery additionally includes eligible COURSE resources. Metadata edits, audience changes, and attachment additions/deletions are material changes: an approved or rejected resource returns to pending and its current approval/rejection fields are cleared. Every earlier decision remains in immutable `ResourceReview` history. Approval requires at least one attachment; rejection requires meaningful administrator feedback.

## Major entities

- **User:** identity, role, active state, and ownership/audit relationships
- **Category:** broad material classification such as Lecture Notes or Lab Materials
- **Subject:** catalog discipline, including a unique code; not a term-specific class
- **Resource:** title, description, uploader, classification, moderation state, and review information
- **ResourceFile:** private storage metadata for one file attached to a resource
- **ResourceReview:** immutable administrator decision, reason, reviewer, and decision time for a resource
- **DownloadHistory:** immutable personal transfer event connecting a user, resource, optional attachment, download time, and safe download-time metadata snapshots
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

Phase 9 closes software-compliance gaps with snapshot-based download history, administrator account management, frontend automated tests, streaming-boundary regressions, and repeatable isolated PostgreSQL release/timing tools. History search uses historical title/filename snapshots only. Current download-history resource/file summaries and navigation require current approval, even for privileged viewers; legacy events remain with explicitly unknown historical metadata. View history retains its existing current-viewer authorization and saved resources remain approved-only.

Account management supports paginated name/email search, role/active filters, newest/name sorting, safe details, activation/deactivation, and Student/Lecturer changes only. All administrators are read-only, including self; there is no API account creation, deletion, or administrator promotion. Lecturer demotion returns `409` while any owned resource exists, including archived resources; ownership is never silently transferred. Deactivation preserves histories/resources and their publication state, but subsequent login and protected requests reject the account even with an existing JWT. Reactivation restores access according to normal token validity. Current database roles, not JWT role claims, govern authorization.

The frontend retains route-level lazy loading, a crash boundary, explicit access-denied page, keyboard-contained mobile navigation, skip link, form-error associations, and consistent loading/error/retry behavior. Vitest/Testing Library tests complement backend and real PostgreSQL tests; manual browser/device release verification remains necessary. The project remains intentionally limited to local private storage, PDF-only inline preview, authorized download for other supported formats, and a single application instance; cloud storage, antivirus, video streaming, conversion, email/push delivery, password recovery, social login, AI, social comments, ratings, and direct messaging are not implemented. Phase 10 adds in-app notifications and educational resource Q&A.

## Phase 10 — Course-centered teaching workflows

The application now distinguishes catalog Subjects, Academic Terms, and term-specific Course offerings (labelled Classes in the UI). Multiple Lecturers can teach one class; only Admin changes instructor assignments. Lecturer-created courses automatically assign their creator without changing any global role.

Students join through authenticated codes or direct instructor/Admin enrollment. Open-with-code creates active enrollment; approval-required creates a pending request; closed disables self-enrollment. Pending students see their request state but not the class workspace. Removed enrollments persist, revoke current private access, and can later be activated again. Students never receive the administrative roster or classmates' engagement.

Class hubs contain approved class resources, upcoming schedules and overrides, announcements, and resource Q&A. Instructors/Admin additionally manage roster requests, direct enrollment, settings, and class engagement. Admin has paginated/filterable course management and term management. Student/Lecturer dashboards surface live class information and upcoming sessions; instructors receive unanswered-question attention; in-app notifications provide safe current links.

Resource approval and visibility are independent. PUBLIC preserves earlier behavior; COURSE requires one or more class associations and current authorized membership/instructor access. Owner/Admin lifecycle exceptions remain. Changing audience or class associations requires re-review and does not rewrite immutable decision or download records. Shared resources avoid file duplication, while discussions remain separated by their explicit class context. Public resource discussion has no class context.

Schedules are institutional-timezone weekly rules within their term; dated overrides change or cancel actual occurrences. Announcements can be pinned/archived. Questions support replies, author edits, resolution/reopening, pinning, and soft moderation. Authored records survive membership removal. Notifications are transactional, recipient-scoped, generic safe messages; inaccessible targets become unavailable.

Instructor/Admin class analytics distinguish total events from unique active students. Named seen/not-seen and downloaded/not-downloaded reports are limited to that class and use current active enrollment. Shared-resource activity is historical activity by the current cohort, not proof the event originated inside this course. No grades, attendance, assignments, exams, direct messaging, or full LMS features are introduced.

Courses are archived rather than deleted. Existing eligible users retain historical approved-content access; joining, teaching writes, and normal content additions are blocked until an Admin reactivates the course. Referenced academic terms and previous enrollments/instructor assignments remain historical.

All protections are backend-enforced, including direct API requests, private file previews/downloads, library/search, saves, current history metadata/navigation, questions, notifications, and analytics. Existing registration, account-management, authentication, private storage, review audit, snapshot, limiter, and readiness guarantees remain required. Automated acceptance is not a substitute for the unchecked manual release checklist.
