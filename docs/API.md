# EduVault API

The backend exposes a versioned REST API under `/api/v1`. Interactive OpenAPI documentation is available at `/docs` while FastAPI is running.

## Implemented endpoints

### `GET /api/v1/health`

Checks whether the API process is responding. It does not require a PostgreSQL connection, so the frontend can distinguish API availability from database setup.

Example response (`200 OK`):

```json
{
  "status": "ok",
  "service": "EduVault API"
}
```

The Phase 1 frontend calls this endpoint through the centralized Axios service in `frontend/src/services/api.ts`. The dashboard and sidebar report the connection state without presenting mock resources as backend data.

## Error format

FastAPI's standard validation/error responses are currently used. A stable application-wide error envelope should be introduced alongside feature endpoints rather than invented before consumers exist.

## Planned endpoint groups — not implemented

The sections below reserve the API organization only. They are not available in Phase 1.

- `/api/v1/auth` — registration, login, token refresh, and current user
- `/api/v1/users` — authorized user/role management
- `/api/v1/categories` — category administration and lookup
- `/api/v1/subjects` — subject administration and lookup
- `/api/v1/resources` — metadata CRUD, search, filters, pagination, and detail
- `/api/v1/resources/{id}/files` — controlled upload and download operations
- `/api/v1/reviews` — pending queue, approval, rejection, and archive actions
- `/api/v1/downloads` — user history and authorized statistics

Authentication, authorization rules, pagination conventions, and API error contracts will be documented when their implementations are added.

