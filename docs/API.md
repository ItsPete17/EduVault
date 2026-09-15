# EduVault API

EduVault exposes REST/JSON under `/api/v1`. The active NestJS backend generates `/openapi.json`, `/docs/` (Swagger) and `/redoc` from its actual controllers. The 96 reference paths remain available. Query/body validation and strict public response contracts are enforced at runtime; unexpected private fields fail closed rather than being serialized.

Phase 13 preserves frontend paths, snake_case payloads, statuses, visibility and explicit engagement operations. Binary documentation includes PDF/download responses and MP4 200/206/416; authentication metadata distinguishes bearer, refresh/media cookie and optional-public access. See [Phase 13 report](PHASE13_REPORT.md) for measured differential coverage and limited framework-level differences. Earlier phase headings below describe retained features, not a separate active runtime.

## Phase 12 — Learning API

All following endpoints require current verified/active User and owned live PostgreSQL session. Normal endpoints use memory-held Bearer JWT; the native stream uses the dedicated media cookie instead. Shared resource policy is applied server-side. IDs are never authorization.

| Method and path (under `/api/v1`) | Contract |
| --- | --- |
| POST `/resources/{resource_id}/files/{file_id}/stream-session` | Trusted Origin + Bearer; MP4 access/existence check. Sets `eduvault_media` HttpOnly/host-only/SameSite=Lax cookie, Secure in staging/production, scoped to exact stream path; returns `stream_path`, `expires_in` (default 300 seconds). |
| GET `/resources/{resource_id}/files/{file_id}/stream` | Opaque media cookie only; validates bound IDs/current session/user/access on every request. Full `200`, single byte range `206`, malformed/multiple/unsatisfiable range `416` with `Content-Range: bytes */size`. Supports closed, open-ended and suffix ranges. Inline video/mp4, Content-Length, Accept-Ranges, private/no-store. No download/view event. |
| GET `/resources/{resource_id}/files/{file_id}/progress` | Own accessible MP4 progress, or JSON null before first start. |
| PUT `/resources/{resource_id}/files/{file_id}/progress` | `position_seconds` finite 0–86400; optional finite `duration_seconds` >0–86400; `ended` boolean hint. Reject extra fields. Clamp position to known duration, atomic unique-user/file upsert, preserve max/first-start/completion. |
| GET `/resources/{resource_id}/files/{file_id}/knowledge` | Owner/Admin safe extraction status/time/chunk count/error summary, no raw chunks/internal paths. Existing mutation/lifecycle constraints apply. |
| POST `/resources/{resource_id}/files/{file_id}/knowledge` | Same authorization; bounded synchronous reindex and safe status, 6 attempts/user/window. Unsupported types report not_supported. |
| GET `/assistant/capabilities` | Generation configured flag, role-appropriate suggested questions, disclaimer, `history_mode=recent_twenty`; no provider call. |
| POST `/assistant/query` | `{question, intent?, course_id?, resource_id?}`; 1–2000 trimmed characters, positive optional IDs, extra fields rejected. Returns response_type, answer, facts, sources, provider_used, follow_ups; stores only own last twenty answers. |
| GET `/assistant/history` | Own last twenty immutable question/answer snapshots newest-first. Currently inaccessible source/fact URLs become null; historical text is not refreshed from current resources. No Admin cross-user browser. |
| DELETE `/assistant/history/{exchange_id}` | Own saved answer only, 204; unknown/other user's ID 404. |

Progress response fields: first_started_at, last_position_seconds, max_position_seconds, duration_seconds, last_watched_at, completed_at. A position at/above 95% of known duration marks completion; seeking can count and explicit `ended` is not trusted as independent proof. Deleting a file cascades its progress/index, but preserves Phase 9 download snapshots.

Student intents: `today_classes`, `tomorrow_classes`, `next_class`, `recent_resources`, `unviewed_resources`, `undownloaded_resources`, `saved_resources`, `latest_announcements`, `recent_question_replies`, `study_recommendations`, `grounded`. Teaching-only: `course_engagement`, `low_view_resources`, `low_download_resources`, `unanswered_questions`, `question_summary`. Grounded works for all roles with current approved-content scope; lecturer scope additionally requires ownership or a current teaching assignment. Scope IDs narrow, never broaden, access. Schedule answers use APP_TIMEZONE, current active term/course, overrides and cancellations; next class searches 31 days. Recent resources means approved in the last seven days, not private upload time. Recommendations return up to five with explicit reason codes; other facts up to twelve. Low rates mean fewer than half of current active Students; no-download wording does not imply no study.

