# VenFlo Development Commands (Windows / PowerShell)

Run each service in its own PowerShell terminal. Start the backend before a frontend if that frontend needs API access.

## Prerequisites

- Node.js and npm
- Python 3.10–3.14
- PostgreSQL 15+ with PostGIS for a local database
- Android Studio / Android SDK Platform-Tools (`adb`) for Android emulator or USB debugging

## First-time setup

### Backend

```powershell
cd D:\Development\VenFlo\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend\.env` with the local database settings. Then create/update the database and apply pending migrations:

```powershell
python init_db.py
```

If PowerShell blocks virtual-environment activation, you can skip activation and call the venv's Python directly as shown below. Avoid changing the machine-wide execution policy.

### Web

```powershell
cd D:\Development\VenFlo\venflo-web
npm install
```

### Mobile

```powershell
cd D:\Development\VenFlo\venflo-mobile
npm install
```

## Start the apps

### Backend API — terminal 1

```powershell
cd D:\Development\VenFlo\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

API docs: <http://localhost:8000/docs>. The backend needs a reachable PostgreSQL/PostGIS database. Rerun `python init_db.py` after adding a new migration.

### Web app — terminal 2

```powershell
cd D:\Development\VenFlo\venflo-web
npm run dev -- --host 0.0.0.0
```

Open <http://localhost:5173> on this computer. Vite proxies `/api` requests to the local backend at `http://localhost:8000`.

### Let another computer on Ethernet access the web app

Run this on the VenFlo host computer (the computer with the repo). The web server must listen on the network interface; the command above does that. Keep the backend running on the host as described above. Vite forwards the other computer's `/api` requests to that local backend, so the backend can stay bound to `127.0.0.1`.

1. On the host, get its Ethernet IPv4 address:

   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Ethernet' |
     Where-Object { $_.IPAddress -notlike '169.254*' } |
     Select-Object -ExpandProperty IPAddress
   ```

   If the adapter has a different name, list adapters with `Get-NetAdapter` and replace `Ethernet` above. Use the host's LAN address (usually something like `192.168.x.x` or `10.x.x.x`), not `127.0.0.1`.

2. On the host, allow inbound TCP port 5173 through Windows Firewall for the **Private** network profile. Run PowerShell as Administrator:

   ```powershell
   New-NetFirewallRule -DisplayName 'VenFlo Vite dev server (LAN)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5173 -Profile Private
   ```

   If Windows marks the Ethernet network Public, only change it to Private when it is a trusted network. On a managed network, ask its administrator to allow the port instead of changing firewall policy.

3. From the other Ethernet-connected computer, open `http://HOST_IP:5173`, replacing `HOST_IP` with the address from step 1. For example: `http://192.168.1.25:5173`.

Both computers need to be on a network that allows device-to-device traffic. If the host gets a different IP later, repeat step 1 and use the updated address. Stop the Vite server with **Ctrl+C** when finished.

This exposes the Vite development server to devices on the LAN. Use it on a trusted private network; use the deployed web site when access is needed outside the local network.

### Mobile app — terminal 3

```powershell
cd D:\Development\VenFlo\venflo-mobile
npm start
```

Then use the Expo terminal UI to open Android, or start Android directly:

```powershell
npm run android
```

Other Expo launch options:

```powershell
npm run web
npm run tunnel
```

### Run the Expo app on the other desktop's Android emulator

The Android emulator runs on the computer where Android Studio is installed. To use the other Ethernet-connected desktop as the emulator machine:

1. Install Node.js, Git, Android Studio, and the Android SDK/Platform-Tools on the other desktop. In Android Studio, create and start an Android Virtual Device (AVD) from **Device Manager**.
2. Copy or clone this repository onto that desktop, then install the mobile dependencies:

   ```powershell
   cd D:\Development\VenFlo\venflo-mobile
   npm install
   ```

3. Find the VenFlo host computer's Ethernet IP (the instructions above use `HOST_IP`). On the other desktop, point the mobile app at the host's backend. The Android emulator cannot use the host's `localhost`; use the host LAN address instead:

   ```powershell
   $env:EXPO_PUBLIC_API_URL = 'http://HOST_IP:8000'
   $env:EXPO_PUBLIC_WEB_URL = 'http://HOST_IP:5173'
   npm run android
   ```

   Replace `HOST_IP` with the actual address, for example `192.168.1.25`. For the remote emulator, restart the backend on the host so it listens on the LAN interface:

   ```powershell
   cd D:\Development\VenFlo\backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```

   Allow inbound TCP port 8000 on the host's trusted Private firewall profile. If the app is opened through Expo's development server, also allow the Expo port shown in the terminal (often 8081), or use the tunnel option below.

4. If the second desktop has a copy of the project, `npm run android` starts Expo and installs/opens the app in its local emulator. Verify the emulator can reach the host before opening the app:

   ```powershell
   Test-NetConnection HOST_IP -Port 8000
   Test-NetConnection HOST_IP -Port 5173
   ```

   Both tests should report `TcpTestSucceeded : True`.

If the second desktop does not have the repository, start Expo on the host with a tunnel and use the Expo QR/link from the second desktop. This avoids most LAN firewall issues:

```powershell
cd D:\Development\VenFlo\venflo-mobile
npm run tunnel
```

