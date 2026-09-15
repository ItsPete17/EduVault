# EduVault Final Manual Test Checklist

## Phase 14 automated release results (2026-09-15)

The final Node-only release path passed all automated checks:

- [x] Backend and frontend clean installs completed from lockfiles.
- [x] Prisma client generation, schema validation, migration status, and fresh
  catalog validation passed.
- [x] Backend typecheck, lint, build, and all 117 tests in 22 suites passed.
- [x] Frontend lint, production build, and all 101 tests in 9 files passed.
- [x] Existing-database adoption passed all 3 tests without Python.
- [x] Complete release validation passed against its owned disposable PostgreSQL
  database and cleaned it afterward.
- [x] Backend and frontend `npm audit` reported 0 vulnerabilities.
- [x] Migrated private storage matched by file count, byte count, SHA-256, database
  record count, and recorded file sizes.
- [x] Tracked-secret and ignored-runtime-data checks passed.
- [ ] Complete a real-browser login/refresh/logout smoke test.
- [ ] Preview/download a migrated PDF and play/seek a migrated MP4.
- [ ] Complete real Google OIDC and verified-domain Resend tests when credentials
  are available.
- [ ] Validate production TLS, proxy, cookie, CORS, storage permissions, backup,
  restore, and monitoring in the deployment environment.

See `docs/PHASE14_REPORT.md` for the full evidence and release boundary.

## Phase 12 — Automated verification (2026-09-13)

- **636 backend tests passed:** 470 isolated + 166 PostgreSQL. All 535 Phase 1–11 regressions retained, plus 101 Phase 12 cases (56 isolated + 45 PostgreSQL). Full disposable release validator exited 0; final pytest run 86.37 seconds.
- **105 frontend tests passed across nine files**, including all 93 previous cases. Test TypeScript, oxlint and TypeScript/Vite production build passed. New tests cover disabled/scoped assistant, escaped output/server citations, history privacy/delete, cancellation/errors, credentialed token-free video/resume/queued final progress, access denial, and MP4/PDF/ZIP action separation.
- Python compileall, pip check, **30 model mappings**, **96 OpenAPI paths**, isolated FastAPI startup, catalog idempotency, health and readiness passed. Two existing non-failing Authlib/Starlette httpx-to-httpx2 deprecation warnings remain.
- Empty 0001→0009 migration, no Alembic drift, legacy unknown snapshots, prior-phase preservation, all 26 pre-Phase-12 table/column snapshots, safe 0009→0008→0009 and refused downgrades with progress/assistant answers passed. Revisions 0001–0008 unchanged. Normal development database was not migrated or cleared.
- Real PostgreSQL/private-storage lifecycle passed: upload/index/review, ranges/progress/unique aggregates, assistant facts/grounded sources, removal/re-enrollment and explicit download history. Role/public/private/shared-course scope, distinct rates, extraction failure/index deletion, history retention/access loss, injection/provider failure/timeout/429 and current-account/session checks passed.
- Bundle kB raw/gzip: main **337.45/109.62**, Assistant **8.38/2.98**, video dialog **3.15/1.48**, learning service **1.71/0.78**, Course Detail **25.80/6.33**, CSS **48.42/8.94**. No chunk warning. Build measurements are not real-device performance claims.
- Branch `phase-12-learning-experience`; read-only Git only. No stage/commit/push/history operation or real `.env`/private-upload/credential modification. Test runs removed only their owned disposable database/private storage.
- Browser automation could not initialize: Windows computer-use returned `orchestrator_helper_report_read_failed`, and the supported browser runtime exited. No actual video decoder/playback, screenshot, device/theme/keyboard or live-provider acceptance is claimed. No unsupported helper was used.

### Phase 12 — Manual acceptance (not performed)

- [ ] Back up/review the normal database, install requirements, apply 0009 and restart services. Do not run destructive tests on normal data.
- [ ] Use matching UI/API hostnames and exact trusted origins. Watch a genuine browser-compatible MP4 as enrolled Student/instructor/Admin; check desktop/mobile controls/fullscreen.
- [ ] Seek both directions, inspect 206/Content-Range/Content-Length, pause/resume/restart and play beyond five minutes to test credential renewal. No normal access/refresh credential may appear in the media URL/logs.
- [ ] Confirm repeated ranges/playback create no DownloadHistory/view events, while each separate app Download records one event. Recheck PDF Preview and legacy-office/ZIP Download-only behavior.
- [ ] Verify reopen resumes, final pause/close saves and near-end completion affects only distinct-current-student metrics. Explain that seeking can count and completion is not attendance.
- [ ] Remove enrollment, revoke session or deactivate during playback: subsequent range/progress requests fail. Re-enroll with a current session and resume eligible content. Test archived-course access and unrelated-role denial.
- [ ] Upload text PDF/DOCX/PPTX, inspect status and page/paragraph/slide sources, retry older files. Oversized/image-only/malformed indexing must not break downloads; no OCR/transcription.
- [ ] Compare today/tomorrow/next against APP_TIMEZONE schedules, changed time/location and cancellations. Inactive terms/unrelated classes must be excluded.
- [ ] Verify recent/unviewed/undownloaded/saved resources, announcements, lecturer replies and reasoned recommendations with two Student accounts, before/after removal/re-enrollment.
- [ ] Verify Lecturer schedule/lowest-coverage/low-view/low-download/unanswered insights against current cohort aggregates; no named student engagement/roster in provider context.
- [ ] With AI disabled/partially configured, deterministic answers/source search remain available. Only after institutional approval, test a dedicated live-provider key, grounded answers, errors/timeouts/429 and disclaimers. Never expose secrets in frontend config/screenshots/logs.
- [ ] Test malicious file instructions/fabricated citations: only backend-authorized sources navigate, unrelated content remains inaccessible and no SQL/tools/writes are available.
- [ ] Verify last-twenty own answers/delete; another Student/Lecturer/Admin cannot browse them. Make a source private/rename it: historical text must not refresh, current link must be unavailable, new answers cannot reuse old context.
- [ ] Check narrow/mobile layouts, light/dark/system themes, focus/modal containment, Enter/Shift+Enter, cancel, long text and empty/loading/error states.
- [ ] Repeat existing Phase 1–11 manual flows: identity/refresh/Google, review/private files, enrollment, schedules, Q&A, notifications, histories, Admin management and analytics.