Responses are `structured`, `generated`, `search_results`, or `unavailable`. Sources contain safe resource/file/course IDs when relevant, title, original filename, locator, excerpt and backend-built relative URL; never storage keys. Model output is plain text, not executable HTML or trusted citation IDs. Disabled/unconfigured provider returns facts/source results; no relevant text skips generation; timeout/error returns safe unavailable with authorized sources. Rate limit returns 429 with Retry-After. New queries never include old history context. Current access is checked again by destination endpoints after clicking a source.

Course analytics adds `video_started_students` and `video_completed_students`: DISTINCT active enrolled Student users across currently approved COURSE resources with MP4 attachments. The cohort denominator is `active_students`; views/downloads remain separate. Instructor/Admin-only aggregate access is unchanged. No named-video endpoint was added.

Same-site deployment is required; Origin is exact-checked for credential issuance and present stream Origins, cross-site Fetch Metadata is denied. CORS credentials remain explicit. Credentials expire and are renewed by the player before expiry; revoked sessions/account/course access fail subsequent requests, not bytes already transferred. `HEAD`, multipart ranges, transcoding, CDN tokens and resumable HTTP validators are not implemented.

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

Prisma/database exceptions, password hashes, tokens, filesystem paths, and internal object graphs are never returned. Unexpected failures use `{"detail": "An unexpected server error occurred.", "request_id": "..."}` so a user can report the matching server log without receiving exception text.

## Health and authentication

### `GET /api/v1/health`

Public process health check. It does not require a database connection.

### `GET /api/v1/ready`

Public non-destructive readiness check. It performs `SELECT 1` against PostgreSQL and verifies that the configured private-storage backend is ready. It returns `200` with `status: ready` when both checks pass, or `503` with `status: not_ready` and only `ok`/`unavailable` component states. It never returns credentials or storage paths.

### `POST /api/v1/auth/register`

Creates an active, immediately usable Student. Request fields: `full_name`, `email`, and `password`; extra fields such as `role` are rejected. Email is normalized to lowercase. For schema compatibility the response still includes `email_verified_at`, which is populated at creation, but this field is not an authorization gate. Registration creates no account token and sends no outbox or provider email. Duplicate registration uses a generic conflict message rather than confirming that a specific account exists.

### `POST /api/v1/auth/login`

OAuth2 form request (`application/x-www-form-urlencoded`):

```text
username=student%40university.edu&password=secret
```

Returns `access_token`, `token_type`, and `expires_in`, creates a persistent session and sets an HttpOnly refresh cookie. The form accepts optional `remember_me` (default false). Missing accounts, inactive accounts, and wrong passwords return `Invalid email or password.` Historical accounts whose retained `email_verified_at` value is null may sign in when their password and active state are valid.

Login and registration use independent process-local sliding-window buckets per direct client address. Defaults are 10 requests per 60 seconds and are configurable through `AUTH_RATE_LIMIT_REQUESTS` and `AUTH_RATE_LIMIT_WINDOW_SECONDS`. `RATE_LIMIT_ENABLED=false` is intended only for controlled local/test situations. The limiter resets on restart and does not claim multi-instance coordination.

### `GET /api/v1/auth/me`

Returns the current active user's public fields. Bearer authentication is required.

## Administrator account management

All paths below require an active administrator. Anonymous/inactive callers receive `401`; Students/Lecturers receive `403`. Account IDs do not grant access. There are no account creation/deletion or administrator-promotion endpoints.

### `GET /api/v1/admin/users`

Parameters: `search` (trimmed name/email, maximum 200 characters), `role=student|lecturer|admin`, `is_active=true|false`, `page` (default 1), `size` (default 20, maximum 100; UI requests 12), and `sort=newest|name` (default newest). Wildcards are escaped and ordering is allowlisted. Returns `items`, `page`, `size`, `total`, and `pages`. A page uses a count query plus one paged query with aggregated ownership counts, not one query per user.

