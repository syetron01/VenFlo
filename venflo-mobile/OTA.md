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

## Publishing updates

The October 2, 2026 preview APK uses channel `preview`, runtime
`exposdk:57.0.0`, and project `7687d766-c8a1-4049-827f-e142017aa728`.
It includes Expo Updates and Expo Clipboard, but lacks Expo Linking.
The app uses React Native linking so the current JavaScript can run on that APK.

Publish JavaScript and asset changes from this directory:

```powershell
.\scripts\publish-preview.ps1 -Message 'Describe the change'
.\scripts\verify-ota.ps1
```

The publish script validates types, runs the update tests, exports Android
with the hosted API/web URLs, and publishes to the preview channel.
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
