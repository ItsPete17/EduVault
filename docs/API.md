# EduVault API

EduVault exposes REST/JSON under `/api/v1`. Interactive OpenAPI documentation is available at `/docs` while FastAPI is running.

## Authentication and authorization

Login uses the OAuth2 password flow and returns a signed HS256 JWT. Protected requests send:

```http
Authorization: Bearer <access-token>
```

The backend reloads the active user from PostgreSQL for every protected request and uses the database role for authorization. Frontend route guards and hidden buttons are UX only.

- Missing, invalid, expired, inactive-user, or unknown-user credentials return `401`.
- Authenticated users with an insufficient role return `403`.
- Public registration always writes `student`; extra fields such as `role` are rejected.

Every normal HTTP response includes `X-Request-ID`. A caller-provided ID is retained only when it contains 1–64 safe ASCII letters, numbers, dots, underscores, or hyphens; otherwise the API generates a UUID-style value. Application logs use the same ID for correlation. Browser-facing responses also include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Permissions-Policy`. Requests carrying bearer credentials receive `Cache-Control: no-store` responses.

## Common errors

Expected failures use a short `{"detail": "..."}` response. Typical codes are:

- `401 Unauthorized` — authentication failed
- `403 Forbidden` — the authenticated role or owner is not allowed
- `404 Not Found` — the entity does not exist or a private resource is not visible to this viewer
- `409 Conflict` — duplicate catalog data, referenced catalog deletion, or invalid lifecycle action
- `413 Content Too Large` — streamed attachment exceeds `MAX_UPLOAD_SIZE_MB`
- `422 Unprocessable Entity` — request/body/query validation failed
- `429 Too Many Requests` — configured login, registration, or upload limit exceeded; includes `Retry-After`
- `500 Internal Server Error` — a storage, attachment-metadata, or atomic review operation could not complete safely

SQLAlchemy exceptions, password hashes, tokens, filesystem paths, and internal object graphs are never returned. Unexpected failures use `{"detail": "An unexpected server error occurred.", "request_id": "..."}` so a user can report the matching server log without receiving exception text.

## Health and authentication

### `GET /api/v1/health`

Public process health check. It does not require a database connection.

### `GET /api/v1/ready`

Public non-destructive readiness check. It performs `SELECT 1` against PostgreSQL and verifies that the configured private-storage backend is ready. It returns `200` with `status: ready` when both checks pass, or `503` with `status: not_ready` and only `ok`/`unavailable` component states. It never returns credentials or storage paths.

### `POST /api/v1/auth/register`

Creates an active student. Request fields: `full_name`, `email`, and `password`. Email is normalized to lowercase. Response is the public user summary. Duplicate registration uses a generic conflict message rather than confirming that a specific account exists.

### `POST /api/v1/auth/login`

OAuth2 form request (`application/x-www-form-urlencoded`):

```text
username=student%40university.edu&password=secret
```

Returns `access_token`, `token_type`, and `expires_in`. Missing accounts, inactive accounts, and wrong passwords all return `Invalid email or password.` without distinguishing the cause.

Login and registration use independent process-local sliding-window buckets per direct client address. Defaults are 10 requests per 60 seconds and are configurable through `AUTH_RATE_LIMIT_REQUESTS` and `AUTH_RATE_LIMIT_WINDOW_SECONDS`. `RATE_LIMIT_ENABLED=false` is intended only for controlled local/test situations. The limiter resets on restart and does not claim multi-instance coordination.

### `GET /api/v1/auth/me`

Returns the current active user's public fields. Bearer authentication is required.

## Administrator account management

All paths below require an active administrator. Anonymous/inactive callers receive `401`; Students/Lecturers receive `403`. Account IDs do not grant access. There are no account creation/deletion or administrator-promotion endpoints.

### `GET /api/v1/admin/users`

Parameters: `search` (trimmed name/email, maximum 200 characters), `role=student|lecturer|admin`, `is_active=true|false`, `page` (default 1), `size` (default 20, maximum 100; UI requests 12), and `sort=newest|name` (default newest). Wildcards are escaped and ordering is allowlisted. Returns `items`, `page`, `size`, `total`, and `pages`. A page uses a count query plus one paged query with aggregated ownership counts, not one query per user.

Each account contains only `id`, `full_name`, `email`, `role`, `is_active`, `created_at`, `updated_at`, and `owned_resource_count` (including archived resources). No hash, credential, or token fields are returned.

### `GET /api/v1/admin/users/{user_id}`

Returns the same safe account detail or controlled `404`.

### `PATCH /api/v1/admin/users/{user_id}`

Accepts one or both explicitly non-null fields:

```json
{ "role": "lecturer", "is_active": true }
```

Only `student` and `lecturer` are accepted roles, and `is_active` must be a JSON boolean. Empty bodies, null values, extra fields, and `role: admin` return `422`. Returns updated safe account details.

- Any administrator target, including self, is read-only (`409`). New administrator creation remains the interactive backend bootstrap CLI.
- Lecturer-to-Student demotion is blocked (`409`) while any owned resource exists, including archived resources. There is no silent ownership transfer or resource deletion. Resource creation and account updates share a User row lock and creation rechecks current role/active state.
- Normal Students/Lecturers may be activated/deactivated. Their histories/resources remain, and approved resources remain public. Subsequent protected requests reload active state and database role; old JWT role claims cannot bypass changes.
- Inactive login uses the same generic credential failure as a wrong password. An existing JWT gets `401` while its account is inactive. The frontend clears stale authentication and displays a sign-in notice. Reactivation restores normal validity checks; an unexpired old token is not permanently revoked.

## Categories

Category reads are public because the library uses them as filters. All writes require `admin`.

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| `GET` | `/categories` | Public | Alphabetical category list |
| `POST` | `/categories` | Admin | Create; derives slug when omitted |
| `GET` | `/categories/{id}` | Public | Category detail |
| `PATCH` | `/categories/{id}` | Admin | Partial update; name changes re-derive slug unless supplied |
| `DELETE` | `/categories/{id}` | Admin | Physical delete only when no resource references it |

Create example:

```json
{
  "name": "Lecture Notes",
  "description": "Structured notes and course handouts."
}
```

Response fields: `id`, `name`, `slug`, `description`, and `created_at`.

Names are compacted and compared case-insensitively. Slugs contain lowercase letters, digits, and single hyphens. Duplicate name/slug requests return `409`. Deleting an in-use category returns `409` with a user-facing message.

## Subjects

Subject reads are public. All writes require `admin`.

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| `GET` | `/subjects` | Public | Alphabetical subject list |
| `POST` | `/subjects` | Admin | Create subject |
| `GET` | `/subjects/{id}` | Public | Subject detail |
| `PATCH` | `/subjects/{id}` | Admin | Partial update |
| `DELETE` | `/subjects/{id}` | Admin | Physical delete only when unused |

Create example:

```json
{
  "name": "Database Systems",
  "code": "DBS301",
  "description": "Relational modeling and database design."
}
```

Codes are trimmed, uppercased, and validated against an allowlisted letter/number/hyphen format. Names and codes are duplicate-checked case-insensitively. Response fields: `id`, `name`, `code`, `description`, and `created_at`.

## Resource metadata

`Resource` metadata remains separate from `ResourceFile` attachments. Metadata must exist before files can be uploaded to its ID.

### `GET /api/v1/resources`

Public approved-only list. This backend query always adds `status = approved`; authentication does not broaden it.

Supported query parameters:

| Parameter | Meaning |
| --- | --- |
| `search` | Case-insensitive title/description search, trimmed, maximum 200 characters |
| `category_id` | Positive category ID |
| `subject_id` | Positive subject ID |
| `page` | 1-based page, default `1` |
| `size` | Page size, default `12`, maximum `100` |
| `sort` | `newest`, `oldest`, `title_asc`, or `title_desc` |

Query construction uses SQLAlchemy expressions and parameter binding. Search escapes `%`, `_`, and backslashes so user input cannot become raw SQL or unintended wildcard syntax. Sort names map to fixed SQLAlchemy columns; arbitrary column input is impossible.

Paginated response:

```json
{
  "items": [
    {
      "id": 7,
      "title": "Database Normalization Guide",
      "description": "Introduction to 1NF, 2NF, and 3NF.",
      "status": "approved",
      "rejection_reason": null,
      "category": { "id": 1, "name": "Lecture Notes", "slug": "lecture-notes" },
      "subject": { "id": 1, "name": "Database Systems", "code": "DBS301" },
      "uploader": { "id": 4, "full_name": "Taylor Lecturer" },
      "created_at": "2026-08-18T10:00:00Z",
      "updated_at": "2026-08-18T10:00:00Z"
    }
  ],
  "page": 1,
  "size": 12,
  "total": 1,
  "pages": 1
}
```

Repository list/detail queries eager-load the uploader, category, and subject with `joinedload` to avoid per-item N+1 queries.

### `GET /api/v1/resources/mine`

Lecturer only. Returns only records whose `uploader_id` equals the authenticated lecturer, including pending, approved, rejected, and archived records.

It supports the public query parameters plus `status=pending|approved|rejected|archived`. This literal route is declared before `/{resource_id}` to avoid routing conflicts.

### `GET /api/v1/resources/manage`

Admin only. Returns all resource metadata and supports the same filters, status, pagination, and sorting. Moderation work should use the dedicated pending queue below.

### `POST /api/v1/resources`

Lecturer or admin. Request:

```json
{
  "title": "Database Normalization Guide",
  "description": "Introduction to 1NF, 2NF, and 3NF.",
  "category_id": 1,
  "subject_id": 1
}
```

The backend always assigns `uploader_id`, `status=pending`, timestamps, and empty review metadata. Extra fields such as `status`, `uploader_id`, `approved_by`, or `approved_at` receive `422`. Missing category/subject references receive `404`.

### `GET /api/v1/resources/{id}`

- Public/Student: approved resources only
- Lecturer: approved resources plus any owned private resource
- Admin: any resource

Unauthorized private records return `404` to avoid revealing their existence. Owner/admin responses include lifecycle status and rejection feedback where present. Password hashes and approval internals are omitted.

### `PATCH /api/v1/resources/{id}`

Lecturer owner or admin. Accepts only `title`, `description`, `category_id`, and `subject_id`. Ownership and protected fields are backend-enforced.

Lifecycle behavior:

- pending edit → pending
- rejected material edit → pending; clears rejection reason
- approved material edit → pending; clears `approved_by` and `approved_at`
- archived lecturer edit → `409`; lecturers cannot restore archived content
- admin may correct archived metadata, but the status remains archived

### `DELETE /api/v1/resources/{id}`

Lecturer owner or admin. Returns `204` and sets `status=archived`; it does not physically delete the row. Archived resources never appear in the public list.

## Review and approval workflow

Review endpoints are backend-authorized. The frontend route guards and hidden actions are convenience only. An administrator decision updates the current `Resource` moderation fields and inserts a new immutable `ResourceReview` row in one database transaction.

### `GET /api/v1/resources/review-queue`

Administrator only. Returns pending resources exclusively. Supported query parameters are `search`, `category_id`, `subject_id`, optional `uploader_id`, `page`, `size`, and allowlisted `sort=newest|oldest|title_asc|title_desc`. Newest/oldest use `updated_at`, which represents the latest submission or material-change time.

Each queue item includes category, subject, uploader, submission timestamps, and `attachment_count`. Attachment counts are produced by one grouped SQL query rather than one query per resource.

### `POST /api/v1/resources/{resource_id}/review`

Administrator only. Request bodies accept only a decision and optional reason:

```json
{ "decision": "approved" }
```

```json
{
  "decision": "rejected",
  "reason": "Please include the worked examples referenced in section three."
}
```

Rules:

- only a currently `pending` resource can be reviewed;
- approval requires at least one `ResourceFile` row;
- rejection requires a whitespace-normalized reason of 10–1000 characters;
- reviewer identity, decision time, ownership, status, and approval metadata are derived server-side;
- approval clears current rejection feedback; rejection clears current approval metadata;
- archived resources cannot be reviewed;
- a PostgreSQL row lock serializes competing decisions, and the stale request receives `409` with `This resource has already been reviewed.`;
- the status update and audit insert commit together or roll back together.

The response is the new audit entry with `id`, `decision`, `reason`, reviewer summary, and `created_at`.

### `GET /api/v1/resources/{resource_id}/reviews`

Administrators may read history for any resource. A lecturer may read history only for a resource they own. Students receive `403`; attempts to view another lecturer's private history return `404`.

Entries are newest first. They are not changed or deleted when metadata or attachment mutations reset approved/rejected content to pending.

### `GET /api/v1/resources/stats`

Returns counts for `pending`, `approved`, `rejected`, `archived`, and `total`. Administrators receive global counts; lecturers receive counts scoped to their own uploads. Students cannot access the endpoint.

## Resource attachments

Physical files live under the configured private `STORAGE_PATH` and are never mounted as static content. Every stored object uses a generated UUID filename under a resource-specific prefix. API responses expose only the original display filename, canonical MIME type, extension, raw byte size, and creation timestamp—not the stored filename or private storage key.

Supported extensions are `pdf`, `doc`, `docx`, `ppt`, `pptx`, `zip`, and `mp4`. The backend checks the final extension, declared MIME type where useful, and the actual signature/container structure. OOXML files must contain their expected Word or PowerPoint structure; ZIP files must be structurally readable; MP4 files must contain an `ftyp` box. Renaming an unrelated file is rejected.

The upload limit comes from `MAX_UPLOAD_SIZE_MB` and defaults to `100`. Uploads are copied in 1 MiB chunks into private staging while their size is counted. Validation failures, oversized uploads, failed promotion, and failed database commits clean their temporary or newly stored files. Antivirus/malware scanning is outside the current project scope.

### `GET /api/v1/resources/file-policy`

Public policy response used by the frontend upload guidance:

```json
{
  "allowed_extensions": ["pdf", "doc", "docx", "ppt", "pptx", "zip", "mp4"],
  "max_upload_size_bytes": 104857600,
  "max_upload_size_mb": 100
}
```

### `POST /api/v1/resources/{resource_id}/files`

Accepts one multipart field named `file`. Repeat the request to add multiple attachments.

| Caller | Access |
| --- | --- |
| Student | Forbidden |
| Lecturer | Own non-archived resources only |
| Admin | Any non-archived resource |

The backend enforces ownership from the authenticated database user; changing the route ID cannot attach a file to another lecturer's resource. A successful response is `201`:

```json
{
  "id": 14,
  "original_filename": "normalization-guide.pdf",
  "mime_type": "application/pdf",
  "extension": "pdf",
  "file_size": 760214,
  "created_at": "2026-08-18T14:10:00Z"
}
```

Adding a file to `pending` keeps it pending. Adding to `approved` or `rejected` returns it to `pending` and clears `approved_by`, `approved_at`, and `rejection_reason`. Archived resources return `409`.

Uploads also use a configurable process-local limit (`UPLOAD_RATE_LIMIT_REQUESTS`, `UPLOAD_RATE_LIMIT_WINDOW_SECONDS`; defaults 30 per 60 seconds per direct client address). Ordinary library, history, saved-resource, and analytics reads are not rate limited.

### `GET /api/v1/resources/{resource_id}/files`

Returns attachment metadata in upload order.

| Resource state | Visibility |
| --- | --- |
| Approved | Public, including anonymous visitors |
| Pending/rejected | Owner lecturer and admin |
| Archived | Owner lecturer and admin |

Private resources return `404` to unrelated callers. Internal storage data is never part of this response.

### `GET /api/v1/resources/{resource_id}/files/{file_id}/download`

Authentication is always required. The server streams the private object directly with a safe `Content-Disposition` based on the original filename, `Content-Length`, and `X-Content-Type-Options: nosniff`; it never redirects to a public filesystem URL.

| Caller | Access |
| --- | --- |
| Anonymous | `401`; approved attachment metadata may still be listed |
| Student | Approved resources only |
| Lecturer | Approved resources plus own pending/rejected resources |
| Admin | Administratively visible resources, including archived records |

Both `file_id` and `resource_id` must match the same row. Mismatches return `404`, preventing cross-resource IDOR. A database row whose physical object is missing returns the controlled `Attachment file is unavailable.` error and logs its internal details server-side.

Phase 6 records exactly one `DownloadHistory` row after authorization and a successful private-object open, before the response stream begins. If persistence fails, the stream is closed and no bytes are transferred. Repeating the request creates another event. Anonymous, forbidden, mismatched, missing-record, and missing-physical-file requests create no event.

### `GET /api/v1/resources/{resource_id}/files/{file_id}/preview`

Authentication is always required. Only PDF attachments are supported. The endpoint uses the same resource-visibility and IDOR policy as download, but returns `Content-Type: application/pdf` and an inline `Content-Disposition` suitable for an embedded viewer. A non-PDF request returns `422`.

The frontend fetches this stream with the authenticated Axios client, creates a temporary browser Blob URL, and revokes it when the preview closes or changes. JWTs are never included in a URL. Previewing does not create a `DownloadHistory` event; the preview dialog's explicit **Download** action uses the standard download endpoint and does create one.

### `DELETE /api/v1/resources/{resource_id}/files/{file_id}`

Lecturer owners and admins may delete attachments from non-archived resources; students cannot. The service moves the object to private quarantine before committing removal of the `ResourceFile` row. A failed database commit restores the original object; a successful commit removes the quarantined copy. Deletion follows the same pending/review-reset behavior as upload and returns `204`.

Typical controlled attachment errors include:

- `File type is not supported.`
- `File exceeds the 100 MB upload limit.` (the number follows configuration)
- `The uploaded content does not match its file type.`
- `You do not have permission to attach files to this resource.`
- `This resource is archived and cannot be modified.`
- `Attachment not found.`

## Personal download history

### `GET /api/v1/download-history`

Requires any active authenticated role. The backend always derives the owner from the current JWT-backed user; a supplied `user_id` query value is ignored and cannot broaden the result. Users can never query another user's history.

Supported query parameters:

| Parameter | Meaning |
| --- | --- |
| `search` | Case-insensitive snapshot-title or snapshot-filename search only, trimmed, maximum 200 characters |
| `page` | 1-based page, default `1` |
| `size` | Page size, default `20`, maximum `100` |
| `sort` | `newest` or `oldest`; default `newest` |

The search query escapes SQL wildcard characters and uses parameter-bound SQLAlchemy expressions. It never searches current resource/attachment metadata. Each item includes the event ID, timestamp, historical `snapshot`, and `available`. Current `resource`/`file` summaries are nullable and only returned while the resource is approved (for all history viewers):

```json
{
  "items": [
    {
      "id": 12,
      "downloaded_at": "2026-08-18T16:20:00Z",
      "available": true,
      "snapshot": {
        "resource_title": "Database Normalization Guide",
        "category_name": "Lecture Notes",
        "subject_name": "Database Systems",
        "subject_code": "DBS301",
        "original_filename": "normalization-guide.pdf",
        "extension": "pdf",
        "file_size": 760214
      },
      "resource": {
        "id": 7,
        "title": "Database Normalization Guide",
        "status": "approved",
        "category": { "id": 1, "name": "Lecture Notes", "slug": "lecture-notes" },
        "subject": { "id": 1, "name": "Database Systems", "code": "DBS301" }
      },
      "file": {
        "id": 14,
        "original_filename": "normalization-guide.pdf",
        "extension": "pdf",
        "file_size": 760214
      }
    }
  ],
  "page": 1,
  "size": 20,
  "total": 1,
  "pages": 1
}
```

Pending, rejected, or archived resources retain the event and safe snapshot but return `"available": false`, `"resource": null`, and `"file": null`. Neither history display nor search reveals newly private metadata. Re-approval restores current resource navigation without rewriting the snapshot. Attachment deletion retains the snapshot but sets current `file` to null through `ON DELETE SET NULL`; the frontend still displays the historical filename/size.

Pre-0006 events have `"snapshot": null`: historical text is explicitly unavailable and never reconstructed from current metadata. They remain in unfiltered history and can regain current resource navigation if approved, but do not match snapshot searches. Snapshots contain no description, stored filename, private storage key, uploader internals, hash, or token. The history page and recent-download dashboard display snapshot text rather than live summaries.

## Saved resources

All saved-resource routes require an active authenticated user. They implement a normal personal bookmark feature for every role; they do not change publication state or grant resource access.

### `GET /api/v1/saved-resources`

Returns only the current user's saved relationships whose resources are currently `approved`. Parameters are `search` (resource title), `page`, `size`, and `sort=newest|oldest`, where ordering uses the saved timestamp. Each item includes `id`, `saved_at`, and an approved resource summary with category, subject, uploader, and timestamps.

If an approved resource becomes pending, rejected, or archived, its saved row remains but is omitted completely. Re-approval makes it appear again. This current-status join prevents a bookmark from revealing private metadata.

### `GET /api/v1/saved-resources/status`

Accepts `resource_ids` as a comma-separated list of 1–100 positive IDs and returns the subset currently saved by the authenticated user and currently approved:

```json
{ "resource_ids": [4, 9] }
```

This batch design supports a page of cards without one saved-status HTTP request per resource.

### `POST /api/v1/saved-resources/{resource_id}`

Saves a currently approved resource and returns `201`. Anonymous callers receive `401`; pending, rejected, archived, or missing resources return privacy-preserving `404`. The `(user_id, resource_id)` database constraint prevents duplicates, and a repeated save returns controlled `409` with `This resource is already saved.`

### `DELETE /api/v1/saved-resources/{resource_id}`

Removes only the current user's relationship and returns `204`. Removal does not require the resource to remain public, so a user can never be trapped with an undeletable private bookmark.

## Authenticated resource views

A view is defined as: **an authenticated user successfully opens an accessible Resource Detail page**. It is intentionally distinct from attachment download and PDF preview.

### `POST /api/v1/resources/{resource_id}/views`

The frontend calls this explicit operation after Resource Detail loads successfully. It uses the same current visibility policy as resource detail:

- student: approved resources;
- lecturer: approved resources plus owned private resources already allowed by resource detail;
- administrator: administratively accessible resources.

Anonymous, failed-authorization, and missing-resource requests create no row. Generic resource reads, library cards, search results, preview requests, and background administrator queries also create no row.

The same user/resource pair is suppressed when its latest view occurred within the preceding 60 seconds. This protects counts from React development rerenders and network retries while allowing genuine later revisits. The response indicates whether a row was inserted:

```json
{ "recorded": true, "viewed_at": "2026-08-19T03:20:00Z" }
```

### `GET /api/v1/view-history`

Returns only the authenticated user's events with `search`, `page`, `size`, and `sort=newest|oldest`. When the resource remains accessible, the event includes its current summary. If it becomes private or archived for that user, the timestamp remains but the response returns `available: false` and `resource: null`; history therefore cannot bypass current authorization. Search operates only across currently accessible titles.

## Engagement analytics

All monthly values use the current calendar month's UTC boundary. PostgreSQL/SQLAlchemy performs `COUNT`, date filtering, `GROUP BY`, and limited top-five ranking; the API does not load complete histories into Python. Ranked lecturer/admin data contains resource ID, title, status, and aggregate count only—never individual student identity or personal history rows.

### `GET /api/v1/analytics/me`

Any authenticated user receives self-scoped counts:

```json
{
  "saved_resources": 3,
  "total_downloads": 12,
  "downloads_this_month": 4,
  "total_views": 21,
  "views_this_month": 7
}
```

The saved count includes only currently approved/available saved resources.

### `GET /api/v1/analytics/lecturer`

Lecturer only. Resource status counts, total/month downloads, total/month views, and top downloaded/viewed lists are restricted by `Resource.uploader_id == current_user.id`. Query parameters cannot select another lecturer. Aggregate output exposes no student names, emails, IDs, or event rows.

### `GET /api/v1/analytics/admin`

Administrator only. Returns global resource/engagement aggregates, account counts by role, and most downloaded/viewed **approved** resources. It complements the pending-review workflow and does not expose personal histories or build a user-surveillance interface.

## Development commands

From `backend` with the virtual environment active:

```powershell
python -m app.scripts.seed_catalog
python -m app.scripts.create_admin --full-name "EduVault Administrator" --email "admin@university.edu"
python -m app.scripts.create_lecturer --full-name "Taylor Lecturer" --email "lecturer@university.edu"
```

The development-only approval helper described in the README is environment-guarded, requires an administrator, and delegates to the same atomic review service. The UI and HTTP review route are the standard workflow.
