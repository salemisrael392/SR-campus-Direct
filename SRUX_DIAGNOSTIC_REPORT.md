# SRUX Timetable Integration Diagnostic Report

**Audit date:** 2026-11-19
**Scope:** Read-only implementation, history, runtime, and test audit. No application, configuration, database, or test files were changed. This report is the only file created.

## 1. Executive Summary

The catalogue failure is reproduced and its immediate cause is confirmed. The backend requests `https://www.srux.in/timetable_options.json` using HTTPX with redirects disabled. During this audit, that URL returned **301 Moved Permanently** with `Location: https://srux.in/timetable_options.json`. HTTPX raises on that 301; the service catches the HTTP error and converts it to the exact message shown in the UI: “SRUX is temporarily unavailable or returned invalid data.”

Following that redirect produces **200 OK**, `application/json`, and a catalogue that passes the current backend catalogue-shape/filtering logic (30 degree entries and 436 valid batch IDs). Thus, the currently observed problem is the upstream canonical-host redirect combined with the client’s `follow_redirects=False`, not a malformed catalogue or an authentication failure.

There is a separate local-development caveat: the active frontend at port 3000 is allowed by backend CORS, but a request from port 5173 receives `400 Disallowed CORS origin`. This is not the cause for the currently running frontend on port 3000, but it can prevent API calls if the app is opened from 5173.

## 2. Complete Request Flow

1. **Registration and login**
   - `POST /api/v1/auth/register` is implemented by `register()` in `backend/app/routes/auth.py`. It creates a student account and returns `_issue_auth_response()`, which creates a signed access token.
   - `POST /api/v1/auth/login` verifies the stored password and returns the same token response.
   - `AuthModal` posts to `${API_URL}/auth/register` or `/auth/login`, requires `access_token` and `user` in the response, and passes them to the application callback.
   - `App.tsx` stores the token in browser local storage and application state. Its API base is `VITE_API_URL` or `http://localhost:8000/api/v1`.

2. **Opening the official timetable manager**
   - `UploadScheduleModal` calls its `loadOptions` prop when opened.
   - `App.tsx` supplies `loadSruxOptions()`, which sends an authenticated `GET ${API_URL}/srux/options` request and reads a JSON `detail` on non-2xx responses.

3. **Local FastAPI route**
   - `backend/app/main.py` includes the SRUX router under `settings.api_prefix`, which is `/api/v1`.
   - `GET /api/v1/srux/options` in `backend/app/routes/srux.py` requires `get_authenticated_user_id` from `backend/app/routes/timetable.py`.
   - That dependency requires a bearer token and validates its JWT claims. Missing or invalid tokens receive 401. It does not impose a role restriction on this endpoint.
   - The route calls `fetch_options()` and wraps success as `{"degrees": [...]}`. A `SruxError` is mapped to HTTP 503 with its message as the response `detail`.

4. **External request and catalogue parsing**
   - `fetch_options()` in `backend/app/services/srux.py` calls `_fetch_json(OPTIONS_URL)`.
   - The external URL is `https://www.srux.in/timetable_options.json`; timeout is 8 seconds and the body cap is 2 MB.
   - The expected JSON shape is a top-level object whose degree keys contain year objects, whose year keys contain arrays of batch strings. The parser filters invalid/empty entries and rejects a catalogue with no usable options.
   - On success, the frontend stores `response.degrees`. On failure, it displays the error and leaves `options` empty, so “No timetable options available” also appears.

## 3. Root Cause Analysis

**Confirmed: redirect rejected by the backend HTTP client.**

- `backend/app/services/srux.py` configures HTTPX with `follow_redirects=False` and calls `response.raise_for_status()`.
- The actual initial response to the configured URL was 301, not a JSON response. `raise_for_status()` raises `httpx.HTTPStatusError`.
- `_fetch_json()` catches HTTPX errors and raises `SruxError("SRUX is temporarily unavailable or returned invalid data.")`.
- The route maps this to HTTP 503. The frontend displays that `detail` and, since no `degrees` response was stored, also renders the empty catalogue state.

