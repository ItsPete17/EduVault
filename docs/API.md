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

## Common errors

Expected failures use a short `{"detail": "..."}` response. Typical codes are:

- `401 Unauthorized` — authentication failed
- `403 Forbidden` — the authenticated role or owner is not allowed
- `404 Not Found` — the entity does not exist or a private resource is not visible to this viewer
- `409 Conflict` — duplicate catalog data, referenced catalog deletion, or invalid lifecycle action
- `422 Unprocessable Entity` — request/body/query validation failed

SQLAlchemy exceptions, password hashes, tokens, and internal object graphs are never returned.

## Health and authentication

### `GET /api/v1/health`

Public process health check. It does not require a database connection.

### `POST /api/v1/auth/register`

Creates an active student. Request fields: `full_name`, `email`, and `password`. Email is normalized to lowercase. Response is the public user summary.

### `POST /api/v1/auth/login`

OAuth2 form request (`application/x-www-form-urlencoded`):

```text
username=student%40university.edu&password=secret
```

Returns `access_token`, `token_type`, and `expires_in`.

### `GET /api/v1/auth/me`

Returns the current active user's public fields. Bearer authentication is required.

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

No endpoint in Phase 3 accepts or invents files. `Resource` metadata remains separate from the existing `ResourceFile` model.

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

Admin only. Returns all resource metadata and supports the same filters, status, pagination, and sorting. This provides Phase 3 management access without adding the Phase 5 review dashboard or approval endpoints.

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

## Development commands

From `backend` with the virtual environment active:

```powershell
python -m app.scripts.seed_catalog
python -m app.scripts.create_admin --full-name "EduVault Administrator" --email "admin@university.edu"
python -m app.scripts.create_lecturer --full-name "Taylor Lecturer" --email "lecturer@university.edu"
```

Before Phase 5, a local demo can mark one resource approved through the development-only CLI described in the README. It is environment-guarded and intentionally not exposed through HTTP.

## Planned endpoint groups — not implemented

- `/resources/{id}/files` — Phase 4 controlled upload/file retrieval
- `/reviews` — Phase 5 approval, rejection, and review queue
- `/downloads` — Phase 6 authorized downloads/history
- `/users` — later authorized user/role administration
