# Changes

## Issues Found
- Caching was implemented directly in backend/src/index.js using a single in-memory Map with mixed route logic.
- Cache key strategy was inconsistent: a shared global key for list data and ad-hoc per-item keys.
- Cache interacted with DB queries unsafely by storing unresolved Promises in cache.
- No invalidation was performed after writes, causing stale list and detail responses.
- Null results were cached for task detail lookups, causing persistent incorrect responses.
- No TTL or cleanup existed, so cache growth was unbounded (memory leak risk).
- Error handling swallowed exceptions and often returned no useful response.
- Status codes were inconsistent (200 for create/delete and not-found cases).

## Fixes Implemented
- Added a dedicated cache service layer at backend/src/services/cacheService.js.
- Implemented namespaced keys:
  - tasks:list
  - task:{id}
- Added TTL for all cache entries (default 30s) with periodic cleanup for expired keys.
- Fixed async flow so DB calls are always awaited before caching.
- Prevented caching of null/undefined responses.
- Refactored GET /tasks and GET /tasks/:id to use safe read-through caching.
- Added validation for task IDs and payloads with explicit 400 responses.
- Added invalidation on write paths:
  - POST /tasks: invalidates tasks:list and refreshes task:{id}
  - PUT /tasks/:id: invalidates tasks:list and refreshes task:{id}
  - DELETE /tasks/:id: invalidates tasks:list and removes task:{id}
- Added PUT /tasks/:id endpoint to support update flow and update invalidation requirement.
- Improved error handling with consistent JSON error responses and logging.
- Corrected HTTP status behavior:
  - 201 for create
  - 204 for delete
  - 404 for missing resources
  - 400 for invalid inputs
  - 500 for server failures

## Why These Improvements Work
- Namespaced keys isolate cached objects by resource type and ID, eliminating accidental key collisions.
- Read-through caching with awaited DB calls ensures resolved, correct data is cached and returned.
- Invalidation on mutations preserves consistency between cache and database.
- TTL + cleanup bounds memory usage and limits stale response lifetime.
- Skipping null caches avoids long-lived incorrect not-found state.
- Uniform error/status handling makes API behavior predictable for frontend consumers.