See [the 42-point Phase 12 report](PHASE12_REPORT.md) for architecture/security decisions and limitations. Resend transport is implemented after Phase 13, but real-domain delivery is not claimed until manually checked. Deployment/cloud storage, hard OS parser sandboxing, distributed quotas, transcoding, and browser/live-provider acceptance are not claimed complete.

Use this checklist against a dedicated development or release-candidate environment. Record the tester, date, browser, commit/branch reference, API URL, frontend URL, and database name before starting. Never run destructive tests against a production or irreplaceable database.

**Tester:**  
**Date:**  
**Branch/build:**  
**Browser/device:**  
**Frontend URL:**  
**API URL:**  
**Dedicated database:**  

## 1. Fresh setup

- [ ] **SET-01 — Install from a clean checkout**
  - **Precondition:** Supported Node.js 24, npm, and PostgreSQL are installed; no application `.env` files exist.
  - **Steps:** Run `npm ci` in `backend-node` and `frontend`; copy both app-specific `.env.example` files; enter non-secret development values. Do not install Python or FastAPI.
  - **Expected:** Installation completes without replacing the required stack or creating users/resources automatically.
  - **Notes:**
- [ ] **SET-02 — Validate configuration failures**
  - **Precondition:** A disposable environment file is available.
  - **Steps:** In turn try a wildcard CORS origin, non-PostgreSQL URL, dedicated storage path of `.`, and `APP_ENV=production` with the placeholder secret.
  - **Expected:** Backend startup fails with a concise configuration error; no credential or database URL is printed.
  - **Notes:**

## 2. Database and migrations

- [ ] **DB-01 — Migrate an empty database**
  - **Precondition:** Empty dedicated PostgreSQL database.
  - **Steps:** Point `DATABASE_URL` to it; from `backend-node` run `npm run db:deploy`, `npm run db:status`, and `npm run db:validate`.
  - **Expected:** The frozen baseline deploys, Prisma reports current status, and the complete PostgreSQL catalog matches without drift.
  - **Notes:**
- [ ] **DB-02 — Verify migration round trip**
  - **Precondition:** Disposable migrated database with no required data.
  - **Steps:** In the disposable database, first test `0007` to `0006` to head with generated PUBLIC fixtures; verify the downgrade refuses COURSE resources. Separately test `0006` to `0005` to head with generated legacy events only, because that downgrade loses snapshot values. Never perform either round trip against required development data.
  - **Expected:** The latest round trip preserves all Phase 1–9 rows and blocks unsafe audience removal; the older snapshot round trip preserves events with unknown snapshots and no private backfill. Phase 10 records are dropped on an allowed 0007 downgrade. Older migration files are unchanged.
  - **Notes:**

## 3. Authentication

- [ ] **AUTH-01 — Public student registration**
  - **Precondition:** Unique email address.
  - **Steps:** Register through the UI; attempt a direct request containing `role: admin`.
  - **Expected:** Normal registration creates an active student; user-controlled role input is rejected.
  - **Notes:**
- [ ] **AUTH-02 — Login and token lifecycle**
  - **Precondition:** Active student account.
  - **Steps:** Sign in correctly; call `/auth/me`; retry with wrong password, malformed token, expired token, and after clearing browser storage.
  - **Expected:** Correct login succeeds; failures consistently conceal whether email or password was wrong; protected pages return to login.
  - **Notes:**
- [ ] **AUTH-03 — Authentication rate limit**
  - **Precondition:** Low temporary auth limit in a disposable environment.
  - **Steps:** Submit repeated failed logins from one client within the configured window.
  - **Expected:** Requests beyond the limit return `429`, safe detail, `Retry-After`, and `X-Request-ID`; normal access resumes after the window/restart.
  - **Notes:**

## 4. Student role

- [ ] **STU-01 — Student navigation and restrictions**
  - **Precondition:** Signed in as student.
  - **Steps:** Open Dashboard, Library, Saved Resources, and Activity History; directly navigate to lecturer/admin routes.
  - **Expected:** Personal routes work; restricted UI shows Access Denied; matching backend mutations remain `403`/`401` protected.
  - **Notes:**
- [ ] **STU-02 — Student cannot mutate catalog/resources**
  - **Precondition:** Student token and known resource IDs.
  - **Steps:** Attempt category creation, resource creation/edit/archive, upload/delete, and review requests through the API.
  - **Expected:** Every privileged action is rejected and persisted data remains unchanged.
  - **Notes:**

## 5. Lecturer role

- [ ] **LEC-01 — Lecturer-owned workspace**
  - **Precondition:** Two lecturer accounts with separate resources.
  - **Steps:** As lecturer A, list/edit/archive/upload for owned content; try the same IDs owned by lecturer B.
  - **Expected:** Owned operations work; cross-lecturer operations are forbidden or concealed without metadata leakage.
  - **Notes:**
- [ ] **LEC-02 — Lecturer review feedback**
  - **Precondition:** Lecturer owns a rejected resource.
  - **Steps:** Open Resource Details and review history; edit metadata and resubmit.
  - **Expected:** Current rejection reason and immutable timeline are visible only to owner/admin; edit returns resource to pending.
  - **Notes:**

## 6. Admin role

- [ ] **ADM-01 — Administrator tools**
  - **Precondition:** Active administrator.
  - **Steps:** Open Dashboard, Review Queue, Review Detail, and Catalog Management; manage any non-archived resource attachment.
  - **Expected:** Admin tools work and Review Queue remains operationally prominent.
  - **Notes:**
