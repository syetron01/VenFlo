#Requires -Version 5.1
<#
.SYNOPSIS
    Build "VenFlo Dev.exe" and add it to the Start menu.

.DESCRIPTION
    Compiles tools\venflo-launcher\Launcher.cs with the .NET Framework C#
    compiler into "VenFlo Dev.exe" in the repository root, generating an app
    icon from the VenFlo logo. Unless -NoShortcut is passed, a shortcut is
    written to the current user's Start menu so the launcher shows up when
    pressing the Windows key and typing "VenFlo".

.EXAMPLE
    .\tools\venflo-launcher\build.ps1

.EXAMPLE
    .\tools\venflo-launcher\build.ps1 -NoShortcut
#>
[CmdletBinding()]
param(
    [switch]$NoShortcut
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Source   = Join-Path $PSScriptRoot "Launcher.cs"
$IconPath = Join-Path $PSScriptRoot "VenFloDev.ico"
$LogoPath = Join-Path $RepoRoot "venflo-web\src\assets\logo.png"
if (-not (Test-Path -LiteralPath $LogoPath)) {
    $LogoPath = Join-Path $RepoRoot "venflo-web\public\logo.png"
}
$ExePath  = Join-Path $RepoRoot "VenFlo Dev.exe"

# --- locate the .NET Framework C# compiler --------------------------------
$Csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path -LiteralPath $Csc)) {
    $Csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path -LiteralPath $Csc)) {
    throw "Could not find csc.exe (the .NET Framework C# compiler)."
}

# --- generate a .ico from the VenFlo logo ---------------------------------
function New-AppIcon {
    param(
        [Parameter(Mandatory)][string]$LogoPath,
        [Parameter(Mandatory)][string]$IconPath
    )

    Add-Type -AssemblyName System.Drawing

    $logo = [System.Drawing.Image]::FromFile($LogoPath)
    $sizes = 16, 24, 32, 48, 64, 128, 256
    $frames = New-Object System.Collections.Generic.List[byte[]]

    try {
        foreach ($size in $sizes) {
            $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList @(
                $size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
            )

            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                $graphics.Clear([System.Drawing.Color]::Transparent)

                $pad = [Math]::Max(1, [int][Math]::Round($size * 0.04))
                $side = $size - (2 * $pad)
                $radius = [Math]::Max(2, [int][Math]::Round($size * 0.2))

                $path = New-Object System.Drawing.Drawing2D.GraphicsPath
                try {
                    $path.AddArc($pad, $pad, $radius * 2, $radius * 2, 180, 90)
                    $path.AddArc($pad + $side - ($radius * 2), $pad, $radius * 2, $radius * 2, 270, 90)
                    $path.AddArc($pad + $side - ($radius * 2), $pad + $side - ($radius * 2), $radius * 2, $radius * 2, 0, 90)
                    $path.AddArc($pad, $pad + $side - ($radius * 2), $radius * 2, $radius * 2, 90, 90)
                    $path.CloseFigure()

                    $background = New-Object System.Drawing.SolidBrush -ArgumentList ([System.Drawing.Color]::White)
                    try { $graphics.FillPath($background, $path) } finally { $background.Dispose() }

                    $borderWidth = [single][Math]::Max(1, $size / 96.0)
                    $border = New-Object System.Drawing.Pen -ArgumentList (
                        [System.Drawing.Color]::FromArgb(70, 70, 82), $borderWidth
                    )
                    try { $graphics.DrawPath($border, $path) } finally { $border.Dispose() }

                    $inset = [int][Math]::Round($size * 0.14)
                    $box = $size - (2 * $inset)
                    $scale = [Math]::Min($box / $logo.Width, $box / $logo.Height)
                    $logoWidth = [int][Math]::Max(1, [Math]::Round($logo.Width * $scale))
                    $logoHeight = [int][Math]::Max(1, [Math]::Round($logo.Height * $scale))
                    $logoX = [int][Math]::Round(($size - $logoWidth) / 2)
                    $logoY = [int][Math]::Round(($size - $logoHeight) / 2)

                    $graphics.DrawImage($logo, $logoX, $logoY, $logoWidth, $logoHeight)
                } finally {
                    $path.Dispose()
                }
            } finally {
                $graphics.Dispose()
            }

            try {
                if ($size -ge 256) {
                    # 256px frames are conventionally PNG-compressed (Explorer supports this).
                    $stream = New-Object System.IO.MemoryStream
                    try {
                        $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
                        $frames.Add($stream.ToArray())
                    } finally {
                        $stream.Dispose()
                    }
                } else {
                    $rect = New-Object System.Drawing.Rectangle -ArgumentList @(0, 0, $size, $size)
                    $locked = $bitmap.LockBits(
                        $rect,
                        [System.Drawing.Imaging.ImageLockMode]::ReadOnly,
                        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
                    )

                    try {
                        $stride = $locked.Stride
                        $raw = New-Object byte[] ($stride * $size)
                        [System.Runtime.InteropServices.Marshal]::Copy($locked.Scan0, $raw, 0, $raw.Length)
                    } finally {
                        $bitmap.UnlockBits($locked)
                    }

                    # ICO bitmap frames store rows bottom-up.
                    $pixels = New-Object byte[] ($size * $size * 4)
                    for ($row = 0; $row -lt $size; $row++) {
                        $sourceOffset = ($size - 1 - $row) * $stride
                        [System.Array]::Copy($raw, $sourceOffset, $pixels, $row * $size * 4, $size * 4)
                    }

                    $maskRowBytes = [int]([Math]::Ceiling($size / 32.0) * 4)
                    $mask = New-Object byte[] ($maskRowBytes * $size)

                    $frame = New-Object System.IO.MemoryStream
                    $frameWriter = New-Object System.IO.BinaryWriter($frame)
                    try {
                        # BITMAPINFOHEADER (height doubled: XOR bitmap + AND mask)
                        $frameWriter.Write([UInt32]40)
                        $frameWriter.Write([Int32]$size)
                        $frameWriter.Write([Int32]($size * 2))
                        $frameWriter.Write([UInt16]1)
                        $frameWriter.Write([UInt16]32)
                        $frameWriter.Write([UInt32]0)
                        $frameWriter.Write([UInt32]($pixels.Length + $mask.Length))
                        $frameWriter.Write([Int32]0)
                        $frameWriter.Write([Int32]0)
                        $frameWriter.Write([UInt32]0)
                        $frameWriter.Write([UInt32]0)

                        $frameWriter.Write($pixels)
                        $frameWriter.Write($mask)
                        $frameWriter.Flush()

                        $frames.Add($frame.ToArray())
                    } finally {
                        $frameWriter.Dispose()
                        $frame.Dispose()
                    }
                }
            } finally {
                $bitmap.Dispose()
            }
        }
    } finally {
        $logo.Dispose()
    }

    $file = [System.IO.File]::Create($IconPath)
    $writer = New-Object System.IO.BinaryWriter($file)
    try {
        $writer.Write([UInt16]0)
        $writer.Write([UInt16]1)
        $writer.Write([UInt16]$sizes.Count)

        $offset = 6 + (16 * $sizes.Count)

        for ($i = 0; $i -lt $sizes.Count; $i++) {
            $size = $sizes[$i]
            $frame = $frames[$i]
            $dimension = if ($size -ge 256) { 0 } else { $size }

            $writer.Write([byte]$dimension)
            $writer.Write([byte]$dimension)
            $writer.Write([byte]0)
            $writer.Write([byte]0)
            $writer.Write([UInt16]1)
            $writer.Write([UInt16]32)
            $writer.Write([UInt32]$frame.Length)
            $writer.Write([UInt32]$offset)

            $offset += $frame.Length
        }

        foreach ($frame in $frames) {
            $writer.Write($frame)
        }
    } finally {
        $writer.Dispose()
        $file.Dispose()
    }
}

