# Map and onboarding implementation checkpoint

## Approved scope (2026-11-18)
- Approved design: Playful sky, English UI, sky/cobalt/yellow/peach palette,
  rounded typography and compact centered rectangular dialogs.
- Reference: C:/Users/phamn/.codex/visualizations/2026/11/15/01a1dc97-d6c1-7e81-bdff-39629933d834/no-name-playful.html
- Welcome -> existing email auth -> profile name/username -> optional avatar -> globe.
- Foreground location only. Denied access keeps the map locked. Actual coordinates
  are required before the local map opens. No trip, background tracking, GPS upload,
  social login, offline downloads or new backend/database contracts.
- User explicitly prohibits unapproved add-ons and invented information/permissions.

## Baseline
- Expo 58.0.23 / React Native 0.88.1, existing Expo Router and auth/profile API.
- Existing uncommitted changes: package.json, package-lock.json, eslint.config.js.
  Preserve these ESLint changes.
- Existing avatar picker/upload flow is reused.

## Implemented
- Installed @rnmapbox/maps 10.3.18, expo-location ~58.0.22 and
  expo-dev-client ~58.0.21 via Expo install (see package.json for exact ranges).
- Welcome UI, centered auth forms, Nunito font bundled with OFL license,
  sourced Natural Earth decorative globe, cobalt buttons and English text.
- ProfileScreen preserves existing management behavior and adds onboarding mode:
  initial GET /users/me success enters map; only 404 opens creation; name/username
  creation leads to optional avatar; Skip never requests photo permission/uploads.
- Auth API paths, token persistence, refresh, avatar upload contracts unchanged.
- Native Mapbox satellite-streets-v12, globe projection, DEM terrain at 1x elevation,
  location dot and initial camera flight. Pan/zoom/rotate/pitch enabled only after fix.
- Foreground permission and location subscriptions, Settings recheck, location-off,
  timeout/error states, stale callback rejection and background/unmount cleanup.
- Approximate fixes accepted, with a wider initial camera view.
- No GPS server writes, route recording, background tracking or offline download.
- Explicitly disabled background/motion/temporary-full-accuracy declarations;
  camera and microphone blocked in Android's merged manifest.
- Added .env.example and development-only eas.json. No invented bundle/package IDs.
- .env.local.txt was renamed to .env.local after finding Windows' extra extension.
  User subsequently saved the token. Presence and pk. prefix verified; a request to
  the official Mapbox satellite-streets-v12 style returned HTTP 200.
  No token values have been printed. .env.local is gitignored.

## Validation (2026-11-18)
- TypeScript: passed.
- Lint: no errors; existing require/duplicate-import/unused-type warnings remain.
- Tests: 62 passed, 0 failed (auth/storage/profile plus onboarding/location tests).
- Expo web static export: passed.
- iOS and Android Hermes/Metro JS exports: passed; outputs under .expo/native-export.
  These are JS bundles, NOT signed native builds or proof of native SDK compatibility.
- Expo config introspection: foreground location description present; background and
  motion descriptions absent; Android CAMERA/RECORD_AUDIO explicitly marked remove.
  Introspection synthesizes default identifiers internally; those were NOT saved.
- Expo Doctor: 19/20 checks passed. Existing Expo packages lag current SDK-recommended
  patch releases (expo-web-browser also has a minor mismatch). No blanket upgrades,
  audit fixes or SDK migrations performed under this approved scope.
- Browser smoke check hits the existing SecureStore-unavailable error on web before
  app screens. SecureStore is native-only; web auth/storage was not broadened.
  Visual/native GPS/terrain/gesture testing still needs an actual development build.

## Small prerequisite fixes
- RN 0.88 TextInput ref type in SignIn.
- Existing app-tabs nullable color scheme / web ref typing.
- Removed duplicate identical TokenValidationResponse interface.
- Web color-scheme hydration uses useSyncExternalStore.
- Hoisted existing profile Action component; added explicit retry loading state.
- Updated stale tests from /auth/signin and /auth/signup to the pre-existing actual
  /auth/sign-in and /auth/sign-up contracts, and startup-effect expectations.
- Existing ESLint lockfile churn remains; new dependency lockfile changes are generated.

## External setup still required
- Mapbox public token is now configured locally and validated. Configure the same
  public variable in the chosen EAS build environment before cloud bundling; do not
  assume gitignored .env.local will be uploaded.
- User chose iPhone first and Expo owner no-name-v1 (written to app.json).
- EAS CLI whoami succeeded. Linking via `eas init --non-interactive` was NOT run:
  its execution approval was rejected. Do not retry without renewed authorization.
- iOS bundle identifier com.nampham2.noname is PROPOSED ONLY, pending user approval.
- User has no confirmed active Apple Developer membership. Physical iPhone EAS
  distribution requires signing/provisioning; do not buy or register anything.