This sequence reproduces the reported message exactly. It is not a JSON decoding or schema-validation failure in the current observed request.

## 4. Evidence

### Project code

- `backend/app/services/srux.py:12-16` — configured external base URL, options URL, and timeout.
- `backend/app/services/srux.py:36-77` — bounded HTTPX request, disabled redirects, status check, and conversion of HTTP/JSON errors to the reported message.
- `backend/app/services/srux.py:87-137` — catalogue structure validation and batch filtering.
- `backend/app/routes/srux.py:37-40,397-409` — SRUX errors become 503 responses; options route returns `degrees`.
- `backend/app/routes/timetable.py:52-74` — bearer-token validation for SRUX access.
- `src/App.tsx:66-70,1448-1483` — local API base and authenticated options request/error handling.
- `src/components/UploadScheduleModal.tsx:141-181,356-364,496-506` — options loading, error presentation, and empty state.

### Observed local runtime

- The existing backend and frontend processes were already running; no servers were started or stopped.
- `GET http://127.0.0.1:8000/` returned **200**.
- `GET http://127.0.0.1:8000/api/v1/health` returned **200** with database status `configured`. This health response does not establish a successful database connection.
- An unauthenticated, read-only `GET /api/v1/srux/options` returned **401 Authentication required**, as expected. No real student token was used, so an authenticated HTTP request to this route was not made.
- Invoking the production `fetch_options()` function from the backend virtual environment returned the exact generic `SruxError` shown by the UI.
- HTTPX against the configured URL returned **301**, `text/html`, with `Location: https://srux.in/timetable_options.json`.
- Following the redirect returned **200**, `application/json`, 14,523 bytes. The JSON is an object with 30 degree keys. Applying the existing catalogue filtering logic to this payload yielded 30 degree groups and 436 valid batch IDs.
- A separate direct fetch that follows redirects also returned 200. Its result confirms that the final catalogue is currently reachable and has a usable structure.
- The running Vite process uses the default API base (`VITE_API_URL` was not set in its process environment).
- CORS preflight from `http://localhost:3000` returned **200** and allowed the origin. From `http://localhost:5173`, it returned **400 Disallowed CORS origin**. The active Vite process was on port 3000.
- Uvicorn stdout/log history was not available through the runtime inspection tools. The failure was nevertheless reproduced by directly invoking the exact backend service function.

### External data interpretation

The current canonical URL’s JSON matches the parser’s expected nested structure. The response is not empty and does not exceed the service’s response-size limit. The decisive failure occurs before JSON parsing: the first 301 is treated as an error.

## 5. Authentication Findings

- Registration returns a signed access token and user object; registration assigns role `student`. The current runtime reports email verification is disabled, so registration is not blocked by the verification policy.
- Login also returns a token. The frontend validates the response, saves the token, and uses it in authenticated API requests.
- The options route accepts a valid JWT subject and does not require surveyor/admin permissions. A newly registered student account is therefore authorized by the inspected route logic.
- The unauthenticated runtime request’s 401 confirms that the authentication gate is active.
- Backend auth tests confirm registration returns a token and student role, and that `/auth/me` accepts a token. They do not make a live request to SRUX.
- The actual student account/session was not used or inspected. The report therefore cannot attest to a particular browser token’s presence, expiry, or validity. The external redirect failure is independently reproduced after the service begins its external fetch.

## 6. SRUX External Service Findings

- **Requested URL:** `https://www.srux.in/timetable_options.json`
- **Observed first response from HTTPX:** 301 Moved Permanently, HTML content type, redirect to `https://srux.in/timetable_options.json`.
- **Observed response after following the redirect:** 200 OK, JSON content type, valid-looking catalogue accepted by the project’s current filter logic.
- The service’s 8-second timeout was not the failure observed in this run.
- No authenticated SRUX subscription, import, refresh, or database write was performed.

## 7. Regression Analysis

