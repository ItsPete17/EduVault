# EduVault API

The backend exposes a versioned REST API under `/api/v1`. Interactive OpenAPI documentation is available at `/docs` while FastAPI is running.

## Authentication overview

EduVault uses the OAuth2 password flow with bearer JWT access tokens. Passwords are hashed with Argon2 and never returned by the API. Tokens are signed with `SECRET_KEY`, use HS256, and expire according to `ACCESS_TOKEN_EXPIRE_MINUTES`.

The token contains only the user ID in `sub`, the role, issue time, and expiration. Protected requests must send:

```http
Authorization: Bearer <access-token>
```

The backend loads the current user from PostgreSQL for every protected request. Role decisions use the current database role rather than trusting frontend state.

## Implemented endpoints

### `GET /api/v1/health`

Checks whether the API process is responding. It does not require a PostgreSQL connection.

Response (`200 OK`):

```json
{
  "status": "ok",
  "service": "EduVault API"
}
```

### `POST /api/v1/auth/register`

Creates an active student account. The request accepts no role field; extra fields are rejected. Email addresses are validated, normalized to lowercase, and checked for uniqueness.

Request (`application/json`):

```json
{
  "full_name": "Taylor Morgan",
  "email": "taylor.morgan@university.edu",
  "password": "a-secure-password"
}
```

Response: `201 Created` with the public user fields (`id`, `full_name`, `email`, `role`, `is_active`, `created_at`, and `updated_at`). `role` is always `student` for this endpoint.

Possible errors:

- `409 Conflict` — normalized email already exists
- `422 Unprocessable Entity` — invalid name, email, password length, or extra fields such as `role`

### `POST /api/v1/auth/login`

Authenticates an active account and returns an access token. This OAuth2-compatible endpoint uses form data; `username` contains the user's email.

Request (`application/x-www-form-urlencoded`):

```text
username=taylor.morgan%40university.edu&password=a-secure-password
```

Response (`200 OK`):

```json
{
  "access_token": "<signed-jwt>",
  "token_type": "bearer",
  "expires_in": 3600
}
```

Incorrect emails, passwords, and inactive accounts receive the same safe `401 Unauthorized` credential response.

### `GET /api/v1/auth/me`

Returns the current active user from the database.

Required header: `Authorization: Bearer <access-token>`

Response: `200 OK` with the same public user representation returned by registration. Missing, invalid, expired, or unknown-user tokens receive `401 Unauthorized`. Password hashes are never included.

## Role authorization

Backend features can depend on `get_current_user` for any signed-in account or `require_roles(...)` for one or more allowed roles. Failed authentication returns `401`; an authenticated user with an insufficient role receives `403`.

Frontend route protection and role-aware navigation are usability features only. They do not replace backend authorization.

## Error handling

Authentication endpoints return short, safe messages and do not expose database exceptions, password hashes, token contents, or account-enumeration details. FastAPI's standard validation structure is used for `422` responses.

## Planned endpoint groups — not implemented

- `/api/v1/users` — authorized user and role administration
- `/api/v1/categories` — category administration and lookup
- `/api/v1/subjects` — subject administration and lookup
- `/api/v1/resources` — metadata CRUD, search, filters, pagination, and detail
- `/api/v1/resources/{id}/files` — controlled upload and download operations
- `/api/v1/reviews` — pending queue, approval, rejection, and archive actions
- `/api/v1/downloads` — user history and authorized statistics

