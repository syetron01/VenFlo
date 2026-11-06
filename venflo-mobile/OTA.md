# Android preview OTA

## Live Android logs

Connect the phone with USB debugging enabled and accept the authorization prompt.
Run `powershell -ExecutionPolicy Bypass -File .\scripts\live-logs.ps1`.
The logger waits for the phone and installed app, then streams only the app's UID.
It stays quiet when the app is stopped and follows new processes after crashes or
restarts. Minimized apps can still produce background logs while their process runs.
Press Ctrl+C to stop. Logs are saved under `.expo/logs/`; the full filename is
printed on startup. Use `-Serial DEVICE_SERIAL` if several devices are connected.
ADB captures JavaScript errors, native signals and Java crashes emitted by the app;
system debugger backtraces may require a separate full Android crash-buffer dump.

## Installed preview builds

The current preview APK was built on November 7, 2026:

- Version `1.1.0` (version code `2`)
- Channel `preview`, runtime `1.1.0`
- Project `7687d766-c8a1-4049-827f-e142017aa728`
- Build page: https://expo.dev/accounts/venflo/projects/venflo-mobile/builds/88cd503a-1382-49d8-9cee-30c8b7d79bd8

It includes Expo Camera, Expo Updates, Expo Clipboard, and Expo Linking.

The earlier October 2, 2026 preview APK used runtime `exposdk:57.0.0`. It stays
on the last compatible update (`01a1b1dd-d9ba-7a60-a2b9-f364c0e51143`) and does
not receive updates published for runtime `1.1.0`. Install the November 7 APK
to use venue camera capture.

## Publishing updates

Publish JavaScript and asset changes from this directory:

```powershell
.\scripts\publish-preview.ps1 -Message 'Describe the change'
.\scripts\verify-ota.ps1
```

The publish script validates types, runs the update tests, exports Android
with the hosted API/web URLs, and publishes to the preview channel. It uses the
`runtimeVersion` from `app.json` (currently `1.1.0`). Bump that value and build
a new APK before shipping native dependency changes; updates never cross runtime
versions.
The verification script downloads the manifest, bundle, and every asset
using the manifest's per-asset authorization headers, then checks SHA-256 hashes.
A bare asset URL returning 403 is not an outage test.

On the phone, open the installed app online and leave it running long enough
to download the update. Fully close it and reopen it to apply the download.
After this repair arrives, Settings offers a shared update check, a restart
prompt, and Update details showing the running update ID and native errors.
Use Share details when reporting a failure.

OTA cannot add native modules or change Android manifest settings in an
existing APK. Native dependency changes require a new APK and a new runtime
version (or a fingerprint runtime policy for future builds). Keeping the same
SDK runtime string does not make different native module sets compatible.