For normal development, the local LAN setup is faster. The tunnel is useful when the two computers cannot directly reach each other.

#### Common Android emulator commands

Run these on the second desktop:

```powershell
adb devices                         # confirm the emulator is connected
npx expo start --android             # start Expo and open the running emulator
adb logcat                           # view Android logs
```

If Expo does not find the emulator, start it manually in Android Studio first, then run `npm start` and press `a` in the Expo terminal. To stop the emulator session, close it from Android Studio or use **Ctrl+C** for the Expo server.

The default mobile API URL is `http://10.0.2.2:8000`, which reaches the host computer from the Android emulator. For a physical phone, set the API URL to the computer's LAN IP (phone and computer must share a network):

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://192.168.1.25:8000' # replace with this PC's LAN IP
npm start
```

The setting applies to the current PowerShell session. Expo Go may need a full reload after changing it. To return to the default in that terminal:

```powershell
Remove-Item Env:EXPO_PUBLIC_API_URL -ErrorAction SilentlyContinue
```

## Update the installed Android preview app (OTA)

For normal JavaScript and asset changes, run this from PowerShell. It publishes the current mobile source to the Android `preview` channel. The current preview APK uses runtime `1.1.0` (version 1.1.0, version code 2):

```powershell
cd D:\Development\VenFlo\venflo-mobile
powershell -ExecutionPolicy Bypass -File .\scripts\publish-preview.ps1 -Message 'Describe the change'
```

Run `npm install` first if dependencies are missing. Sign in with `& .\node_modules\.bin\eas.cmd login` if EAS reports that you are not logged in. The script checks TypeScript and tests, exports the Android bundle with `https://venflo.vercel.app` as the QR destination, and publishes it. It includes all current mobile source changes in the working directory, so review them before running it.

After publication, verify the update manifest and downloaded asset hashes:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ota.ps1
```

To verify another channel or a specific update ID:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ota.ps1 -Channel preview -ExpectedUpdateId 'UPDATE_ID'
```

On the phone, open VenFlo while online and allow the update to download. Fully close and reopen it to apply the update. Then generate a new Share Project QR code and scan it. QR codes previously generated with the old `venflo-web.vercel.app` URL still point to the missing deployment and must be replaced.

This command reaches only Android installs built for the `preview` channel with a compatible runtime. Production or development channel installs need an update published to their own channel. OTA updates cannot add native modules or change Android native settings; those changes require a new app build.

## Build a new Android preview APK

When native dependencies or Android configuration change, build a new APK instead of publishing an OTA. Run from `venflo-mobile`:

```powershell
cd D:\Development\VenFlo\venflo-mobile
& .\node_modules\.bin\eas.cmd build --platform android --profile preview --non-interactive
```

Bump `expo.runtimeVersion` in `app.json` first (currently `1.1.0`) and update `expo.version` / `android.versionCode` so the new APK installs over the old one and is isolated from older runtimes. The `.easignore` at the repository root keeps the EAS upload limited to `venflo-mobile`.

## Android device logs / debugger output

1. Enable USB debugging on the phone and connect it by USB.
2. Unlock the phone and accept the USB debugging authorization prompt.
3. In a separate PowerShell window, run:

```powershell
cd D:\Development\VenFlo\venflo-mobile
powershell -ExecutionPolicy Bypass -File .\scripts\live-logs.ps1
```

The script waits for the VenFlo Android app, streams its logs, and writes a copy under `venflo-mobile\.expo\logs\`. Press **Ctrl+C** to stop. It does not launch the app; open VenFlo on the phone to produce app logs.

If multiple Android devices are connected, find the serial and pass it to the script:

```powershell
adb devices
powershell -ExecutionPolicy Bypass -File .\scripts\live-logs.ps1 -Serial 'DEVICE_SERIAL'
```

If `adb` is not on PATH, provide its full path:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\live-logs.ps1 -AdbPath "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
```

## Other useful commands

### Web checks and production build

```powershell
cd D:\Development\VenFlo\venflo-web
npm run lint
npm run build
npm run preview
```

`npm run preview` serves the built web app locally for a production-build check.

### Backend tests

```powershell
cd D:\Development\VenFlo\backend
.\.venv\Scripts\python.exe -m pytest
```

### Restart or stop the whole dev environment

The `VenFlo Dev.exe` launcher (and the Start menu shortcut) runs the backend and web app together in a zellij session. Closing the terminal only detaches that session; the servers keep running in the background.

- Double-click `VenFlo Dev.exe` while the session is running and choose **Attach**, **Restart**, or **Stop**.
- Or double-click `VenFlo Restart.cmd` / `VenFlo Stop.cmd` in the repository root.
- From a terminal: `.\dev.cmd -Restart` or `.\dev.cmd -Stop`.

**Restart** deletes the zellij session, frees ports 8000 and 5173 (only for processes owned by this repository), and starts a clean session. **Stop** does the same cleanup without restarting.

### Stop a single development server

Focus its terminal and press **Ctrl+C**.

## Quick start

Open three PowerShell terminals and run one command block in each:

```powershell
# Terminal 1 — backend
cd D:\Development\VenFlo\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

```powershell
# Terminal 2 — web
cd D:\Development\VenFlo\venflo-web
npm run dev
```

```powershell
# Terminal 3 — mobile
cd D:\Development\VenFlo\venflo-mobile
npm start
```
