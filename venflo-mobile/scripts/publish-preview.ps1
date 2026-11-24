param([string]$Message = 'Fix OTA compatibility and update checks')
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
$previousApi = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_API_URL', 'Process')
$previousWeb = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_WEB_URL', 'Process')
$previousDotenv = [Environment]::GetEnvironmentVariable('EXPO_NO_DOTENV', 'Process')
try {
    # Export with the same public endpoints as the installed preview APK.
    # EAS Build profile env values are not automatically applied to EAS Update.
    $previewEnv = (Get-Content -LiteralPath "$PSScriptRoot/../eas.json" -Raw | ConvertFrom-Json).build.preview.env
    $env:EXPO_PUBLIC_API_URL = $previewEnv.EXPO_PUBLIC_API_URL
    $env:EXPO_PUBLIC_WEB_URL = $previewEnv.EXPO_PUBLIC_WEB_URL
    $env:EXPO_NO_DOTENV = '1'
    & '.\node_modules\.bin\tsc.cmd' --noEmit
    if ($LASTEXITCODE) { throw 'TypeScript validation failed.' }
    & node --test tests/*.test.cjs
    if ($LASTEXITCODE) { throw 'Update tests failed.' }
    & '.\node_modules\.bin\expo.cmd' export --platform android --output-dir dist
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
    [Environment]::SetEnvironmentVariable('EXPO_NO_DOTENV', $previousDotenv, 'Process')
    Pop-Location
}
