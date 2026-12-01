#Requires -Version 5.1
<#
.SYNOPSIS
    Open, restart, or stop the VenFlo backend and web dev servers in zellij.

.DESCRIPTION
    Creates (or re-attaches to) a zellij session named "venflo":
      - left pane  : FastAPI backend   -> http://localhost:8000
      - right pane : Vite dev server   -> http://localhost:5173  (proxies /api to 8000)

    The session opens in a new Windows Terminal tab/window when Windows Terminal is
    installed, otherwise zellij takes over the current console. Re-running the script
    attaches to the existing session instead of starting a second one.

    Closing the terminal only detaches the zellij session; the servers keep running.
    Use -Restart to stop the session and start a clean one, or -Stop to shut the
    session (and any leftover repo-owned dev processes) down.

.PARAMETER SessionName
    Name of the zellij session. Defaults to "venflo".

.PARAMETER DryRun
    Write the generated zellij layout and exit without starting anything.

.PARAMETER Restart
    Stop the existing session, free the dev ports, then start a fresh session.

.PARAMETER Stop
    Stop the existing session and free the dev ports, without starting anything.

.PARAMETER State
    Print the session state ("active", "exited", or "missing") and exit.
    Used by the VenFlo Dev launcher.

.EXAMPLE
    .\dev.cmd

.EXAMPLE
    .\dev.cmd -Restart

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\dev.ps1 -SessionName venflo-debug
#>
[CmdletBinding()]
param(
    [string]$SessionName = "venflo",
    [switch]$DryRun,
    [switch]$Restart,
    [switch]$Stop,
    [switch]$State
)

$ErrorActionPreference = "Stop"

if ($Stop -and $Restart) {
    throw "Use either -Stop or -Restart, not both."
}
if ($State -and ($Stop -or $Restart -or $DryRun)) {
    throw "-State cannot be combined with -Stop, -Restart, or -DryRun."
}
if ($DryRun -and ($Stop -or $Restart)) {
    throw "-DryRun cannot be combined with -Stop or -Restart."
}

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

function Test-DevPortListening {
    param([Parameter(Mandatory)][int]$Port)

    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1)
}

# Match paths from process command lines even when they use forward slashes.
function Test-RepoOwned {
    param(
        [string]$Text,
        [Parameter(Mandatory)][string]$RepoRoot
    )

    if (-not $Text) { return $false }
    $normalized = $Text -replace '/', '\'
    return $normalized.IndexOf($RepoRoot, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
}

function Get-RepoProcessRoot {
    param(
        [Parameter(Mandatory)]$Process,
        [Parameter(Mandatory)][string]$RepoRoot
    )

    $current = $Process
    while ($current.ParentProcessId -and $current.ParentProcessId -ne 0) {
        $parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($current.ParentProcessId)" -ErrorAction SilentlyContinue
        if (-not $parent) { break }

        $parentOwned = (Test-RepoOwned ([string]$parent.CommandLine) $RepoRoot) -or
                       (Test-RepoOwned ([string]$parent.ExecutablePath) $RepoRoot)
        if (-not $parentOwned) { break }
        $current = $parent
    }
    return $current
}

function Stop-VenFloDevEnvironment {
    param(
        [Parameter(Mandatory)][string]$Zellij,
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$RepoRoot
    )

    $state = Get-ZellijSessionState $Name
    if ($state -ne "missing") {
        Write-Host "Stopping zellij session '$Name'..."
        try {
            & $Zellij delete-session --force $Name 2>$null | Out-Null
        } catch {
            Write-Warning "zellij could not delete the session: $($_.Exception.Message)"
        }
        if ((Get-ZellijSessionState $Name) -ne "missing") {
            try {
                & $Zellij kill-session $Name 2>$null | Out-Null
            } catch {
                Write-Warning "zellij could not kill the session: $($_.Exception.Message)"
            }
        }
    }

    # Give zellij a moment to tear down the panes and release the ports.
    $deadline = (Get-Date).AddSeconds(5)
    while ((Get-Date) -lt $deadline) {
        $listening = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
            Where-Object { $_.LocalPort -in 8000, 5173 })
        if ($listening.Count -eq 0) { break }
        Start-Sleep -Milliseconds 250
    }

    # Kill only leftovers that belong to this repository; leave other apps alone.
    foreach ($port in 8000, 5173) {
        $connections = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
        foreach ($connection in $connections) {
            $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $($connection.OwningProcess)" -ErrorAction SilentlyContinue
            if (-not $owner) { continue }

            $ownedByRepo = (Test-RepoOwned ([string]$owner.CommandLine) $RepoRoot) -or
                           (Test-RepoOwned ([string]$owner.ExecutablePath) $RepoRoot)
            if (-not $ownedByRepo) {
                Write-Warning "Port $port is held by $($owner.Name) (PID $($owner.ProcessId)), which is outside this repository; leaving it running."
                continue
            }

            $root = Get-RepoProcessRoot -Process $owner -RepoRoot $RepoRoot
            Write-Host "Stopping $($root.Name) (PID $($root.ProcessId)) on port $port..."
            try {
                & taskkill.exe /PID $root.ProcessId /T /F 2>$null | Out-Null
            } catch {
                Write-Warning "Could not stop PID $($root.ProcessId): $($_.Exception.Message)"
            }
        }
    }
}

$sessionState = Get-ZellijSessionState $SessionName

if ($State) {
    Write-Output $sessionState
    exit 0
}

if ($Stop -or $Restart) {
    Stop-VenFloDevEnvironment -Zellij $Zellij -Name $SessionName -RepoRoot $RepoRoot
    if ($Stop) {
        Write-Host "VenFlo dev stopped."
        exit 0
    }
    $sessionState = "missing"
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

# Already inside zellij? Add this layout as a new tab rather than nesting.
if ($env:ZELLIJ) {
    Write-Host "Already inside zellij; adding the VenFlo layout as a new tab."
    & $Zellij --layout $layoutPath
    exit $LASTEXITCODE
}

if ($sessionState -eq "exited") {
    # A dead session would resurrect with suspended panes; start clean instead.
    & $Zellij delete-session --force $SessionName 2>$null | Out-Null
    $sessionState = "missing"
}

if ($sessionState -eq "active") {
    if (-not ((Test-DevPortListening 8000) -and (Test-DevPortListening 5173))) {
        Write-Warning "Session '$SessionName' is running, but not every dev server is listening (backend: 8000, web: 5173). Run 'VenFlo Dev.exe -Restart' for a clean restart."
    }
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
    # Always open a dedicated window. Reusing the most recent Windows Terminal
    # window races with an old session that is being stopped, which can leave
    # the new zellij session attached to a dying tab.
    $wtArgs = @(
        "-w", "new",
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
