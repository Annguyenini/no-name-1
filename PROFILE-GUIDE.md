# Profile and avatar

Home now loads GET /users/me after login/server session validation. Only a 404 opens the creation form. Other errors show Retry while preserving account controls.

## Profile

- Enter username and display name separately. Username: 6–10 ASCII letters/digits. No fabricated display name.
- Create sends only username and display_name to POST /users/create-profile.
- A 409 triggers GET /users/me: load an existing profile, or show a conflict if it is still missing.
- Username is read-only after creation. Save display name sends only display_name; empty strings are allowed by the supplied contract.
- Runtime parsers check profile fields and temporary URLs. avatar_properties is unknown and preserved verbatim, including null. No width/height/crop/schema is added.

## Avatar on Android/iOS

1. Choose a photo. A cache JPEG is prepared at compression 0.85 (a frontend choice, not a server requirement). Empty files and prepared files over 5 MiB are rejected and cleaned up.
2. Preview it, then Upload avatar. GET /users/avatar/upload-url obtains authorization. The actual JPEG is PUT directly to that signed URL, with Content-Type image/jpeg and no Supabase Authorization header.
3. PATCH /users/avatar/validate-upload sends the current avatar_properties unchanged. A successful response updates profile UI and reloads GET /users/me/avatar.
4. Signed GET URLs expire after 300 seconds. The UI does not persist them, and image failures have a fallback/reload action.

A JPEG is temporarily stored in the app cache; the durable image lives in server-managed S3 storage. SecureStore is only for auth credentials. Generated cache files are removed after successful upload/discard/preparation failure.

## Retry and uncertainty

The selected upload remembers its signed URL and whether PUT succeeded. Retry reuses that pending upload until its locally tracked five-minute lifetime expires. The local clock is not authoritative; the server remains authoritative.

If confirmation fails or its response is lost, the backend may already have completed it. Reload profile/avatar and visually inspect the saved avatar; the client cannot prove which upload completed because no upload ID/hash contract was supplied. The selected preview and saved avatar are displayed separately. No automatic success is invented.

Discard removes the local JPEG, not the server pending record. A new upload URL may return 500 until an old pending upload expires. Backend restarts also lose pending records. There is no cancellation endpoint in the contract.

The provided API contract says valid JSON is accepted for avatar_properties, so an existing null is sent as JSON null. Verify that the deployed server's HTTP body parser accepts this; if it does not, clarify the backend contract rather than inventing metadata.

## Scope

Auth implementation is unchanged. Users API calls reuse existing refresh/retry. Existing logout and explicit local cleanup remain in the account section and are disabled during profile writes/uploads. Browser image selection is explicitly unsupported in this initial native helper; the existing auth storage policy is unchanged. Public-profile/avatar API wrappers exist but no browsing UI is added. No username editing or crop editor is added.

## Run

From the Expo project: npm start. Open a compatible Expo Go on the phone (including the required Tailscale connectivity). Rebuild custom development clients after installing native packages/config plugins. Only photo selection is configured; camera and microphone permissions are disabled for the image-picker plugin.

## Verify

npm run test:profile
npx tsc --noEmit
npm test

The profile tests mock network and native file/image adapters and exercise API contracts, upload state, and basic UI behavior. They do not prove live S3 access, actual native permissions/JPEG conversion, or device layout. The pre-existing provider UI tests have outdated startup expectations; do not attribute those existing failures to profile without inspecting them.

Manual: existing profile, missing profile, invalid/taken username, empty display name update, cancelled photo picker, oversize JPEG, upload/confirmation failures, pending/expired uploads, avatar GET failure, logout, and offline handling.

## Explicit photo-permission flow

Choose a photo checks existing ImagePicker media-library permission first. Granted or limited (selected-photo) access is sufficient. If access is absent and canAskAgain is true, requestMediaLibraryPermissionsAsync(false) is called. A denial stops before the picker and upload authorization. Permanent denial displays Open Settings, including a readable fallback when the settings app cannot be opened. Returning from Settings does not auto-upload; choose the avatar again to recheck permission.

This permission step is a user-requested UI policy, not a backend requirement; modern system photo pickers do not inherently require broad library permission. The app does not enumerate or upload the library and does not add camera or expo-media-library. Existing app.json photo text remains valid; camera and microphone permissions remain disabled. Permission UI still needs Android/iOS device verification.