- Android package name remains unset; user chose iPhone first.
- Native build/device validation before claiming iOS/Android compatibility.
- No production upload, publishing, account creation or paid service provisioning.

## Resume here
1. Local Mapbox setup is complete; token check HTTP 200. Do not print the token.
2. Owner is no-name-v1. Await bundle identifier approval, EAS linking authorization
   and confirmation of an active Apple Developer membership before iPhone build.
   Do not use Expo's synthesized com.anonymous defaults as user-approved identities.
3. Configure/link EAS and build the development client with the user's signing setup.
4. Restart Metro with `npx expo start --dev-client` after env/native changes.
5. On iOS AND Android verify: fresh auth, server errors, existing profile, optional avatar,
   canceled/denied/limited photo access, foreground location allowed/denied/permanently
   denied, Settings return, GPS disabled, slow/no fix, approximate position, map network
   errors, camera transition, terrain at mountain locations, pan/zoom/rotate/pitch,
   app background/unmount cleanup, keyboard avoidance and English UI on small screens.
6. Do not claim complete device validation until those checks actually run.


## Continued session / final local checks
- Fixed a profile regression: saving a display name no longer clears an already
  loaded avatar without triggering another fetch; successful avatar reload clears
  stale avatar error text.
- Refined centered dialogs to 300px maximum width and larger decorative globe behind
  onboarding dialogs, matching the accepted design.
- Visually inspected the real WelcomeScreen and LocationAccessDialog components in
  an isolated React Native Web SSR harness under ignored .expo/ui-preview. Native
  image rendering was substituted with an HTML image only in this QA harness.
  This verifies desktop-rendered component layout, not iPhone rendering or native GPS.
- Re-ran TypeScript, lint and all 62 tests: passed, with 9 pre-existing lint warnings.
- No additional application dependencies, backend APIs, GPS persistence or permissions.
- Current delivery: local implementation prepared; native iPhone build and on-device
  acceptance are still blocked by setup/authorization above. Do not report them done.

## 2026-11-19 / Local backend environment configuration
- Added EXPO_PUBLIC_API_URL to .env.local using the existing config address http://100.88.83.99:3000; preserved the Mapbox token.
- Existing src/backend/config.ts already consumes this variable, so no application logic or dependencies changed.
- Documented the variable in .env.example and src/backend/api/README.md.
- No deployment or EAS cloud variable changes. Phone connectivity remains unverified.

## 2026-11-19 / Existing EAS project verified and linked
- User clarified that the existing Expo project is vivu. Read-only authenticated
  Expo query verified @no-name-v1/vivu, project ID
  80b9fa53-2d26-4112-a790-5969a2204bf3. The account is no-name-v1,
  not the spelling nonamme.v1 supplied in chat.
- Updated app.json slug to vivu and extra.eas.projectId to the verified ID.
  Kept the display name and other application configuration unchanged.
- Earlier init without force reported @no-name-v1/no-name absent; the attempted
  creation command was denied execution. No new cloud project was created.
- ios.bundleIdentifier is still unset. com.nampham2.noname was only a proposal,
  not approved. Explain the identifier before requesting a selection.
- Apple membership is unconfirmed. No Apple credentials, device registration,
  signing certificates, native build or on-device validation performed.
- No new dependencies, permissions, or cloud environment variables added.

## 2026-11-20 / Approved iOS development setup
- User approved com.nampham2.vivu and reported active Apple Developer membership.
  Set ios.bundleIdentifier in app.json; membership has not been independently
  verified through Apple login.
- Set development.environment to development and ios.simulator to false in eas.json.
  Existing developmentClient and internal distribution remain enabled.
- EAS development environment had no variables. Uploaded exactly the existing
  EXPO_PUBLIC_API_URL and EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN from .env.local using
  eas env:push development. CLI confirmed upload. Token values were not printed.
- Ran TypeScript (no errors), lint (0 errors, 9 existing warnings), and all 62 tests
  (passed). These are local checks, not proof of a successful native build.
- Started eas device:create and selected no-name-v1. CLI requested Apple ID;
  cancelled at that prompt so the user can authenticate in their own terminal.
  No Apple login, device registration, certificates or build completed.
- Next: user runs npx eas-cli@latest device:create in this Expo project, completes
  Apple authentication and iPhone registration. Then run
  npx eas-cli@latest build --platform ios --profile development.
- After installation, enable Developer Mode if requested and run
  npx expo start --dev-client --lan. Test sign-in, profile/avatar, denied/granted
  location, native Mapbox terrain, and background/foreground behavior on iPhone.
- Backend address is private; phone reachability still needs verification.
- No additional application dependencies or permissions introduced.