- [ ] **ADM-02 — No public admin registration**
  - **Precondition:** Anonymous browser/API client.
  - **Steps:** Inspect OpenAPI and registration UI; attempt role elevation in registration payload.
  - **Expected:** No public role-management route exists; payload is rejected and no privileged account is created.
  - **Notes:**

## 7. Catalog

- [ ] **CAT-01 — Category lifecycle**
  - **Precondition:** Admin account.
  - **Steps:** Create, edit, and delete an unused category; create a case-insensitive duplicate; try deleting a referenced category.
  - **Expected:** Normal changes persist; duplicates and referenced deletion return controlled conflicts.
  - **Notes:**
- [ ] **CAT-02 — Subject lifecycle and seed**
  - **Precondition:** Admin account and migrated database.
  - **Steps:** Run `seed_catalog` twice; create/edit/delete an unused subject; try duplicate code and referenced deletion.
  - **Expected:** Seed is idempotent; code normalization and conflicts are consistent.
  - **Notes:**

## 8. Resource creation and editing

- [ ] **RES-01 — Create metadata**
  - **Precondition:** Lecturer and seeded catalog.
  - **Steps:** Create resource with normalized title/description and valid classification; try missing/invalid/overlength input.
  - **Expected:** Valid resource starts pending with server-derived uploader/review state; invalid input is explained safely.
  - **Notes:**
- [ ] **RES-02 — Material edit lifecycle**
  - **Precondition:** Approved resource.
  - **Steps:** Edit title or classification as owner.
  - **Expected:** Status returns to pending; current approval fields clear; earlier review row remains.
  - **Notes:**
- [ ] **RES-03 — Archival**
  - **Precondition:** Owned active resource.
  - **Steps:** Archive through the UI; try editing/uploading/restoring as lecturer afterward.
  - **Expected:** API performs archival rather than physical deletion; lecturer cannot mutate/restore archived content.
  - **Notes:**

## 9. File upload

- [ ] **FILE-01 — Supported private upload**
  - **Precondition:** Lecturer-owned non-archived resource.
  - **Steps:** Upload valid PDF, DOC/DOCX, PPT/PPTX, ZIP, and MP4 examples; monitor progress.
  - **Expected:** Files persist under generated private names; API exposes original display metadata only.
  - **Notes:**
- [ ] **FILE-02 — Upload validation and abuse limit**
  - **Precondition:** Disposable resource and configured limits.
  - **Steps:** Try oversized, renamed/spoofed, unsupported, path-like, empty/invalid files, then exceed the temporary upload rate limit.
  - **Expected:** Safe `413`, `422`, or `429` responses; staging is cleaned; no dangling metadata or path escape occurs.
  - **Notes:**
- [ ] **FILE-03 — Attachment deletion recovery**
  - **Precondition:** Attached reviewed resource.
  - **Steps:** Delete an attachment; simulate/observe only in automated tests a persistence failure during deletion.
  - **Expected:** Successful deletion removes row/object and returns reviewed resource to pending; failed commit restores the quarantined object.
  - **Notes:**

## 10. Review, rejection, and resubmission

- [ ] **REV-01 — Approval**
  - **Precondition:** Pending resource with at least one attachment.
  - **Steps:** Approve as admin; attempt approval without an attachment and a stale second decision.
  - **Expected:** Valid approval publishes once; missing attachment and stale decision return conflicts; exactly one immutable row is added.
  - **Notes:**
- [ ] **REV-02 — Rejection and correction**
  - **Precondition:** Pending resource.
  - **Steps:** Reject with fewer than 10 characters, then meaningful feedback; edit as lecturer; re-approve as admin.
  - **Expected:** Short reason is rejected; valid reason persists; correction returns pending; re-approval publishes; full timeline remains.
  - **Notes:**

## 11. Public Library

- [ ] **LIB-01 — Approved-only privacy**
  - **Precondition:** Approved, pending, rejected, and archived resources exist.
  - **Steps:** Browse Library and request each detail anonymously.
  - **Expected:** Only APPROVED + PUBLIC resources/list metadata are anonymous-public. COURSE resources require current audience access; denied content uses non-revealing 404 responses.
  - **Notes:**
- [ ] **LIB-02 — Empty/error states**
  - **Precondition:** Filters with no results; optionally stop backend.
  - **Steps:** Apply impossible filter; retry with API unavailable.
  - **Expected:** Polished empty/error state appears without fake resources or statistics.
  - **Notes:**

## 12. Search, filter, pagination, and sorting

- [ ] **SRCH-01 — Resource query controls**
  - **Precondition:** More than one page of approved resources across categories/subjects.
  - **Steps:** Search title/description; combine category/subject; exercise all allowlisted sorts and page controls.
  - **Expected:** Server-filtered results and counts are consistent; URL query state remains usable.
  - **Notes:**
- [ ] **SRCH-02 — Invalid query protection**
  - **Precondition:** API client.
  - **Steps:** Send page `0`, size `0`/`101`, invalid sort/status, negative IDs, and overlength search.
  - **Expected:** Controlled `422` responses; no raw parser/database error appears.
  - **Notes:**

## 13. PDF preview

- [ ] **PDF-01 — Authenticated inline preview**
  - **Precondition:** Approved resource with genuine PDF and student account.
  - **Steps:** Preview from Resource Details; inspect address/network requests.
  - **Expected:** PDF appears in responsive dialog via temporary Blob URL; JWT is not in URL; response is inline PDF with `nosniff`.
  - **Notes:**
- [ ] **PDF-02 — Preview privacy**
  - **Precondition:** Pending PDF owned by lecturer A.
  - **Steps:** Try anonymous, student, unrelated lecturer, owner, and admin preview.
  - **Expected:** Only owner/admin can preview private submission; failures create neither view nor download history.
  - **Notes:**

## 14. Downloads

- [ ] **DLD-01 — Authorized explicit download**
  - **Precondition:** Signed-in student and approved attachment.
  - **Steps:** Download twice; verify filename/content; try mismatched resource/file IDs.
  - **Expected:** Both transfers succeed and create separate events; ID mismatch is concealed and records nothing.
  - **Notes:**
