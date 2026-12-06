# Local trips, memories, friends and updates

Implemented in `C:\dev\no-name`. Backend integration is explicitly deferred by the user.

## Working features

- Expo Router navigation: Map, Trips, Friends; separate create/edit trip, trip detail, memory editor and Updates routes.
- Existing map, 3D switch, profile sheet and authentication remain available.
- Trips: create, list, open, edit name/dates, prepare invitation usernames, and soft-delete.
- Memories: select a library photo OR capture with the camera, preview, add/edit caption, replace photo, attach/remove current location explicitly, save and soft-delete.
- Photos are copied to the app-private document directory as JPEG files. SQL holds relative filenames and metadata. Original library files are never overwritten/deleted.
- Trip creation and metadata edits work without network after reaching the authenticated UI. User-generated data remains on the phone across app restarts.
- Friends: validate username syntax, save an unsent request intent, list queued requests, cancel them. No confirmed friend is fabricated.
- Updates: actual local-save events, unread indicator/filter, open related trip, mark one/all as read with persisted state.
- Android photo-picker recovery: source/trip/edit context is stored before launching the external picker; the Trips screen offers Resume photo selection, and the editor checks ImagePicker.getPendingResultAsync. Unsaved image-picker/cache files are not claimed as a committed memory.

## Storage and ownership

`files/SQLite/no-name-local.db` uses SQLite with WAL and parameterized queries.

Tables: profiles, trips, memories, trip_invites, friend_requests, notices, outbox and photo_drafts.

Every query is scoped to normalized backend URL plus authenticated user ID. Trip and memory writes check local ownership. This is local isolation, not a substitute for future backend authorization.

Profile username/display name are mirrored into SQL from the existing ProfileProvider; the existing profile JSON/avatar cache is preserved for compatibility. Auth tokens remain exclusively in the existing SecureStore flow, not the trip database.

Media files live in `Paths.document/trip-media/<encoded-account-scope>/<uuid>.jpg`. Absolute paths are reconstructed at runtime.

## Atomic saves and disk full

- An exclusive SQL transaction commits the entity, pending operation and local notice together. Failure rolls the whole transaction back.
- A photo is converted/copied first, then referenced by the SQL transaction. SQL failure removes only the uncommitted copy. No success navigation occurs before the commit.
- Free-space preflight reserves 512 KiB for SQL/WAL metadata. It is not a guarantee: actual filesystem and SQLITE_FULL failures are handled too.
- If full, saving is canceled and the UI says Nothing saved. Existing content and original library photos remain untouched.
- Orphan cleanup runs at startup only for app-owned UUID JPEGs that have no SQL reference. Both current memories and older pending outbox payloads protect their files.
- Deletes currently create tombstones and hide data. Pending files are retained; deletion does not currently promise to reclaim their storage. Do not evict unuploaded content automatically.
- Closing/deleting app data or uninstalling can remove unsynchronized files. This local copy is not a server backup.
- Logout retains account-scoped unsynchronized trip data so local sign-out does not destroy pending work. Other signed-in accounts cannot query it through the app.

## Intentional API boundary

The outbox is a durable local record of intent. Each operation has a stable UUID and local entity revision. Nothing consumes it over the network yet.

Not implemented: actual username search/account verification, transmitting/receiving friend requests, Accept/Decline of real incoming requests, granting membership, shared updates, image uploads, push notifications, PCP WebSocket rooms, PowerSync integration, server versions, conflict resolution or automatic server sync.

No endpoint or remote payload contract was invented. When API contracts arrive, map local intents to authorized API operations, add server acknowledgement/state transitions and idempotency, and define conflict policy before enabling delivery. Do not send these local payloads blindly as remote DTOs.

Invitations are unsent username drafts; they grant no access. A friend request remains queued, never accepted, until a future server confirms it.

`local_version` is a device-side revision, not an auth session version or authoritative server version.

The existing AuthProvider still validates restored credentials with the server. Cold-start offline authentication is not added here. Trip recording/background GPS, real route replay, video memories and downloaded offline maps are also outside this implementation. Existing replay remains clearly labeled synthetic demo data.

## Native configuration

- Added SDK-compatible expo-sqlite and expo-crypto.
- Added SQLite config plugin, enabled camera photo permission, kept microphone permission blocked and expanded photo permission wording to cover trip memories.
- Rebuild native development apps after these changes. Expo Go is not the target because Mapbox requires the development build.
- Windows config plugin selects installed CMake 3.31.6/Ninja 1.12 and hashes long object paths to avoid the reproduced 260-character native build failure. Install that CMake version through Android SDK Manager on another Windows development machine. Other host platforms retain their default toolchain. Generated native files are not maintained manually.

## Validation

- `npx tsc --noEmit`
- `npm run lint`
- `npm test`
- New SQLite tests use actual SQLite: atomic commits, full-disk rollback, account/backend isolation, persistence across close/reopen, duplicate create IDs, tombstones, pending-file protection, invitation drafts, friend-request cancellation and notification read state.
- Media tests cover separate camera/library entry points, permissions, cancellation, disk full before/during copy, cleanup, relative scoped paths and preservation of originals.
- Android native build succeeded and installed. Manual tests created a clearly named Local UI test trip and saved an emulator camera image; SQLite and the private JPEG were inspected. These local test records are not uploaded.
- Physical-device/iOS camera behavior, real backend sharing and full recovery through every OS/process-kill scenario need separate validation.