Each account contains safe User fields (including email_verified_at), owned_resource_count (including archived), has_password, and nullable google_connected/active_session_count. Lists populate both aggregates in the paged query; the dedicated security endpoint provides complete current security detail. No hash, credential, or token fields are returned.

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
- Inactive login uses the same generic credential failure as a wrong password. An existing JWT gets `401` while its account is inactive. The frontend clears stale authentication and displays a sign-in notice. Phase 11 revokes all sessions/account tokens on deactivation; reactivation requires fresh sign-in and never resurrects old JWTs.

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

Query construction uses Prisma and parameter-bound SQL. Search escapes `%`, `_`, and backslashes so user input cannot become raw SQL or unintended wildcard syntax. Sort names map to fixed server-owned columns; arbitrary column input is impossible.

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

The search query escapes SQL wildcard characters and uses parameter-bound SQL. It never searches current resource/attachment metadata. Each item includes the event ID, timestamp, historical `snapshot`, and `available`. Current `resource`/`file` summaries are nullable and only returned while the resource is approved (for all history viewers):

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

All monthly values use the current calendar month's UTC boundary. PostgreSQL performs `COUNT`, date filtering, `GROUP BY`, and limited top-five ranking through parameter-bound Prisma queries; the API does not load complete histories into application memory. Ranked lecturer/admin data contains resource ID, title, status, and aggregate count only—never individual student identity or personal history rows.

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

## Phase 10 — Course and teaching API

All paths below are relative to `/api/v1` and require a current active authenticated account. JSON and query fields use snake_case; the frontend course service maps them to camelCase. Collection responses normally use `{items, page, size, total, pages}`, with `page >= 1`, `size=20` by default (maximum 100), and optional trimmed `search` (maximum 200 characters). Schedule rule/session endpoints return bounded arrays.

### Terms, courses, and membership

| Method / path | Contract and authorization |
| --- | --- |
| GET /academic-terms | Authenticated paginated/searchable term catalog, including inactive historical terms. |
| POST /academic-terms; PUT /academic-terms/{id} | Admin only. Full body: name, code, start_date, end_date, is_active. Code normalized uppercase; start < end. Referenced term dates cannot change. No term delete route. |
| GET /courses | Self-authorized classes; Admin can see all. Filters: academic_term_id, subject_id, instructor_id, resource_id, status, manage, search, page, size. Pending Students see safe request cards only; resource_id cannot discover inaccessible associations. |
| POST /courses | Lecturer/Admin. subject_id, academic_term_id, code, section, title, optional description and enrollment_mode (default closed). Lecturer creator is automatically an instructor. Server owns join_code, created_by and state. |
| GET /courses/{id} | Current member/instructor/Admin; pending/removed Students cannot open the workspace. |
| PATCH /courses/{id} | Instructors may change description/enrollment_mode. Admin may also change title/code/section/status. Subject/term remain fixed after creation. Archived class accepts only Admin's exact status=active reactivation before other edits. |
| POST /courses/{id}/join-code | Current instructor/Admin, active class. Rotates and returns join_code; previous value ceases to work. |
| POST /courses/join | Student only; body join_code. Returns course_id and status (active or pending). Codes are trimmed, uppercased, and hyphens removed. Invalid/closed/archived code returns safe 404. |
| POST /courses/{id}/instructors | Admin only, body user_id of active Lecturer. |
| DELETE /courses/{id}/instructors/{user_id} | Admin only; deactivates preserved assignment. Returns current course detail. |
| GET /courses/{id}/students | Instructor/Admin only. Paginated roster; optional pending/active/removed status and name/email search. No Student roster route. |
| POST /courses/{id}/students | Instructor/Admin, active class. Body email of active Student; direct active enrollment. |
| PATCH /courses/{id}/students/{user_id} | Instructor/Admin, active class. Body status=active or removed; approves/re-enrolls or rejects/removes without deleting the relationship. |
| GET /courses/summary | Self-scoped dashboard aggregates; Admin additionally receives active_terms and courses_by_term. Students receive no peers' identities. |