- [ ] **DLD-02 — Private download authorization**
  - **Precondition:** Pending attachment.
  - **Steps:** Attempt as student, unrelated lecturer, owner, and admin.
  - **Expected:** Student/unrelated lecturer fail; owner/admin succeed under existing rules.
  - **Notes:**

## 15. Download history

- [ ] **DH-01 — Self-scoped history**
  - **Precondition:** Two users with download events.
  - **Steps:** Open Activity History Downloads; search, sort, paginate; try a `user_id` query for the other user.
  - **Expected:** Each user sees only their events; query cannot change scope; storage names/paths never appear.
  - **Notes:**
- [ ] **DH-02 — Retained event after deletion/archive**
  - **Precondition:** Existing download event.
  - **Steps:** Delete attachment and archive resource; reopen history.
  - **Expected:** Event and download-time snapshot remain; current deleted-file metadata/link is unavailable; history does not restore access.
  - **Notes:**

## 16. View history

- [ ] **VH-01 — Explicit view and suppression**
  - **Precondition:** Signed-in user and approved resource.
  - **Steps:** Open Resource Details twice within 60 seconds, then revisit later.
  - **Expected:** First visit records one view; retry/rerender is suppressed; later revisit records another.
  - **Notes:**
- [ ] **VH-02 — Self scope and current visibility**
  - **Precondition:** Two users with views; one viewed resource later becomes pending.
  - **Steps:** Browse/search/sort each history and inspect inaccessible row.
  - **Expected:** Histories are self-only; old timestamp remains but private resource summary/link is absent.
  - **Notes:**

## 17. Saved Resources

- [ ] **SAVE-01 — Save/remove and duplicate handling**
  - **Precondition:** Signed-in user and approved resource.
  - **Steps:** Save from Resource Details; repeat; open Saved Resources; search/sort/paginate; remove.
  - **Expected:** One persistent row exists; duplicate returns controlled conflict; collection updates without an HTTP N+1 pattern.
  - **Notes:**
- [ ] **SAVE-02 — Privacy across moderation**
  - **Precondition:** Student saved an approved lecturer resource.
  - **Steps:** Lecturer edits it to pending; inspect saved list/status; admin re-approves.
  - **Expected:** Relationship remains but no private metadata is returned while pending; item reappears after approval.
  - **Notes:**

## 18. Student dashboard

- [ ] **SDB-01 — Real personal metrics**
  - **Precondition:** Student has known save, view, and download events.
  - **Steps:** Open dashboard and compare counts/recent lists to APIs; create another event and refresh.
  - **Expected:** Saved/download/view/month metrics and recent activity are real, self-scoped, and updated without mock data.
  - **Notes:**

## 19. Lecturer analytics

- [ ] **LAN-01 — Owned aggregate engagement**
  - **Precondition:** Two lecturers with independently viewed/downloaded resources.
  - **Steps:** Open each lecturer dashboard and `/analytics/lecturer`.
  - **Expected:** Status counts, totals, monthly counts, and rankings cover only the current lecturer's resources.
  - **Notes:**
- [ ] **LAN-02 — No student surveillance**
  - **Precondition:** Known student activity on lecturer resource.
  - **Steps:** Inspect UI, response JSON, and OpenAPI schema.
  - **Expected:** No student names, emails, IDs, tokens, or individual event rows are exposed.
  - **Notes:**

## 20. Admin analytics

- [ ] **AAN-01 — Global aggregate metrics**
  - **Precondition:** Mixed users/resources/events.
  - **Steps:** Open admin dashboard and `/analytics/admin`; compare counts to seeded events.
  - **Expected:** Global resource/account/download/view aggregates are accurate; top lists contain approved resources only.
  - **Notes:**
- [ ] **AAN-02 — Review operations preserved**
  - **Precondition:** Pending queue is non-empty.
  - **Steps:** Use dashboard shortcut and complete a decision.
  - **Expected:** Analytics complement rather than replace Review Queue; decision updates operational counts.
  - **Notes:**

## 21. Access-control and security attempts

- [ ] **SEC-01 — File and metadata leakage audit**
  - **Precondition:** API client and several roles.
  - **Steps:** Inspect public/private resource, file, saved, history, analytics, and error responses.
  - **Expected:** No hashes, stored filenames, storage keys/paths, complete tokens, database errors, traceback, or private identities leak.
  - **Notes:**
- [ ] **SEC-02 — Request IDs and headers**
  - **Precondition:** Running API.
  - **Steps:** Call success, validation, auth, 404, 429, and safe simulated 500 paths with valid/invalid `X-Request-ID` values.
  - **Expected:** Safe IDs are preserved, unsafe IDs replaced, response ID correlates with logs, and security headers are present.
  - **Notes:**
- [ ] **SEC-03 — Health/readiness and CORS**
  - **Precondition:** Allowed and disallowed frontend origins.
  - **Steps:** Call `/health` and `/ready`; stop PostgreSQL; test CORS preflight from both origins.
  - **Expected:** Health stays `200`; readiness becomes safe `503`; only configured origins receive credentialed CORS permission.
  - **Notes:**

## 22. Mobile and responsive

- [ ] **MOB-01 — Core pages at mobile/tablet widths**
  - **Precondition:** Browser responsive mode at 320, 375, 768, and 1024 CSS pixels.
  - **Steps:** Check Landing, auth, dashboards, Library, details, forms, lecturer/admin pages, Saved, and Activity.
  - **Expected:** No horizontal page overflow, clipped controls, unreadable cards, or unusable action groups.
  - **Notes:**
- [ ] **MOB-02 — Mobile navigation and dialogs**
  - **Precondition:** Keyboard and touch input.
  - **Steps:** Open mobile navigation and PDF/review/confirmation dialogs; tab, Shift+Tab, Escape, close, and reopen.
  - **Expected:** Focus enters, remains trapped, restores to trigger, and Escape closes; PDF viewport remains usable.
  - **Notes:**

