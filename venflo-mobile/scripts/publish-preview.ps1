param(
    [string]$Message = 'Fix OTA compatibility and update checks',
    [switch]$Fast
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
$previousApi = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_API_URL', 'Process')
$previousWeb = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_WEB_URL', 'Process')
$previousSkipFingerprint = [Environment]::GetEnvironmentVariable('EAS_SKIP_AUTO_FINGERPRINT', 'Process')
$loadedDotenvKeys = @()
try {
    if ($Fast) {
        $env:EAS_SKIP_AUTO_FINGERPRINT = '1'
    }
    # Load EXPO_PUBLIC_FIREBASE_* (and any missing vars) from .env, while forcing
    # the preview API/WEB URLs from eas.json so EAS Update matches the preview APK.
    $dotenvPath = Join-Path (Split-Path $PSScriptRoot -Parent) '.env'
    if (Test-Path -LiteralPath $dotenvPath) {
        foreach ($line in Get-Content -LiteralPath $dotenvPath) {
            if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
                $k = $Matches[1]
                $v = $Matches[2].Trim().Trim('"').Trim("'")
                if (-not [Environment]::GetEnvironmentVariable($k, 'Process')) {
                    [Environment]::SetEnvironmentVariable($k, $v, 'Process')
                    $loadedDotenvKeys += $k
                }
            }
        }
    }
    $previewEnv = (Get-Content -LiteralPath "$PSScriptRoot/../eas.json" -Raw | ConvertFrom-Json).build.preview.env
    $env:EXPO_PUBLIC_API_URL = $previewEnv.EXPO_PUBLIC_API_URL
    $env:EXPO_PUBLIC_WEB_URL = $previewEnv.EXPO_PUBLIC_WEB_URL
    if (-not $env:EXPO_PUBLIC_FIREBASE_API_KEY) {
        throw 'EXPO_PUBLIC_FIREBASE_API_KEY is missing. Check venflo-mobile/.env before publishing.'
    }
    & '.\node_modules\.bin\tsc.cmd' --noEmit
    if ($LASTEXITCODE) { throw 'TypeScript validation failed.' }
    & node --test tests/*.test.cjs
    if ($LASTEXITCODE) { throw 'Update tests failed.' }
    & '.\node_modules\.bin\expo.cmd' export --platform android --output-dir dist --clear
    if ($LASTEXITCODE) { throw 'Android export failed.' }
    $easCmd = if (Test-Path '.\node_modules\.bin\eas.cmd') {
        '.\node_modules\.bin\eas.cmd'
    } elseif (Get-Command eas -ErrorAction SilentlyContinue) {
        'eas'
    } else {
        'npx'
    }
    $easArgs = @('update', '--channel', 'preview', '--platform', 'android', '--environment', 'preview', '--skip-bundler', '--input-dir', 'dist', '--message', $Message, '--non-interactive')
    if ($easCmd -eq 'npx') {
        & npx --yes eas-cli @easArgs
    } else {
        & $easCmd @easArgs
    }
    if ($LASTEXITCODE) { throw 'EAS Update publication failed.' }
} finally {
    [Environment]::SetEnvironmentVariable('EXPO_PUBLIC_API_URL', $previousApi, 'Process')
    [Environment]::SetEnvironmentVariable('EXPO_PUBLIC_WEB_URL', $previousWeb, 'Process')
    [Environment]::SetEnvironmentVariable('EAS_SKIP_AUTO_FINGERPRINT', $previousSkipFingerprint, 'Process')
    foreach ($k in $loadedDotenvKeys) {
        [Environment]::SetEnvironmentVariable($k, $null, 'Process')
    }
    Pop-Location
}
