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

## 2026-12-02 / Android file setup only
- User approved Android-first file/configuration setup while installing Android
  Studio; avoid application logic changes and preserve existing iOS code.
- Added android.package = com.nampham2.vivu in app.json and android:build =
  expo run:android in package.json. Preserved pre-existing uncommitted app.json
  changes (iOS encryption declaration and Android foreground location permissions).
- Added MapViewport.android.tsx and MapViewport.ios.tsx. Both only re-export the
  unchanged MapViewport.native.tsx. No renderer, GPS, auth, profile or UI logic changed.
- Added ANDROID-DEVELOPMENT.md with SDK/emulator preparation, build commands,
  environment/backend requirements and runtime acceptance checks.
- Compared all existing tracked src file hashes before/after: unchanged. Confirmed
  app.json changed only by the added Android package; package.json changed only by
  the new script. package-lock.json and eas.json remained unchanged.
- Validation: TypeScript passed; lint passed with 0 errors and 9 existing warnings;
  all 62 existing tests passed. No new tests or dependencies were introduced.
- Did not generate android/ or ios/, install SDK tools, edit local environment
  variables, initiate a native/cloud build, commit or push in this step.
- Next after Android Studio installation: verify Java/SDK/adb and a running emulator,
  then run npm run android:build -- --device from the Expo project. Native build,
  Mapbox rendering, backend connectivity and on-device behavior remain unverified.


## 2026-12-02 / Windows relocation and first Android native build
- User approved moving frontend from the OneDrive Expo project folder to C:\dev\no-name.
- Move-Item stopped on OneDrive read-only directories; Robocopy completed file transfer. Git status was verified unchanged after relocation; .git and .env.local were preserved. The old root was empty at verification but Windows initially kept it locked.
- Reinstalled dependencies with npm ci using the existing lockfile. No application dependency upgrades or feature changes.
- JDK: Android Studio jbr 25.0.4.1. Gradle wrapper: 9.4.1. SDK: C:\Users\phamn\AppData\Local\Android\Sdk.
- Short path fixed Worklets mkdir failure, but Ninja 1.10.2 still failed on Gesture Handler paths over 260 characters.
- Windows LongPathsEnabled was already 1; no registry changes made.
- With user approval, installed SDK CMake 3.31.6 (Ninja 1.12.1). The installed sdkmanager wrapper first downloaded Android CLI; installation succeeded via android.exe --no-metrics sdk install cmake/3.31.6.
- Selected CMake only for the build process through ORG_GRADLE_PROJECT_android.cmakeVersion=3.31.6. No global Gradle configuration or app config changes for this fix.
- Android build SUCCESSFUL (6m 24s); installed android/app/build/outputs/apk/debug/app-debug.apk on emulator-5554 (Pixel 10 Pro), package com.nampham2.vivu.
- TypeScript passed; lint passed with 9 existing warnings.
- Metro started with npx expo start --dev-client --localhost --port 8081. adb reverse tcp:8081 tcp:8081 connects emulator localhost to Metro.
- Initial automatic launch used an unreachable LAN IP. Reopened using exp+vivu://?__expo_url=http%3A%2F%2F127.0.0.1%3A8081.
- User explicitly approved ACCESS_LOCAL_NETWORK on emulator; granted only that permission. Restarted Metro with --clear --max-workers 2, confirmed Android bundle HTTP 200, and force-reopened app after stale loading session. Welcome UI visually verified on emulator. Authentication and Mapbox rendering after login remain unverified. Metro is left running for user testing. Screenshot: .expo/noname-launch.png.

### CMD commands for subsequent native rebuilds
Run in the same CMD window (session-only environment settings):
```cmd
cd /d C:\dev\no-name
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Users\phamn\AppData\Local\Android\Sdk"
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%"
set "ORG_GRADLE_PROJECT_android.cmakeVersion=3.31.6"
npx expo run:android --device emulator-5554
```
For JS-only development, start Metro with npx expo start --dev-client --localhost and use adb reverse tcp:8081 tcp:8081 when needed.