## 23. Light, dark, and system theme

- [ ] **THEME-01 — Theme persistence and contrast**
  - **Precondition:** Browser supports system color preference.
  - **Steps:** Switch light/dark/system across public, auth, dashboard, forms, dialogs, errors, and status badges; reload.
  - **Expected:** Choice persists, system responds to OS changes, focus remains visible, and status is not conveyed by color alone.
  - **Notes:**
- [ ] **THEME-02 — Reduced motion**
  - **Precondition:** OS/browser reduced-motion setting enabled.
  - **Steps:** Navigate between routes and observe loaders/transitions.
  - **Expected:** Motion durations are minimized without hiding loading/status information.
  - **Notes:**

## 24. Restart and persistence

- [ ] **PERSIST-01 — Restart application services**
  - **Precondition:** Created users, resources, files, reviews, saves, views, and downloads.
  - **Steps:** Stop/restart frontend and backend; leave PostgreSQL/storage intact; sign in and revisit data.
  - **Expected:** Durable records and physical files remain; in-process rate counters reset as documented.
  - **Notes:**
- [ ] **PERSIST-02 — Backup validation**
  - **Precondition:** Synchronized database and storage backup.
  - **Steps:** Restore into separate database/storage paths and start a separate validation instance.
  - **Expected:** Readiness succeeds; representative preview/download and metadata relationships work; active developer data is untouched.
  - **Notes:**

## 25. Production build

- [ ] **BUILD-01 — Backend release validation**
  - **Precondition:** Dependencies installed and dedicated PostgreSQL test URL configured.
  - **Steps:** Run Prisma generation, TypeScript checks, strict lint, production build, `npm test`, `npm run test:adoption`, schema/status checks, `npm audit`, and `npm run validate:release` from `backend-node`.
  - **Expected:** All checks pass using only Node/PostgreSQL and without changing the configured development database.
  - **Notes:**
- [ ] **BUILD-02 — Frontend release validation**
  - **Precondition:** Frontend dependencies installed.
  - **Steps:** Run `npm run test:run`, `npm run lint`, and `npm run build`; inspect generated chunks; serve the build and follow the browser smoke sections above.
  - **Expected:** Build succeeds, routes remain lazy, initial entry stays below 500 kB, and Vite emits no chunk-size warning.
  - **Notes:**

## 26. Administrator user management

- [ ] **USR-01 — List, search, filter, and details**
  - **Precondition:** Admin and a mix of active/inactive accounts across roles; enough accounts for pagination.
  - **Steps:** Open User Management; search name/email; filter role/status; sort name/newest; paginate; open Manage.
  - **Expected:** Correct safe account details/counts, loading/error/empty states, and no hashes/tokens. Student/Lecturer/anonymous direct API attempts fail.
  - **Notes:**
- [ ] **USR-02 — Role changes and ownership safety**
  - **Precondition:** Student, resource-free Lecturer, and Lecturer owning an archived or non-archived resource.
  - **Steps:** Promote Student; demote resource-free Lecturer; attempt owner demotion through UI and PATCH. Cancel and confirm changes separately.
  - **Expected:** Only confirmed permitted changes persist; owner demotion returns controlled `409`; resources retain ownership; aggregate account-role counts update.
  - **Notes:**
- [ ] **USR-03 — Administrator protection**
  - **Precondition:** Two administrator accounts.
  - **Steps:** Inspect both administrators, attempt self/other deactivation or demotion, and send `role: admin` for a normal account.
  - **Expected:** Admins are read-only; protected mutations return `409` or schema `422`. No API/UI administrator creation or account deletion exists; bootstrap CLI remains explicit.
  - **Notes:**

## 27. Inactive accounts

- [ ] **USR-04 — Deactivate and reactivate**
  - **Precondition:** Student and Lecturer with signed-in sessions and known resources/events.
  - **Steps:** Deactivate each as Admin; use the old token on protected APIs; attempt login; reactivate and sign in again.
  - **Expected:** Inactive login/protected requests fail; browser session clears with a useful message. Resources/events remain and approved content remains public. Reactivation restores access under normal JWT validity rules.
  - **Notes:**

## 28. History privacy regression

- [ ] **HIS-01 — Private edits and snapshot search**
  - **Precondition:** Student explicitly downloaded an approved resource.
  - **Steps:** Edit its title/classification/attachment as Lecturer; inspect Student history and dashboard; search the new private title/filename and old snapshot text. Repeat for rejected and archived states.
  - **Expected:** Event and original snapshot remain; no new private metadata or link appears; only historical text matches. Current resource/file summaries are null while unapproved.
  - **Notes:**
- [ ] **HIS-02 — Re-approval, deletion, and legacy events**
  - **Precondition:** A snapshot event plus a generated pre-0006 legacy event in a disposable database.
  - **Steps:** Re-approve the resource; delete its attachment; inspect both histories.
  - **Expected:** Re-approval restores current navigation without rewriting old text. Deletion keeps the historical filename. Legacy text is explicitly unavailable, not guessed/backfilled; events remain.
  - **Notes:**
- [ ] **HIS-03 — View/saved privacy**
  - **Precondition:** Student viewed and saved approved content.
  - **Steps:** Make it pending, rejected, and archived with a new title; query/search view history and saved resources; re-approve eligible content.
  - **Expected:** Student view history hides inaccessible current metadata/search matches; saved list/status omit it. Relationships/events persist; re-approval restores approved access.
  - **Notes:**

These entries remain unchecked until actually exercised manually. Automated release validation is complementary evidence, not a completed browser checklist.

## Bug report template

Copy this block for every failed test:

```text
Bug ID:
Test ID:
Role:
Page/API:
Environment/browser:
Steps to reproduce:
Expected:
Actual:
Screenshot/log request ID:
Severity:
Notes:
```

## Phase 10 manual acceptance — not yet executed