Course identity is unique within `(academic_term_id, code, section)`; code/section normalize uppercase. States are `active`/`archived`; modes are `open_with_code`/`approval_required`/`closed`. Join codes are 12 uppercase hexadecimal characters from 48 random bits, unique in PostgreSQL. They are not authentication credentials and appear only in manager DTOs. Enrollment states are `pending`/`active`/`removed`; duplicate active/pending membership returns 409.

CourseRead contains safe course fields, nested term/subject, instructor id/name/is_active, caller enrollment_status, can_manage, and manager-only join_code. Counts include resource_count and manager operational counts (active_student_count, pending_enrollment_count, unresolved_question_count, recent_views/recent_downloads over seven days). Non-manager DTOs suppress manager counts. Dates and creator/ownership are server-controlled. Instructor relationships do not grant global Lecturer or Admin authority.

### Resource visibility additions

Existing resource create/update bodies accept `visibility: "public" | "course"` and `course_ids: number[]`. COURSE requires 1–50 distinct authorized course IDs; PUBLIC cannot have course associations. Lecturer changes require current instruction of associated active classes; owner/Admin resource lifecycle rules still apply. Resource reads contain visibility, but do not expose an unfiltered association list. Use authorized `GET /courses?resource_id={id}` for the caller's eligible contexts.

Library `GET /resources` adds `visibility` and `course_id` filters while retaining existing catalog/search/sort/pagination. Anonymous users get only approved PUBLIC metadata. Authenticated users also receive currently accessible approved COURSE resources, deduplicated across eligible classes. File metadata, preview, download, saves/status, view operations/history, current snapshot-history navigation, and direct detail URLs use the same policy.

Audience/association changes return reviewed resources to pending and clear current review fields without rewriting decision history or snapshots. Inaccessible saved entries are omitted; download snapshots remain historical but current links become unavailable. Course enrollment never exposes pending/rejected resources to normal Students. Private file operations remain authenticated, with no JWT in a preview URL and no preview-generated download event.

### Schedules and overrides

| Method / path | Contract |
| --- | --- |
| GET /courses/{id}/schedules | Current authorized members; bounded weekly rules. |
| POST /courses/{id}/schedules; PUT /courses/{id}/schedules/{schedule_id} | Active class instructor/Admin; full ScheduleInput below. |
| DELETE /courses/{id}/schedules/{schedule_id} | Active class instructor/Admin; disables rule, 204. |
| PUT /courses/{id}/schedules/{schedule_id}/override | Active class instructor/Admin; upserts one dated override. |
| GET /courses/{id}/schedule | Authorized class sessions; optional start_date and days (default 14, maximum 31). Archived class history remains readable. |
| GET /courses/upcoming | Authorized active-class sessions; start_date, days (default 7, maximum 31), limit (default 20, maximum 100). |

ScheduleInput: `day_of_week` (Monday=0 through Sunday=6), `start_time`, `end_time` (local wall times without offsets), `location`, `effective_start_date`, `effective_end_date`. Start time must precede end time; date range must fit the course term. Maximum 100 active rules per class.

OverrideInput: `date`, `status: "cancelled" | "changed"`, optional `replacement_start_time`, `replacement_end_time`, `replacement_location`, `note`. Replacement times must be a valid pair. A changed occurrence needs a time or location change; its date must match an actual weekly occurrence. SessionRead includes schedule_id/course_id/course_title/date, starts_at/ends_at with offsets, timezone, location, scheduled/changed/cancelled status, and note. Default upcoming skips ended occurrences today; explicitly requested dates permit historical queries. Expansion is capped at 500 matching rules and 100 sessions; oversize rule sets return a controlled conflict.

### Announcements and resource Q&A

