param(
    [string]$Channel = 'preview',
    [string]$Runtime = 'exposdk:57.0.0',
    [string]$ExpectedUpdateId = ''
)
$ErrorActionPreference = 'Stop'
$project = '7687d766-c8a1-4049-827f-e142017aa728'
$response = Invoke-WebRequest -Uri "https://u.expo.dev/$project" -Headers @{
    'expo-platform' = 'android'
    'expo-runtime-version' = $Runtime
    'expo-channel-name' = $Channel
    'expo-protocol-version' = '1'
    'accept' = 'multipart/mixed,application/json'
}
$body = if ($response.Content -is [byte[]]) {
    [Text.Encoding]::UTF8.GetString($response.Content)
} else { [string]$response.Content }
$manifest = $null
$extensions = $null
foreach ($part in [regex]::Matches($body, '(?m)^\{.*\}\r?$')) {
    $value = $part.Value | ConvertFrom-Json
    if ($value.id) { $manifest = $value }
    if ($value.assetRequestHeaders) { $extensions = $value }
}
if (!$manifest) { throw 'No update manifest was returned for this channel/runtime.' }
if ($ExpectedUpdateId -and $manifest.id -ne $ExpectedUpdateId) {
    throw "Expected update $ExpectedUpdateId but received $($manifest.id)."
}
Write-Output "Manifest HTTP $($response.StatusCode): $($manifest.id) ($($manifest.runtimeVersion))"
$verified = 0
$downloadPath = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
try {
    foreach ($asset in @($manifest.launchAsset) + @($manifest.assets)) {
        $headers = @{}
        if ($extensions) {
            $assetHeaders = $extensions.assetRequestHeaders.PSObject.Properties[$asset.key].Value
            foreach ($header in $assetHeaders.PSObject.Properties) {
                $headers[$header.Name] = [string]$header.Value
            }
        }
        # Authorization values remain in memory and are never printed.
        Invoke-WebRequest -Uri $asset.url -Headers $headers -OutFile $downloadPath -TimeoutSec 60
        $sha = [Security.Cryptography.SHA256]::Create()
        $stream = [IO.File]::OpenRead($downloadPath)
        try { $hash = [Convert]::ToBase64String($sha.ComputeHash($stream)).TrimEnd('=').Replace('+', '-').Replace('/', '_') }
        finally { $stream.Dispose(); $sha.Dispose() }
        if ($hash -ne $asset.hash) { throw "Asset integrity check failed: $($asset.key)" }
        $verified++
        Write-Output "Verified $verified/$($manifest.assets.Count + 1): $($asset.contentType)"
    }
    Write-Output "PASS: all $verified downloads succeeded and matched their SHA-256 hashes."
} finally {
    if (Test-Path -LiteralPath $downloadPath) { Remove-Item -LiteralPath $downloadPath }
}