Automated tests do not mark these entries passed. Use a migrated development database with explicit test users: Admin, instructors A/B, enrolled Student, pending Student, unrelated Student, and two separate classes plus one shared resource. Do not use real private student records for acceptance fixtures. Record browser/device, expected and actual results, and request IDs with the bug template above.

### Terms, courses, and instructors

- [ ] Admin creates/edits a term; invalid or equal dates and duplicate normalized codes fail clearly; inactive historical terms remain visible.
- [ ] Admin creates a class with subject, term, code, section, and enrollment mode; duplicate term/code/section conflicts; changing referenced term dates or a class's subject/term is blocked.
- [ ] Lecturer creates a class and becomes its instructor; Student creation/direct API attempts fail.
- [ ] Admin assigns two active Lecturers, removes one, and verifies loss of management access. Unrelated Lecturers cannot self-assign or assign other instructors.
- [ ] Admin class filters/search/pagination work across terms, subjects, instructors, and archived status; term management is inaccessible to non-Admins.
- [ ] Inactive accounts lose old-token access; course relationships prevent incompatible Student/Lecturer role changes; Admin accounts remain read-only.

### Enrollment and class lists

- [ ] Only instructors/Admin can see/copy/rotate join codes; rotation invalidates the old code and normalized input works.
- [ ] OPEN_WITH_CODE immediately enrolls an authenticated Student; APPROVAL_REQUIRED shows a safe pending request; CLOSED rejects self-enrollment.
- [ ] Invalid/archived codes fail safely; repeated attempts eventually receive controlled 429 without breaking normal use.
- [ ] Instructor approves and rejects pending requests; unauthorized classes cannot be managed through substituted IDs.
- [ ] Direct enrollment by Student email accepts only an active Student, prevents active/pending duplicates, and surfaces validation/conflict errors.
- [ ] Removal revokes class access; re-enrollment reuses the preserved relationship and restores eligible content.
- [ ] Student My Classes shows active and pending states without join codes, roster data, or peers' engagement; pending users cannot enter the class hub.
- [ ] Lecturer My Classes shows only taught classes, live resource/student/request/question counts, recent activity, next-session or timetable access, and working pagination.
- [ ] Class dashboards show real API data and honest loading/error/empty states; no fabricated totals or announcements.

### Resource audience and cross-class privacy

- [ ] Old resources remain PUBLIC after migration; anonymous approved public metadata and authenticated file behavior are unchanged.
- [ ] Lecturer creates COURSE content for taught classes only; empty/invalid/unrelated associations fail backend validation.
- [ ] Admin approves COURSE content; enrolled Students can discover/open it, while anonymous/unrelated/pending/removed users cannot.
- [ ] One resource serves two classes without duplicated files or duplicate library cards; resource filters retain category/subject/search/sort/pagination behavior.
- [ ] PUBLIC↔COURSE and course-association changes require re-review and preserve previous immutable review events.
- [ ] Exercise direct detail URL, file metadata, PDF preview, download, save/list/status, view recording, and both histories before and after enrollment removal.
- [ ] After removal, saved/current view metadata is hidden, download snapshots remain safe, current links are unavailable, and inaccessible current titles cannot be used for history search.
- [ ] Preview stays authenticated, inline, JWT-free in the URL, and creates no download event; explicit repeated downloads retain separate events.
- [ ] Re-enrollment/re-approval restores current access without rewriting prior history.

### Schedules and announcements

- [ ] Instructor adds/edits/disables a weekly rule; term/date/time boundaries and weekday validation fail clearly when invalid.
- [ ] Compare upcoming sessions in the configured institutional timezone, including local midnight versus UTC and an explicitly selected historical range.
- [ ] Cancel one occurrence and change another's time/location; other weeks remain unchanged; a non-occurrence/out-of-rule date is rejected.
- [ ] Student can read but not modify schedules; unrelated users cannot infer private class schedule details.
- [ ] Instructor creates/edits/pins/archives an announcement; Student sees pinned/recent content and dashboard feed but has no write controls/API permission.
- [ ] Announcements and schedule mutations preserve safe errors and busy states without duplicate submissions.

### Resource questions and notifications

- [ ] Eligible Student asks a resource question, edits their own open question, and replies; another student cannot edit it.
- [ ] Instructor answers, resolves/reopens, pins, and soft-hides posts; retained authorship and hidden reply placeholders behave correctly.
- [ ] Shared COURSE resource discussions stay isolated by explicit class context; forged resource/course/question/reply IDs cannot bypass access.
- [ ] PUBLIC resource discussion uses no class context; audience changes do not reveal or transplant old private conversations.
- [ ] Unanswered attention filters, pagination/search, read-only archived classes, and posting limits behave as documented.
- [ ] Enrollment, announcement, review, and question/reply/resolution events create appropriate safe in-app notifications without cross-class duplicate fan-out.
- [ ] Unread bell, unread-only list, individual read, and read-all work; another recipient's ID cannot be marked.
- [ ] Removing access preserves generic notification history but disables current links; no join code/private text leaks through notifications.

### Engagement, archiving, and regression

- [ ] Instructor/Admin sees SQL-backed class totals, unique Students, monthly activity, resource engagement, and top resources.
- [ ] Repeat views after suppression expires and downloads: total events increase; unique Students do not.
- [ ] Seen/not-seen and downloaded/not-downloaded share the current active-enrollment denominator; named search/filter/pagination and last-activity fields are correct.
- [ ] Removed/inactive students leave the denominator; re-enrollment can restore prior activity. Shared-resource attribution is explained and does not imply a historical originating course.
- [ ] Student and unrelated Lecturer requests for rosters, course analytics, and named engagement fail even via direct API/forged tabs.
- [ ] Global lecturer metrics remain uploader-scoped aggregate; Admin dashboard remains aggregate by default.
- [ ] Admin archives a class: existing eligible approved-content reads work; joins, teaching writes, and normal Lecturer content additions fail; only Admin reactivates.
- [ ] Repeat registration/login/logout, inactive JWT, Admin account protections, catalog, resource CRUD/upload/review, preview/download/saves/histories, and existing dashboards from the earlier checklist.
- [ ] Exercise new pages at mobile/tablet/desktop widths in light/dark/system themes, keyboard-only focus, dialogs, long text, empty/error states, and slow/offline requests.