## 2026-12-03 / Foreground location timeout investigation
- Active frontend remains C:\dev\no-name. No dependency, native permission, backend, or auth changes in this fix.
- Observed emulator location permission granted but no fresh fix with Android Balanced priority. Installed expo-location maps Balanced to PRIORITY_BALANCED_POWER_ACCURACY, which can wait on network positioning without requesting GPS.
- Updated useForegroundLocation.ts to request High accuracy on Android; iOS remains Balanced. Existing 10 m / 3 s settings, 20 s initial timeout, permission gating, and background/unmount cleanup remain. High accuracy may consume more battery while the foreground map is open; it does not guarantee a GPS fix or override approximate permission.
- Added Android/iOS provider-option regression coverage to the existing hook harness. npm test: 64/64 passed; npx tsc --noEmit passed; npx expo lint: 0 errors, 9 existing warnings.
- Emulator DNS failed for api.mapbox.com even though raw IP connectivity worked. Emulator was launched with -dns-server 8.8.8.8,1.1.1.1 -no-snapshot-load. DNS became functional after setting emulator-only global private_dns_mode to off (previous value: null/unset). No Windows DNS or Tailscale changes. To restore the previous emulator value: adb shell settings delete global private_dns_mode.
- Windows request to configured API root returned HTTP 200. Emulator could ping the configured API host. These checks do not prove authenticated API endpoints work.
- Runtime verification is pending: restored session showed cannot-be-renewed UI; source maps that message to REFRESH_REJECTED or NO_REFRESH_TOKEN. User proceeded to sign-in; latest observed UI said Incorrect email or password. Do not bypass auth or claim GPS/map runtime success. Await successful user sign-in, then verify a fresh emulator GPS fix reaches the map, marker updates, and background/foreground recovery works.
- Metro is running on localhost:8081 with adb reverse; no native rebuild is needed for this TypeScript-only change. Development URI: exp+vivu://?__expo_url=http%3A%2F%2F127.0.0.1%3A8081.

### Follow-up runtime checks after user signed in
- User reached the actual native Mapbox screen. The Finding your spot dialog was absent and camera had centered on the emulator sample near 37.421998,-122.084000.
- dumpsys location confirmed the app's active HIGH_ACCURACY GPS request at 3 s and GPS/fused fixes. Pressing Home removed the active GPS provider request (OFF). Bringing MainActivity back restored the request and accepted a new simulated fix at 37.422400,-122.084000. Restored the original emulator sample afterward. These are simulated coordinates, not the user's physical location.
- Map rendering remains incomplete: vector labels/roads render, but satellite tiles fail with HTTP 429 Too Many Requests. One manual Retry map did not resolve the visible error. Do not continuously retry.
- A direct Windows request for the same satellite tile with the existing public token also returned 429, body {"message":"Too Many Requests"}, X-Rate-Limit-Limit=-1, interval=60, no Retry-After. This does not establish an account/billing cause; token and account settings were not changed.
- Separate direct checks: satellite-streets-v12 style HTTP 200; terrain TileJSON metadata HTTP 200. Metadata success does not prove terrain tiles/rendering work. Mapbox status reported all systems operational at check time; an earlier resolved terrain 503 incident is not evidence for this satellite 429.
- Remaining blocker: user to inspect their Mapbox account notices or obtain clarification from Mapbox support on the satellite 429. Position marker is obscured by the map error dialog; no claim of complete visual marker/terrain acceptance. No further code changes in this follow-up; previous 64 tests/typecheck/lint results still apply.

### Satellite 429 follow-up (2026-12-03 PST)
- User reports no warning on Mapbox account dashboard.
- Single follow-up satellite tile request still returned 429 at 2026-12-04 03:45:48 UTC (2026-12-03 19:45:48 PST).
- Response: {"message":"Too Many Requests"}; X-Rate-Limit-Limit=-1, interval=60, reset=1796356008. No Retry-After or X-Request-ID header.
- CloudFront request identifier for Mapbox support: JgYxMElwAUbZ1SfbQF7k2N-Ue5l3L6rCc9Ry6tBje9zqdU2dvosjKw==
- No account restriction/billing cause established. Ask Mapbox to explain the satellite-specific 429 and limit=-1. Do not infer that payment or token replacement is required. No support message sent.

### Research and final configuration check before GitHub push
- Closely matching public report: https://github.com/mapbox/mapbox-gl-js/issues/13744 . Its comment points to demo-account satellite restrictions; the issue remains open without reporter-confirmed resolution.
- Official signup guide explicitly excludes Raster Tiles API from trial access without a payment method: https://docs.mapbox.com/accounts/guides/signup/#limits . Account type remains unconfirmed, so this is a diagnostic lead, not proof of this account's restriction. No billing/token changes made.
- Rechecked app.json Android coarse/fine location permissions and confirmed both are granted in the installed app. Emulator accepted a new fake location at 37.331913,-122.063382; satellite HTTP 429 persisted. No app.json modification was needed for that check.
- Prepared current Android setup, GPS fix, regression tests and updated development notes for the user's requested GitHub push. Local environment files and generated native/build files remain excluded.