| Method / path | Contract |
| --- | --- |
| GET /courses/announcements | Paginated current authorized active-class announcement feed. |
| GET /courses/{id}/announcements | Current class member/instructor/Admin; pinned first, then recent; search/page/size. |
| POST /courses/{id}/announcements; PUT /courses/{id}/announcements/{announcement_id} | Active class instructor/Admin; title, body, is_pinned. |
| DELETE /courses/{id}/announcements/{announcement_id} | Active class instructor/Admin; archives, 204. |
| GET /resources/{id}/questions | Current resource authorization plus course context; search/page/size/status/unanswered/course_id. |
| GET /courses/{id}/questions | Authorized questions on current approved class resources, same filters. |
| GET /courses/attention | Instructor/Admin unanswered/unresolved attention feed scoped to their active classes; same question filters. |
| POST /resources/{id}/questions | Current approved-resource access and active class when applicable; title, body, course_id. Returns created question id. |
| PUT /questions/{id} | Author edit of own open visible question; title/body, 204. |
| PATCH /questions/{id} | Authorized moderator; non-null status (open/resolved), is_pinned, and/or is_hidden; 204. |
| GET /questions/{id}/replies | Same resource/context authorization; paginated chronological replies. |
| POST /questions/{id}/replies | Same approved-resource/context and active-class write checks; body; returns reply id. |
| PUT /replies/{id} | Authorized author edit; body, 204. |
| DELETE /replies/{id} | Authorized author/moderator soft removal, 204; authorship/history retained. |

PUBLIC questions use null course_id. COURSE questions require a specific currently associated course and current course access, even when the resource is shared with another eligible class. Moving audience does not transplant or disclose old discussion contexts. QuestionRead contains resource_id, course_id, title/body, status, pin/hidden flags, safe author id/name/role, reply_count, caller can_edit/can_moderate flags, and timestamps. Hidden reply bodies are suppressed. Public-resource moderation belongs to owner/Admin; course-context moderation belongs to that course's instructors/Admin. Archived classes reject normal discussion writes. There is no private direct messaging.

### Notifications

`GET /notifications` supports page/size and `unread_only` (the shared search parameter is not used by this list); `GET /notifications/unread-count` returns count. `PATCH /notifications/{id}/read` and `POST /notifications/read-all` are self-scoped, idempotent, and return 204. Another user's notification cannot be marked.

NotificationRead: id, type, generic safe title/message, target_url (nullable), available, read_at, created_at. Target URLs are server-generated internal paths, with current course/resource target authorization checked in a bounded batch; opening discussion still enforces its specific question context. Revocation preserves the notification but disables its target. Notifications are transactional with the educational event; no email, push delivery, arbitrary user messages, or private content snapshots are included.

### Course analytics and named engagement

`GET /courses/{id}/analytics` returns active_students, resource_count, total_views, unique_student_viewers, total_downloads, unique_student_downloaders, views_this_month, downloads_this_month, unresolved_question_count, announcement_count, top_views, top_downloads, denominator, and activity_scope. Ranked lists contain up to five resource_id/title/count rows.

`GET /courses/{id}/analytics/resources` is searchable/paginated and returns per-resource totals, active_students, unique_student_viewers, not_viewed, unique_student_downloaders, and not_downloaded.

`GET /courses/{id}/resources/{resource_id}/engagement` is a searchable/paginated named report with optional status `viewed`, `not_viewed`, `downloaded`, or `not_downloaded`. Safe fields: user_id, full_name, email, view_count, download_count, last_viewed_at, last_downloaded_at. This requires the course's current instructor or Admin and a currently approved COURSE resource associated with that class. Students and unrelated Lecturers cannot access it.

All aggregation is SQL over current active Student accounts and active enrollment. Unique users use DISTINCT; not-seen/not-downloaded is the current denominator minus unique users. Repeated events increase total counts but not unique counts. Archived class metrics remain historical reads for eligible managers. Current-cohort historical activity is not an originating-course snapshot; a shared resource may contribute to each currently eligible class. Global lecturer reports remain aggregate and uploader-scoped.

### Errors and controls

Authentication failures retain existing 401 behavior. Role-only forbidden operations return 403; unknown/inaccessible class/resource/context generally returns safe 404; duplicate state, archived teaching writes, invalid target-account state, and lifecycle conflicts return 409; malformed/extra server-owned input fields and invalid ranges return 422. Join attempts and question/reply posting reuse process-local rate limiting with 429 and Retry-After. Settings: JOIN_RATE_LIMIT_REQUESTS, QUESTION_RATE_LIMIT_REQUESTS, COURSE_RATE_LIMIT_WINDOW_SECONDS. APP_TIMEZONE must be a valid IANA zone and explicitly configured outside development/test.