if (Test-Path -LiteralPath $LogoPath) {
    New-AppIcon -LogoPath $LogoPath -IconPath $IconPath
} else {
    Write-Warning "Logo not found at $LogoPath; building without a custom icon."
}

# --- compile ---------------------------------------------------------------
if (-not (Test-Path -LiteralPath $Source)) {
    throw "Launcher source not found: $Source"
}

$cscArgs = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/platform:anycpu",
    "/out:$ExePath",
    "/reference:System.dll",
    "/reference:System.Drawing.dll",
    "/reference:System.Windows.Forms.dll"
)

if (Test-Path -LiteralPath $IconPath) {
    $cscArgs += "/win32icon:$IconPath"
}

$cscArgs += $Source

& $Csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "Compilation failed (csc exit code $LASTEXITCODE)."
}

if (-not (Test-Path -LiteralPath $ExePath)) {
    throw "Compilation reported success but $ExePath is missing."
}

# --- register in the Start menu -------------------------------------------
if (-not $NoShortcut) {
    $startMenu = [Environment]::GetFolderPath("Programs")
    $shortcutPath = Join-Path $startMenu "VenFlo Dev.lnk"

    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $ExePath
    $shortcut.WorkingDirectory = $RepoRoot
    $shortcut.IconLocation = "$ExePath,0"
    $shortcut.Description = "Open the VenFlo backend and Vite dev server in zellij"
    $shortcut.Save()

    Write-Host "Start menu shortcut: $shortcutPath"
}

Write-Host "Built: $ExePath"
