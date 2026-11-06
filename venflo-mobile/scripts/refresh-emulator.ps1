param(
    [int]$Port = 8081,
    [string]$Device = '',
    [switch]$Reset
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { throw "adb not found at $adb" }

$adbArgs = @()
if ($Device) { $adbArgs = @('-s', $Device) }

$state = (& $adb @adbArgs get-state 2>&1 | Out-String).Trim()
if ($state -ne 'device') { throw 'No Android device/emulator connected.' }

# A leftover proxy makes Expo Go and the app unable to reach Metro/the API.
& $adb @adbArgs shell settings put global http_proxy :0 | Out-Null
& $adb @adbArgs reverse --remove-all | Out-Null

if ($Reset) {
    & $adb @adbArgs shell pm clear host.exp.exponent | Out-Null
}

$metroUp = $false
try {
    Invoke-WebRequest -Uri "http://127.0.0.1:$Port/status" -UseBasicParsing -TimeoutSec 2 | Out-Null
    $metroUp = $true
} catch {}

if (-not $metroUp) {
    $log = Join-Path $env:TEMP "venflo-metro-$Port.log"
    $env:EXPO_NO_TELEMETRY = '1'
    Start-Process -FilePath 'node.exe' `
        -ArgumentList '.\node_modules\expo\bin\cli', 'start', '--clear', '--port', "$Port" `
        -WorkingDirectory $projectRoot `
        -RedirectStandardOutput $log `
        -RedirectStandardError "$log.err" `
        -WindowStyle Hidden | Out-Null

    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        try {
            Invoke-WebRequest -Uri "http://127.0.0.1:$Port/status" -UseBasicParsing -TimeoutSec 2 | Out-Null
            $metroUp = $true
            break
        } catch {}
    }
    if (-not $metroUp) { throw "Metro did not start. See $log" }
}

& $adb @adbArgs shell am force-stop host.exp.exponent | Out-Null
Start-Sleep -Seconds 1
& $adb @adbArgs shell am start -a android.intent.action.VIEW -d "exp://10.0.2.2:$Port" | Out-Null

Write-Output "Reloading Expo Go against exp://10.0.2.2:$Port (Metro on port $Port)."
