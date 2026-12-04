# Android local development

## Scope and current status

Android is the current development target. The application remains an Expo 58 /
React Native 0.88 project. Existing iOS configuration and application logic are
preserved. Android package: `com.nampham2.vivu`.

The Android development build has compiled and run on the emulator. Foreground
GPS and background cleanup were verified; satellite imagery remains blocked by
Mapbox HTTP 429. Full terrain and physical-device validation remain pending.
Mapbox requires a development build, not Expo Go. Local Android debug builds do
not require Apple Developer membership, Google Play registration, or an EAS build.

## File boundaries

- `src/map/MapViewport.android.tsx`: Android entry point.
- `src/map/MapViewport.ios.tsx`: iOS entry point.
- Both entries re-export the unchanged `MapViewport.native.tsx` renderer.
- `MapScreen.tsx`, location state, the foreground location hook, types, config,
  auth, profile and common UI remain shared. The foreground location hook now
  requests High accuracy on Android and retains Balanced on iOS.
- Platform-specific fixes should be justified by a reproduced issue; do not
  duplicate whole screens or change shared iOS behavior to fix an Android issue.

## Prepare Windows and Android Studio

1. Install Android Studio from https://developer.android.com/studio and complete
   its Setup Wizard. Do not create a separate Kotlin or Java application.
2. Open SDK Manager. Install the SDK platform required by the project's generated
   Gradle configuration, SDK Build-Tools, Platform-Tools, Command-line Tools and
   Android Emulator. The Expo guide checked for this setup recommends SDK Platform
   37 and JDK 17; confirm against the generated project's requirements when building.
3. Set `ANDROID_HOME` to the actual SDK Location shown in SDK Manager. Add
   `%ANDROID_HOME%\platform-tools` and `%ANDROID_HOME%\emulator` to the user PATH.
4. Configure a compatible JDK and `JAVA_HOME` for command-line Gradle. Reopen the
   terminal (and VS Code if needed) after changing environment variables.
5. In Device Manager, create a Pixel virtual device using a suitable Google APIs
   or Google Play system image for the host architecture, then start it.
6. Verify in a new terminal:

   ```powershell
   java -version
   adb --version
   emulator -version
   adb devices
   ```

   The running emulator should appear with status `device`. Resolve SDK, Java or
   virtualization errors before attempting to debug application code.

## Environment and backend

Run commands from the repository root, next to `package.json`.
Keep these existing values in the gitignored `.env.local`:

- `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`: the existing public Mapbox token.
- `EXPO_PUBLIC_API_URL`: a backend address reachable from the emulator.

Do not overwrite an existing environment file or commit tokens/signing material.
The currently configured backend uses a private network address; user sign-in
succeeded on the emulator during testing. Ensure the backend remains reachable before testing
sign-in. Check network routing and debug HTTP policy if requests fail rather than
changing the shared iOS configuration or bypassing authentication.

On a fresh checkout, use `npm ci` to install the committed dependency versions.
Do not reinstall or upgrade dependencies merely to start an already prepared copy.

## First Android build

With the emulator running:

```powershell
npm run android:build -- --device
```

This runs `expo run:android --device`: select the emulator when prompted. When the
Android native directory is absent, Expo generates it, then compiles and installs
the debug app and starts Metro. The existing `expo-dev-client` dependency is included.
Gradle may download native build dependencies on the first run.

Only build Android. Do not run `expo run:ios` or an unscoped prebuild for this task.
The generated `android/` directory remains gitignored. Do not hand-edit generated
Gradle/manifest files: durable changes belong in app configuration or an approved
config plugin. If inspecting the native project in Android Studio, open `android/`
after Expo has generated it.

## Subsequent sessions

For JavaScript/TypeScript-only edits, start Metro for the installed development app:

```powershell
npx expo start --dev-client --android
```

Rebuild after native dependency or native configuration changes. Both
`npm run android` and `npm run android:build` invoke `expo run:android`. Use the
Metro command above when only JavaScript/TypeScript changed.

## Acceptance checks after installation

- Complete sign-in and profile/avatar setup against the real backend.
- Set a test location using the emulator's location controls. Emulator coordinates
  are test input, not proof of physical-device GPS accuracy.
- Confirm the globe stays locked before permission and a valid location fix.
- Test approximate/precise location, denial, disabled location services, Settings
  return, and background/foreground transitions.
- Confirm satellite imagery and terrain load; pan, pinch zoom, rotate and tilt.
- Check dialogs above the map, keyboard layout, system Back, safe areas and avatar
  selection/cancellation. Test terrain at a mountainous location, not only a city.
- Capture Gradle failures or Android Logcat errors if the app fails to build/open.
- Run TypeScript, lint and relevant existing tests before reporting completion.

Emulator success does not establish physical-device GPS or performance. No trip,
background tracking, offline maps or new app permissions are part of this setup.

## References

- https://docs.expo.dev/guides/local-app-development/
- https://docs.expo.dev/workflow/android-studio-emulator/
- https://reactnative.dev/docs/platform-specific-code

## Emulator DNS and location troubleshooting (2026-12-03)

If Mapbox reports ERR_NAME_NOT_RESOLVED, first distinguish DNS failure from a bad
Mapbox token: `adb shell ping -c 1 api.mapbox.com`. A resolved hostname alone does
not verify the style/token or tile download. In this local emulator session,
explicit DNS servers plus disabling emulator Private DNS restored resolution.
Only use these settings for the affected emulator, not the host VPN/DNS:

```powershell
# Close the existing AVD before starting another instance of the same AVD.
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_10_Pro -dns-server 8.8.8.8,1.1.1.1 -no-snapshot-load
```

The emulator setting changed for diagnosis was:
`adb shell settings put global private_dns_mode off`.
Its previous value was unset; restore it with
`adb shell settings delete global private_dns_mode` if no longer needed.
This does not change Windows or Tailscale settings.

The location hook now requests High accuracy on Android to allow GPS-based fixes,
while retaining Balanced on iOS. Location is still foreground-only. In Extended
Controls > Location, use Set location while the app is requesting a fix; selecting
a point without sending it is insufficient. Emulator fixes are simulated input.
After logging in, verify the locating dialog closes and the map centers on the
sent position, then move the sample more than 10 m to verify marker updates.
See the verified results and remaining rendering limitation below.

Follow-up: user signed in and foreground GPS was verified on the emulator,
including stop on Home and restart on returning to the app. Satellite imagery
is still blocked by HTTP 429, reproduced with one direct tile request from
Windows using the same token. Style and terrain metadata returned 200, which
is not proof that all tiles loaded. Inspect Mapbox account notices/support;
do not replace tokens, increase spending, or repeatedly press Retry as a workaround.