Protected requests reload current User role/active state. Course assignments/enrollments block incompatible role changes under the same User row lock as account management. Administrator accounts remain read-only in normal account APIs and CLI-created only. Existing safe errors, request IDs, security headers, private storage, immutable snapshots/reviews, and authentication/upload limits remain in force.

## Phase 11 — Identity and security API

All paths below are relative to `/api/v1`. Existing auth methods are consolidated, not replaced by a second authentication system. User summaries retain nullable `email_verified_at` for database/API compatibility, but it is not an authorization requirement. Public registration creates immediately usable Students, populates the compatibility timestamp, and sends no email. Login accepts historical null-verification accounts subject to the normal password, active-account, rate-limit and session rules. Login form also accepts `remember_me=false|true`, creates a persistent session, returns short-lived access JSON and sets the refresh cookie. Existing stateless JWTs require new sign-in.

### Public identity operations

| Method/path | Request and behavior |
| --- | --- |
| POST /auth/forgot-password | JSON `email`; same neutral message whether eligible or absent. Active users only, including historical null-verification and Google-only users establishing a password. |
| POST /auth/reset-password | JSON `token, new_password`; consumes reset, revokes all sessions/account tokens, clears refresh cookie, returns success message. Normal login required. |
| POST /auth/refresh | Refresh cookie + trusted Origin; rotates cookie and returns access token JSON. Used-secret replay revokes the entire session. Invalid/expired/deactivated returns 401. |
| POST /auth/logout | Refresh cookie + trusted Origin; idempotent 204, revokes current session and clears cookie even without an unexpired access JWT. |
| GET /auth/google/config | `{enabled: boolean}`; no credentials. |
| POST /auth/google/start | JSON `purpose: login|link, remember_me?: boolean, current_password?: string`. Trusted Origin; link additionally requires bearer identity and reauthentication. Returns `authorization_url` and encrypted HttpOnly flow cookie; never a client secret. |
| GET /auth/google/callback | Google `state, code` or error. Verifies single-use state/cookie/nonce/PKCE and provider claims. 303 to fixed `FRONTEND_URL/auth/callback?result=signed_in|connected|failed|existing_account`; login sets refresh cookie. No JWT in redirect. |

Reset defaults to 30 minutes and OAuth state to 10 minutes. Raw reset tokens are accepted only in POST JSON, not API query parameters. Client reset links use fragments and explicit confirmation; no public outbox endpoint exists. The former `/auth/verification/resend` and `/auth/verify-email` operations are retired and return 404. Existing verification rows may remain as harmless compatibility data until normal retention removes expired security state. All identity input schemas reject extra fields. Validation errors omit submitted values/context. Malformed input returns 422; unknown/expired/reused reset links return a generic 400. Forgot-password responses are neutral without a constant-time guarantee.

Password-reset mail uses one server-side transport selected by `EMAIL_BACKEND`: `development` preserves private local JSON messages, `resend` uses the official Resend SDK, and `disabled` prevents reset issuance. Registration is independent of this setting. Resend provider responses, credentials and token-bearing links are never returned by these APIs or written to delivery logs. All generated reset links use the configured `FRONTEND_URL`; local development standardizes on `http://127.0.0.1:5173`.

Account limiter: `ACCOUNT_RATE_LIMIT_REQUESTS=10`, `ACCOUNT_RATE_LIMIT_WINDOW_SECONDS=300` per direct client/path; it protects recovery/reset, refresh, Google start/callback and sensitive account actions. Existing login/registration buckets remain independent. DB reset-mail cooldown complements, not replaces, the process-local limiter. Restart clears in-memory buckets; multiple processes are not coordinated.

### Authenticated account operations

All require current active/verified User and an owned valid UserSession. The JWT's stored role is ignored in favor of current database role.

