<#
.SYNOPSIS
Wait for VenFlo and stream its Android logs until Ctrl+C.
.DESCRIPTION
Requires USB debugging and an authorized Android device. Uses the app UID,
so a new process after a crash is captured without restarting this script.
Logcat waits silently when the app is not running. It does not launch the app.
.EXAMPLE
.\scripts\live-logs.ps1
.EXAMPLE
.\scripts\live-logs.ps1 -Serial 'DEVICE_SERIAL'
#>
[CmdletBinding()]
param(
    [string]$Package = 'com.venflo.app',
    [string]$Serial = '',
    [string]$AdbPath = '',
    [string]$LogPath = '',
    # End after the first device connection ends; default is to keep waiting.
    [switch]$Once
)

$ErrorActionPreference = 'Stop'

if (!$AdbPath) {
    $command = Get-Command adb -ErrorAction SilentlyContinue
    if ($command) { $AdbPath = $command.Source }
    foreach ($sdkRoot in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk")) {
        if (!$AdbPath -and $sdkRoot) {
            $candidate = Join-Path $sdkRoot 'platform-tools\adb.exe'
            if (Test-Path -LiteralPath $candidate) { $AdbPath = $candidate }
        }
    }
}
if (!$AdbPath -or !(Test-Path -LiteralPath $AdbPath)) {
    throw 'ADB was not found. Install Android SDK Platform-Tools or pass -AdbPath.'
}
$AdbPath = (Resolve-Path -LiteralPath $AdbPath).Path

if (!$LogPath) {
    $LogPath = Join-Path (Split-Path $PSScriptRoot -Parent) ".expo\logs\venflo-live-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"
}
$LogPath = [IO.Path]::GetFullPath($LogPath)
[IO.Directory]::CreateDirectory((Split-Path $LogPath -Parent)) | Out-Null

$lastStatus = ''
function Invoke-AdbQuery([string[]]$Arguments) {
    # Windows PowerShell 5.1 can treat native stderr as a terminating error
    # under Stop. Device disconnects are expected here, so queries must retry.
    $ErrorActionPreference = 'Continue'
    # Android logcat writes successful --help output to stderr. Preserve both
    # streams and use the exit code to distinguish help from a lost connection.
    $output = @(& $AdbPath @Arguments 2>&1 | ForEach-Object { [string]$_ })
    [PSCustomObject]@{ Output = $output; ExitCode = [int]$LASTEXITCODE }
}

function Write-LogStatus([string]$Message) {
    if ($script:lastStatus -eq $Message) { return }
    $script:lastStatus = $Message
    $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $Message
    Write-Host $line -ForegroundColor Cyan
    Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8
}

Write-Host "VenFlo live logs | Ctrl+C to stop" -ForegroundColor Green
Write-Host "ADB: $AdbPath"
Write-Host "Saving to: $LogPath"

try {
    while ($true) {
        # Do not pin a process ID: Android changes it every time the app restarts.
        $deviceQuery = Invoke-AdbQuery -Arguments @('devices')
        $deviceLines = @($deviceQuery.Output)
        if ($deviceQuery.ExitCode -ne 0) {
            Write-LogStatus "ADB device query failed: $($deviceLines -join ' '). Retrying..."
            Start-Sleep -Seconds 2
            continue
        }
        $devices = @($deviceLines | ForEach-Object {
            if ($_ -match '^(\S+)\s+(device|offline|unauthorized)\b') {
                [PSCustomObject]@{ Serial = $Matches[1]; State = $Matches[2] }
            }
        })
        if ($Serial) {
            $devices = @($devices | Where-Object { $_.Serial -eq $Serial })
        }
        if ($devices.Count -gt 1) {
            throw 'Multiple Android devices are connected. Run again with -Serial DEVICE_SERIAL.'
        }
        if ($devices.Count -eq 0) {
            Write-LogStatus 'Waiting for a phone. Connect USB and enable USB debugging.'
            Start-Sleep -Seconds 2
            continue
        }
        if ($devices[0].State -ne 'device') {
            Write-LogStatus "Phone is $($devices[0].State). Unlock it and accept Allow USB debugging."
            Start-Sleep -Seconds 2
            continue
        }

        $target = @('-s', $devices[0].Serial)
        $packageQuery = Invoke-AdbQuery -Arguments ($target + @('shell', 'pm', 'list', 'packages', '-U', $Package))
        $packages = @($packageQuery.Output)
        if ($packageQuery.ExitCode -ne 0) {
            Write-LogStatus "ADB package query failed: $($packages -join ' '). Retrying..."
            Start-Sleep -Seconds 2
            continue
        }
        $packageUid = $null
        foreach ($entry in $packages) {
            if ($entry -match ('^package:' + [regex]::Escape($Package) + '\s+uid:(\d+)\s*$')) {
                $packageUid = $Matches[1]
                break
            }
        }
        if (!$packageUid) {
            Write-LogStatus "Waiting for $Package to be installed on this phone."
            Start-Sleep -Seconds 2
            continue
        }

        # Check flags before streaming so unsupported Android versions fail clearly.
        $helpQuery = Invoke-AdbQuery -Arguments ($target + @('logcat', '--help'))
        $help = $helpQuery.Output -join "`n"
        if ($helpQuery.ExitCode -ne 0) {
            Write-LogStatus "ADB logcat query failed: $($helpQuery.Output -join ' '). Retrying..."
            Start-Sleep -Seconds 2
            continue
        }
        if ($help -notmatch '\-\-uid') {
            throw 'This phone does not support logcat --uid. Update Android Platform-Tools and check the device Android version.'
        }

        Write-LogStatus "Connected. Waiting for $Package (UID $packageUid). Open the app to see logs; close it to pause."
        # UID filtering survives crashes and captures fast launches. Include crash
        # and system buffers as well as app logs. Never clear the phone's buffers.
        # -T 1 starts at the newest entry rather than dumping old log history.
        try {
            $ErrorActionPreference = 'Continue'
            & $AdbPath @target logcat "--uid=$packageUid" -b main -b system -b crash -v threadtime -T 1 '*:V' 2>&1 |
                ForEach-Object {
                    $line = [string]$_
                    Write-Host $line
                    Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8 -ErrorAction Stop
                }
        } finally {
            $ErrorActionPreference = 'Stop'
        }

        if ($Once) { break }
        Write-LogStatus 'Log connection ended. Waiting to reconnect...'
        Start-Sleep -Seconds 2
    }
} finally {
    Write-Host "`nLogging stopped. Saved to: $LogPath" -ForegroundColor Green
}
