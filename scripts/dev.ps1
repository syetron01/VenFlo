#Requires -Version 5.1
<#
.SYNOPSIS
    Open the VenFlo backend and web dev server side by side in a zellij session.

.DESCRIPTION
    Creates (or re-attaches to) a zellij session named "venflo":
      - left pane  : FastAPI backend   -> http://localhost:8000
      - right pane : Vite dev server   -> http://localhost:5173  (proxies /api to 8000)

    The session opens in a new Windows Terminal tab/window when Windows Terminal is
    installed, otherwise zellij takes over the current console. Re-running the script
    attaches to the existing session instead of starting a second one.

.PARAMETER SessionName
    Name of the zellij session. Defaults to "venflo".

.PARAMETER DryRun
    Write the generated zellij layout and exit without starting anything.

.EXAMPLE
    .\dev.cmd

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\dev.ps1 -SessionName venflo-debug
#>
[CmdletBinding()]
param(
    [string]$SessionName = "venflo",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$RepoRoot      = Split-Path -Parent $PSScriptRoot
$BackendDir    = Join-Path $RepoRoot "backend"
$WebDir        = Join-Path $RepoRoot "venflo-web"
$BackendPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

# --- locate zellij ----------------------------------------------------------
$Zellij = (Get-Command zellij.exe -ErrorAction SilentlyContinue).Source
if (-not $Zellij) {
    $candidate = Join-Path $env:LOCALAPPDATA "Zellij\zellij.exe"
    if (Test-Path -LiteralPath $candidate) { $Zellij = $candidate }
}
if (-not $Zellij) {
    throw "zellij not found. Install it (winget install zellij) or add it to PATH."
}

if (-not (Test-Path -LiteralPath $BackendPython)) {
    throw @"
Backend virtualenv not found: $BackendPython

Create it once with:
  cd backend
  python -m venv .venv
  .venv\Scripts\python.exe -m pip install -r requirements.txt
"@
}

# --- build the zellij layout -----------------------------------------------
# Forward slashes keep the paths free of KDL escape sequences.
function ConvertTo-KdlPath {
    param([Parameter(Mandatory)][string]$Path)
    return ($Path -replace '\\', '/')
}

$backendPath = ConvertTo-KdlPath $BackendDir
$webPath     = ConvertTo-KdlPath $WebDir

$backendCommand = "Set-Location -LiteralPath '$backendPath'; & '$backendPath/.venv/Scripts/python.exe' -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
$webCommand     = "Set-Location -LiteralPath '$webPath'; npm run dev"

$layout = @"
layout {
    default_tab_template {
        pane size=1 borderless=true {
            plugin location="tab-bar"
        }
        children
        pane size=1 borderless=true {
            plugin location="status-bar"
        }
    }

    tab name="dev" focus=true {
        pane split_direction="vertical" {
            pane name="backend" command="powershell.exe" {
                args "-NoLogo" "-NoExit" "-Command" "$backendCommand"
            }
            pane name="web" command="powershell.exe" {
                args "-NoLogo" "-NoExit" "-Command" "$webCommand"
            }
        }
    }
}
"@

$layoutPath = Join-Path ([System.IO.Path]::GetTempPath()) "venflo-dev-layout.kdl"
[System.IO.File]::WriteAllText($layoutPath, $layout, (New-Object System.Text.UTF8Encoding($false)))

if ($DryRun) {
    Write-Host "Layout written to: $layoutPath"
    Write-Output $layout
    exit 0
}

# --- session helpers --------------------------------------------------------
function Get-ZellijSessionState {
    param([Parameter(Mandatory)][string]$Name)

    try {
        $sessions = & $Zellij list-sessions --no-formatting 2>$null
    } catch {
        return "missing"
    }
    if (-not $sessions) { return "missing" }

    foreach ($line in ($sessions -split "`r?`n")) {
        if ($line -notmatch ('^\s*' + [regex]::Escape($Name) + '(\s|$)')) { continue }
        if ($line -match 'EXITED') { return "exited" }
        return "active"
    }
    return "missing"
}

# Already inside zellij? Add this layout as a new tab rather than nesting.
if ($env:ZELLIJ) {
    Write-Host "Already inside zellij; adding the VenFlo layout as a new tab."
    & $Zellij --layout $layoutPath
    exit $LASTEXITCODE
}

$sessionState = Get-ZellijSessionState $SessionName
if ($sessionState -eq "exited") {
    # A dead session would resurrect with suspended panes; start clean instead.
    & $Zellij delete-session --force $SessionName 2>$null | Out-Null
    $sessionState = "missing"
}

if ($sessionState -eq "active") {
    $zellijArgs = @("attach", $SessionName)
} else {
    $zellijArgs = @("--session", $SessionName, "--new-session-with-layout", $layoutPath)
}

# --- open a terminal --------------------------------------------------------
function ConvertTo-QuotedArgument {
    param([string]$Value)

    if ($Value -match '[\s"]') {
        return '"' + ($Value -replace '"', '\"') + '"'
    }
    return $Value
}

$WindowsTerminal = (Get-Command wt.exe -ErrorAction SilentlyContinue).Source

if ($WindowsTerminal) {
    $wtArgs = @(
        "new-tab",
        "--title", "VenFlo dev",
        "--startingDirectory", $RepoRoot,
        $Zellij
    ) + $zellijArgs

    $quoted = $wtArgs | ForEach-Object { ConvertTo-QuotedArgument $_ }
    Start-Process -FilePath $WindowsTerminal -ArgumentList ($quoted -join " ")

    Write-Host "Opened VenFlo dev in Windows Terminal (zellij session: $SessionName)."
    Write-Host "  backend: http://localhost:8000/docs"
    Write-Host "  web:     http://localhost:5173"
} else {
    Write-Host "Windows Terminal not found; starting zellij in this console."
    & $Zellij @zellijArgs
}