### Automated evidence and browser limitation

The latest automated release run passed 402 backend tests (317 isolated plus 85 PostgreSQL integration cases), 59 frontend tests, lint, and TypeScript/Vite build. Disposable PostgreSQL checks passed empty bootstrap, populated/legacy preservation, latest downgrade/re-upgrade, guarded unsafe downgrade, startup/OpenAPI, /health, and /ready. These results do not complete any checkbox above.

Supported Windows browser-control initialization was attempted again with the updated Computer Use package. Both supported Node and browser entry points failed before UI observation with `windows sandbox failed: helper_unknown_error: setup refresh had errors`. No unsupported workaround was installed and no live browser workflow is claimed as manually verified.

## Phase 11 — Manual account, identity and security acceptance

Automated test results are recorded separately; every item below intentionally remains unchecked. Use local disposable accounts, never real passwords/tokens in reports or screenshots. Both supported browser-control runtimes failed initialization on this Windows environment; automated DOM/API results do not constitute browser acceptance.

- [ ] Back up development PostgreSQL/private storage, upgrade 0007→0008, confirm existing accounts are verified with unchanged roles/data, and sign in again (old stateless JWTs must fail).
- [ ] Register Student, confirm privileged role input is rejected, confirm no account token/outbox/provider delivery is created, and sign in immediately.
- [ ] Confirm a historical account with null `email_verified_at` can sign in while wrong-password and inactive-account checks still reject access.
- [ ] Confirm the retired verification/resend API and frontend routes are absent and no dead verification controls remain.
- [ ] Verify password-reset outbox files are ignored by Git, not served over HTTP, and protected by local filesystem permissions; production/staging refuses the development provider.
- [ ] Edit full name and verify shell/profile refresh; email/role/status cannot be self-edited.
- [ ] Change password with current proof and confirmation; old password fails, new password works, other devices are revoked and current session remains.
- [ ] Forgot/reset password on known and unknown emails shows neutral UX; valid reset revokes every session and requires fresh login.
- [ ] Confirm expired/reused reset links fail and inactive users cannot recover into an active session.
- [ ] Compare Remember Me OFF/ON across browser restart, absolute expiry and cookie flags; consistently use one localhost hostname.
- [ ] Inspect own session list/device labels, current indicator and expiry; never see another user's sessions or raw tokens.
- [ ] Revoke one session, revoke others and logout all with confirmations; stale JWTs fail on subsequent API requests.
- [ ] Test simultaneous tabs refreshing and logout signaling; focus/API checks clear revoked/deactivated sessions without a refresh loop.
- [ ] Test offline logout warning, reconnect and retry/revoke the session elsewhere.
- [ ] Student submits lecturer request with optional department/identifier; duplicate pending request is blocked, own history/cancellation works, other applicants are not visible.
- [ ] Admin reviews pending/all paginated requests, approves once or rejects with feedback, and both parties receive safe linked notifications.
- [ ] Approval cannot bypass active/pending Student enrollments; resolving enrollment preserves historical rows and approval never auto-assigns instructors.
- [ ] Direct promotion still works when eligible; demotion remains blocked by active teaching assignments or any owned resource (including archived).
- [ ] Without Google configuration, password flows work and Google action is controlled/unavailable.
- [ ] With local test credentials, real Google consent/callback creates a verified Student only; no role can come from provider profile data.
- [ ] Existing-email Google collision does not automatically link; sign into the existing account and explicitly link through Settings with proof.
- [ ] Google linking fails for wrong/revoked initiating session, cancelled/expired/replayed OAuth flow; no secrets/JWTs appear in callback URLs or logs.
- [ ] Linked stable Google identity authenticates its existing EduVault role; explicit Admin linking never creates another Admin.
- [ ] Disconnect Google only with a password fallback/current proof; Google-only accounts first establish password through recovery.
- [ ] Admin security details contain only safe sign-in method/session counts; send-reset never shows a token or selects a password.
- [ ] Admin can revoke a normal account's sessions; all Admin targets remain read-only in normal management.
- [ ] Deactivation blocks password/Google/refresh and stale JWTs; reactivation requires fresh sign-in while learning and course records remain.
- [ ] Confirm cookie-origin/CSRF rejection, strict CORS origins, secure same-site production topology and no raw credentials in logs or PostgreSQL.
- [ ] Review expired identity maintenance dry-run counts; applying to disposable data preserves current sessions, users, identity links, lecturer history and learning records.
- [ ] Check settings/recovery/review screens on narrow/mobile layouts, keyboard navigation, form errors, focus, loading states, and light/dark/system themes.
- [ ] Repeat Phase 1–10 resource visibility, enrollment, schedules, announcements, Q&A, notifications, histories, downloads, PDF preview, analytics, Admin management and review/upload regressions.

## Phase 11 — Automated validation record (2026-09-12/13)

