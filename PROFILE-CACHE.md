# Profile cache and pastel map UI

Implemented in `C:\dev\no-name`.

## Storage

- `src/profile/profile-cache.ts` stores `profile.json` and one avatar JPEG under `Paths.document/profiles/<encoded-backend-url>/<user-id>/`.
- JSON stores the validated profile, a relative avatar filename, and cache timestamp. No access or refresh token is stored here. Tokens remain in SecureStore.
- A temporary JSON file replaces the previous metadata file. Avatar downloads use a new filename; the previous avatar is removed only after the new download is ready and metadata has been saved.
- Broken/missing cache is a cache miss. A missing avatar uses the user's initial. Failed downloads retain the old avatar and discard partial files.
- Logout removes the current user's cache and invalidates in-flight writes. Server logout failure retains the session/cache; explicit local sign-out is available separately.
- `ProfileProvider.tsx` loads cached data first, refreshes profile/avatar in the background, and exposes local-save/connection feedback. Successful profile edits update cache. Selected avatar files are copied only after backend upload confirmation.
- Cache identity uses the already authenticated session's user ID or JWT `sub` only as a namespace. Decoding `sub` never authorizes requests. If unavailable, the existing token-validation endpoint supplies identity.

## UI

- `src/map/street-style.ts` uses real Mapbox Streets v8 geometry with cream land, mint parks, blue water, peach main roads and sparse street labels.
- `MapViewport.native.tsx` uses a TextureView on Android so React Native UI can overlay the map. Foreground location updates stop in background; no background tracking was added.
- `MapScreen.tsx` adds avatar/profile entry, recenter, map retry/loading, and a clearly labeled synthetic replay preview.
- `ProfileHome.tsx` presents a dismissible profile sheet with swipe handle, profile editing, avatar selection/upload and existing server/local logout choices.
- Auth diagnostics is no longer mounted in the application layout. The Expo development client's own Tools control is unrelated; development avatar positioning avoids it.

## Boundaries

- Profile caching does not enable offline authentication. AuthProvider still validates restored sessions with the backend before opening the authenticated UI.
- Backend remains the source of truth. Offline profile edits, queued uploads, offline maps and actual trip recording/sync are not implemented.
- Replay is explicitly synthetic sample data, with no assertion that the user traveled the displayed route. No trip endpoints or photo associations were invented.
- Avatar GET URLs expire after 300 seconds according to the supplied backend contract. Downloaded image bytes are kept locally, not the signed URL.
- No avatar version field exists in the supplied contract; avatar is refreshed on profile load/manual refresh and successful upload. No ETag/version backend behavior is assumed.
- App data deletion/uninstallation can remove cached files. This is a replaceable local copy, not a backup.

## Verification

- TypeScript and ESLint checks.
- Existing auth/profile/storage tests plus cache tests for persistence, account isolation, failed/partial downloads, concurrent updates, invalid metadata, missing files and logout during download.
- Android emulator: pastel map, avatar marker, profile sheet, replay progression and files in app-private document storage were inspected. Device restart and physical iOS/device behavior require separate validation.

## 3D map toggle

The floating 3D switch defaults to off. On enables Mapbox DEM terrain at actual elevation scale, building extrusions where height data exists, and a 55-degree camera tilt. Off removes elevation/extrusions, returns to top-down, and disables tilt gestures. Recenter and demo replay respect the selected perspective. The selection stays in screen memory and resets after reopening; no persistence preference was requested. This retains the pastel map, not satellite imagery. Terrain availability depends on Mapbox connectivity and data.