| Method/path | Request and behavior |
| --- | --- |
| GET /account | Safe profile: id, full_name, email, role, is_active, email_verified_at, created_at, last_login_at, password_changed_at, has_password, google_connected. |
| PATCH /account | JSON `full_name` only, normalized 2–120 characters; returns profile. Email/role/status are forbidden. |
| POST /account/password | JSON `current_password, new_password`; 8–128 characters, no blank/NUL or silent truncation, new differs from old. 204; revoke other sessions, preserve current. |
| GET /account/sessions | At most 100 current-user active sessions, newest first. Fields: id, current, device_label, auth_method, created_at, last_seen_at, expires_at. No IP, raw User-Agent, refresh hash, token or other user's records. Last-seen tracks sign-in/refresh. |
| DELETE /account/sessions/{id} | Owner-scoped 204; unknown/other user's session 404. Revoking current clears cookie. |
| POST /account/sessions/revoke-others | 204; preserve only current session. |
| POST /account/sessions/revoke-all | 204; revoke all, including caller, and clear cookie. |
| POST /account/google/disconnect | JSON `current_password`; 204. Requires password fallback, proof and existing Google link; revokes other sessions. Google-only users first establish password via recovery. |
| GET /account/lecturer-requests | Own history only, paginated (page, size), optional status/search. Pending, approved, rejected, cancelled records remain visible to their owner. |
| POST /account/lecturer-requests | Student only; `reason` 20–2000, optional `department` ≤120, `staff_identifier` ≤80. 201; only one pending request (409 otherwise). |
| POST /account/lecturer-requests/{id}/cancel | Own pending request only; 204. Other owner's ID 404, finalized request 409. Row remains in history. |

### Admin operations

| Method/path | Request and behavior |
| --- | --- |
| GET /admin/lecturer-requests | Paginated status/search queue. Count plus joined paged query, no per-row user lookups. |
| POST /admin/lecturer-requests/{id}/review | `decision: approved|rejected`, optional `reason` 10–1000 characters (mandatory for rejection). Applicant must still be active Student; finalized requests 409. Approval uses shared course/ownership role-safety check and never assigns courses. |
| GET /admin/users/{id}/security | Safe profile plus active_session_count; no passwords, password hashes, provider subjects, credential digests, recovery or refresh tokens. |
| POST /admin/users/{id}/revoke-sessions | 204, normal-user targets only; Admin targets 409/read-only. |
| POST /admin/users/{id}/send-password-reset | Sends ordinary account-owner recovery email if eligible; neutral message, never returns a token or chooses a password. Admin targets 409. |

Lecturer-request fields: id, user_id, full_name, email, reason, department, staff_identifier, status, review_reason, reviewed_at, created_at. Review decisions are one-way/auditable; subsequent applications use new rows. Existing direct Student/Lecturer Admin changes remain available with the same shared User-lock safeguards. Pending/active Student enrollments block promotion until resolved; active instructor assignments or any owned resource block Lecturer demotion. Deactivation preserves all course/history records but permanently revokes sessions and pending account tokens.

User-management lists include email_verified_at, has_password, google_connected and active_session_count using aggregate SQL. Legacy detail/update shapes may leave Google/session aggregate fields null; use the security endpoint for a complete current summary. Administrator targets remain read-only in normal management; deliberate self-service linking/security actions remain available.

### Cookie, refresh and notification contracts

Host-only `eduvault_refresh`: HttpOnly, SameSite=Lax, path `/api/v1/auth`, Secure in staging/production. Remember OFF omits Max-Age (browser session), absolute server expiry defaults 8 hours. ON persists up to 30 days. Rotation never extends absolute expiry. Access JWT defaults 15 minutes and cannot outlive its session. Exact allowed Origin is required for cookie operations; CORS allows credentials with explicit origins only. Production requires HTTPS and same-site frontend/API configuration; local development must consistently use either localhost or 127.0.0.1.

All auth/account and credential-bearing responses are no-store. Refresh is a POST and never requires a JWT in a URL. The frontend stores access only in memory, retries once, serializes rotations per tab and uses Web Locks where available, signals logout via a non-secret storage event, and rechecks authority on focus. Revoked/deactivated responses clear stale frontend state. Previously authorized in-flight operations are not retroactively interrupted.

Account notifications use the Phase 10 table, generic safe text and self-scoped targets. Password changes/resets, session revocations and Google link changes target Security; lecturer outcomes target the applicant's lecturer tab, new requests target the Admin review page only for a current Admin. No token is included in any payload or notification URL. Exceptions log type/stack locations without credential-bearing messages; OAuth callback query strings are stripped before application-server access logging.