- Historical Phase 11 baseline: **535 passed**: **414 isolated** and **121 PostgreSQL** cases. Its verification-era coverage is retained as history, while current Node regression evidence is recorded in the Phase 13 report. Current coverage includes immediate Student login, legacy null-verification access, neutral recovery, lecturer review, session ownership/replay, concurrent reset/refresh, safe logs/outbox, expired-state maintenance and course-role safeguards.
- PostgreSQL: empty 0001→0008 bootstrap, Alembic check (no drift), legacy unknown/populated snapshots, Phase 10 preservation, all 20 pre-Phase-11 table/column snapshots across safe latest roundtrip, verified legacy users/unchanged roles, and refused unsafe downgrades passed. Composite-key tables are included. Validation uses newly created disposable databases/private storage; normal development data was not migrated.
- Runtime: catalog seed idempotency, isolated FastAPI startup, OpenAPI, health/readiness and localhost smoke checks passed. Python compileall, pip check, all **26** model mappings and **88** OpenAPI paths passed.
- Frontend: **93 tests across eight files** passed, including all 59 prior tests; test TypeScript, lint and production build passed. Account routes remain lazy loaded. Main JS **337.09 kB / 109.51 kB gzip**; Settings **9.23 / 3.20 kB**; Recovery **3.09 / 1.41 kB**; Admin Users **11.31 / 3.53 kB**; Course Detail **24.74 / 6.09 kB**; CSS **47.63 / 8.85 kB**. Bundle sizes are not real-device performance guarantees.
- Security fixes: required server-side JWT sessions; hashed one-use purpose/email-bound tokens; strict refresh-family replay revocation and SQL concurrency tests; transactional Google linking notifications; identity recheck under User lock to close unlink/login race; initiating-session ownership/revocation checks; no email-match auto-link; validation errors without submitted values; exception logs without secret-bearing messages; callback-query redaction; one-retry/single-flight frontend refresh and no false logout on a retried 403.
- Confirmed boundaries: Student-only registration/new Google identity; neither flow elevates role; Admin-only lecturer approval; reset revokes all sessions; deactivated/revoked sessions reject stale credentials and reactivation cannot restore them; Admin tools expose no passwords/tokens; course/resource responsibilities and historical rows are preserved.
- Git/environment: branch `phase-11-account-identity`; only read-only Git inspection, no staging/history operations or commit/push. Revisions 0001–0007 unchanged. Environment/private outbox/uploads remain ignored and untracked (only the existing storage directory marker is tracked). No real OAuth/email credentials were added.
- Browser limitation: the computer-use skill's supported runtime failed Windows sandbox initialization; the supported browser runtime also exited before initialization. No browser acceptance was claimed, and no unsupported workaround was installed. Real Google consent, multi-device/keyboard/mobile/theme acceptance and every manual check above remain unchecked.
- Known limitations: two non-failing upstream deprecation warnings recommend httpx2 (Authlib client and Starlette TestClient); current pinned dependencies pass pip check and all tests. Resend is now available server-side, but this historical Phase 11 record did not perform a live-domain delivery. Strict refresh replay may require fresh sign-in after a lost response or cross-tab race without Web Locks. Offline logout cannot guarantee server revocation. Future proxy logs must omit OAuth callback queries too.

## Phase 13 — Automated migration record (2026-09-15)

- [x] Node clean install and audit: zero reported vulnerabilities.
- [x] Post-repair combined Jest migration suite: 119 tests / 24 suites, including populated 0009 adoption, exact dropped-column-tombstone preservation, strict drift negatives and differential/reference compatibility.
- [x] Node-only release checkpoint: 111 tests / 21 suites, strict lint/types/build, Prisma validation, fresh migration/status/catalog parity, seed idempotency, CLI bootstrap and compiled real HTTP lifecycle. One additional setup regression brings the final combined run's Node subset to 112 tests.
- [x] Actual PostgreSQL cases: 39 across Node and historical comparisons; invocation-owned databases only.
- [x] Frontend: 105 tests / nine files, lint, test types and production build; unchanged source and retained lazy routes.
- [x] Exact authenticated PDF/MP4 bytes and range 200/206/416; no implicit download/view events, safe snapshots/current-access filtering.
- [x] Continuous class learning/removal/re-enrollment lifecycle, SQL-authorized assistant/provider boundary and current-cohort analytics.
- [x] Technical migration/report/adoption docs, retained historical evidence, private data and generated-output ignore rules.
- [x] Read-only Git checks; no staging, commit, push or history changes.

These automated results do not check the manual items below. See [Phase 13 report](PHASE13_REPORT.md) for precise counts, differences and limitations.

## Phase 13 — Manual Node acceptance (unchecked)

- [ ] Back up PostgreSQL and private files; successfully restore into a separate rehearsal environment.
- [ ] Stop all writers, retain the exact secret and absolute storage/outbox paths, dry-run and explicitly adopt the intended 0009 database; verify status and preservation before service switch.
- [ ] Run only the selected backend against the adopted database; verify startup, health/readiness, restart persistence and operational logs.
- [ ] Real browser Student registration with immediate login and no email side effect; password recovery, refresh, logout and multi-tab/session revocation.
- [ ] With a verified Resend sending domain and disposable real recipient, confirm sender/subject/content, neutral forgot/reset delivery, expiry and one-use behavior; never record the key or raw link in test evidence.
- [ ] Real Google consent with dedicated configured accounts: new Student, email collision, explicit linking, revoked session and safe unlink.
- [ ] Admin normal-account management and lecturer requests; Admin targets remain read-only, role/resource/instructor/enrollment guards work.
- [ ] Lecturer class/resource CRUD, instructor/enrollment approval/removal, schedules/overrides/archive and immutable review/resubmission.
- [ ] Student PUBLIC/COURSE catalog/search/save/history and authorized private downloads; verify privacy after enrollment removal and resubmission.
- [ ] PDF renderer with authenticated inline preview; preview creates no history and expired access stops content.
- [ ] Real supported MP4 codecs, full playback, seeking/suffix/open ranges, credential renewal/expiry, resume/restart, removal and re-enrollment. Playback must not record downloads/views.
- [ ] Course-specific Q&A/replies, soft moderation and generic notifications with authorized links.
- [ ] Instructor/Admin analytics including DISTINCT current Student cohorts; Student cannot inspect classmates.
- [ ] PDF/DOCX/PPTX indexing and safe retry/failure; deterministic assistant with generation disabled; private answer history/current links.
- [ ] If explicitly configured, live AI provider timeout/fallback and source presentation; approve external-processing/privacy settings first.
- [ ] Keyboard/focus, mobile/tablet, light/dark/system themes, loading/empty/error states and all prior Phase 1–12 manual regressions.

Supported browser automation failed Windows initialization. No real-browser acceptance or live-provider verification is claimed, and no unsupported workaround was installed.