- The current repository head is `5708934` (`Build campus map, survey workflows and navigation`, 2026-11-18); the SRUX integration commit is `7b8712b` (2026-11-05).
- The SRUX service, SRUX route, SRUX service tests, and `UploadScheduleModal` have no changes between the integration commit and current head. The service’s disabled-redirect behavior was already present in the integration implementation.
- Since that integration, authentication changes added user roles/profile fields; registration still returns role `student`. The SRUX options route does not use a role-specific dependency.
- `backend/app/config.py` now resolves `.env` relative to the backend directory; the observed runtime settings are `/api/v1`, development mode, `http://localhost:3000` as the frontend origin, and email verification disabled. The API URL and frontend SRUX options request pattern match the original integration.
- `backend/requirements.txt` only gained `python-multipart` relative to the integration commit. HTTPX remains pinned to `0.28.1`, which is the installed version.
- No recent application code change was found that explains the 301 handling regression. The evidence points to the external host’s current canonical-host redirect exposing an existing assumption in the client. Whether or when SRUX changed its redirect behavior cannot be determined from local Git history.
- The port-5173 CORS rejection is a separate configuration/runtime concern; port 3000 is allowed and is the currently running frontend.

## 8. Test Results

Executed from `backend/`:

```text
AUTH_SECRET_KEY=test-secret .venv/bin/python -m pytest -q \
  tests/test_srux_service.py tests/test_auth.py tests/test_timetable.py
```

**Result:** 44 passed, 7 warnings. Warnings were a Starlette/httpx TestClient deprecation and short test-only JWT-key warnings.

Interpretation:

- The SRUX service tests pass because their external-fetch function is mocked; they test catalogue parsing and validation, not current live redirect behavior.
- Authentication and timetable tests pass against their temporary test databases; they do not prove an actual student’s current token works against the running server.
- No SRUX options route test was found in the repository.
- The live service-level request did reproduce the reported failure; following the redirect demonstrated the currently valid external catalogue.
- No frontend test runner is configured in `package.json`; frontend response handling was inspected, not exercised with an authenticated session.

## 9. Recommended Fix

Do not change authentication, registration, timetable records, or catalogue parsing for this failure.

The smallest targeted correction is in `backend/app/services/srux.py`: use the observed canonical SRUX base URL `https://srux.in` for `SRUX_BASE_URL`, retaining bounded responses and redirects disabled. `SRUX_BASE_URL` also constructs per-batch timetable URLs, so this should be verified against both the options and timetable endpoints before release.

An alternative is to follow redirects only when the redirect target is explicitly allowlisted to the SRUX canonical host. Avoid enabling unrestricted redirects without host validation.

Add a regression test for the observed canonical redirect/URL behavior and an integration check confirming that both the options catalogue and a public timetable response parse successfully. The change is not implemented in this audit.

Separately, if developers run the frontend on port 5173, configure the backend’s allowed frontend origins to include that exact origin. The currently running port-3000 setup already passes CORS.

## 10. Risk Assessment

- **New imports:** Options loading fails, and preview/import validation calls `validate_selection()`, which fetches the same options endpoint. A new subscription therefore fails before database writes.
- **Existing subscriptions and classes:** A failed refresh fetch occurs before timetable synchronization. The refresh handler marks a subscription `stale` and records an error/check time on a 503; existing imported class records are not synchronized or removed by that failed request.
- **Unsubscribe and local timetable data:** These are separate application operations and are not implicated by the catalogue GET failure.
- **Production impact:** Any environment receiving the same redirect will reject options and likely fail operations that use the same `www` base. Confirm the redirect and canonical host from the production backend network before deploying a fix.
- **CORS:** Running the frontend from port 5173 can block browser access before the SRUX route is reached. This does not affect the current port-3000 server observed here.
- No database records, migrations, secrets, or user credentials were accessed or modified during this investigation.

## 11. Unresolved Questions

- Was the `www` URL previously returning 200 directly, and when did it begin redirecting? Historical external responses or SRUX operator confirmation are unavailable.
- Does the per-batch timetable path redirect to the same canonical host? The service constructs that URL from the same base constant, but this audit did not fetch a timetable body.
- Does the affected student’s browser hold a current token, and is their running frontend actually served from port 3000 or 5173? No student credentials or live token were used.
- Backend stdout logs were unavailable, so no request ID or historical HTTP status from the user’s original failing attempt could be correlated.
