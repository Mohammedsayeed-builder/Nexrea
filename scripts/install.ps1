#requires -Version 5.1
<#
.SYNOPSIS
  REAforge installer for Windows PowerShell.

.DESCRIPTION
  Downloads the repository ZIP, installs pinned dependencies, builds the two
  MCP servers, and creates reaforge.cmd, reaforge-combined.cmd and
  reaforge-connect.cmd. Analyses in %LOCALAPPDATA%\REAforge\state are separate
  from the managed code directory and are not touched.

.EXAMPLE
  irm https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.ps1 | iex

.EXAMPLE
  .\install.ps1 -Client opencode -Combined
#>
[CmdletBinding()]
param(
  [Alias("Ref")]
  [string]$Branch = $(if ($env:REAFORGE_REF) { $env:REAFORGE_REF } else { "main" }),

  [Alias("Home")]
  [string]$InstallDir = $env:REAFORGE_HOME,

  [string]$BinDir = $env:REAFORGE_BIN_DIR,
  [string]$Client = $env:REAFORGE_CLIENT,

  [string]$Repo = $(if ($env:REAFORGE_REPO) { $env:REAFORGE_REPO } else { "Mohammedsayeed-builder/REAforge" }),
  [string]$ZipUrl = $env:REAFORGE_TARBALL,

  [switch]$Combined,
  [switch]$Build,
  [switch]$NoLink,
  [switch]$NoConnect,
  [switch]$KeepDev
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$doBuild = $Build -or ($env:REAFORGE_BUILD -eq "1")

$DragonFrames = @(
@'
      \||/       REAforge __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;
'@
@'
      \||/       REAforge __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~
'@
@'
      \||/       REAforge __VERSION__
      |  O___oO~~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~~
'@
@'
      \||/       REAforge __VERSION__
      |  o___oo~* Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~~
'@
@'
      \||/       REAforge __VERSION__
      |  -___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~
'@
@'
      \||/       REAforge __VERSION__
      |  @___oo* Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;
'@
@'
      \||/       REAforge __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;
'@
@'
      \||/       REAforge __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;
'@
)

$dragonAnimate = $false
try {
  $dragonAnimate = (-not [Console]::IsOutputRedirected) -and (-not $env:CI) -and
    ($env:REAFORGE_NO_ANIMATION -ne "1") -and ($env:TERM -ne "dumb")
} catch {
  $dragonAnimate = $false
}

function Say([string]$Message) { Write-Host "[REAforge] $Message" }
function Stop-Install([string]$Message) { throw "[REAforge] $Message" }
function Write-Dragon([string]$Message) { Write-Host "  \||/  $Message" -ForegroundColor Cyan }

function Show-TuiBanner {
  param([string]$Version, [string]$Action, [string]$NpmVersion)
  $expandedFrames = @()
  foreach ($frame in $DragonFrames) {
    $expandedFrames += (($frame -replace '__VERSION__', $Version).TrimEnd("`r", "`n"))
  }
  $lineCount = 11
  Write-Host ""
  if ($dragonAnimate) {
    $padWidth = 0
    foreach ($frame in $expandedFrames) {
      foreach ($line in ($frame -split "`r?`n")) {
        if ($line.Length -gt $padWidth) { $padWidth = $line.Length }
      }
    }
    $esc = [char]27
    $onWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
    try {
      try { [Console]::CursorVisible = $false } catch {}
      for ($i = 0; $i -lt $expandedFrames.Count; $i++) {
        $lines = $expandedFrames[$i] -split "`r?`n"
        if ($onWindows) {
          if ($i -eq 0) { $top = [Console]::CursorTop }
          [Console]::SetCursorPosition(0, $top)
        } elseif ($i -gt 0) {
          Write-Host ("$esc[$($lineCount)A") -NoNewline
        }
        foreach ($line in $lines) {
          Write-Host ($line.PadRight($padWidth)) -ForegroundColor Cyan
        }
        if ($i -lt ($expandedFrames.Count - 1)) { Start-Sleep -Milliseconds 80 }
      }
    }
    finally {
      try { [Console]::CursorVisible = $true } catch {}
    }
  } else {
    foreach ($line in ($expandedFrames[-1] -split "`r?`n")) {
      Write-Host ($line) -ForegroundColor Cyan
    }
  }
  Write-Host ""
  Write-Host "  Version    $Version" -ForegroundColor Green
  Write-Host "  Action     $Action" -ForegroundColor White
  Write-Host "  Source     $Repo@$Branch" -ForegroundColor White
  Write-Host "  Node       $nodeVersion | npm $NpmVersion" -ForegroundColor White
  Write-Host "  Install    $InstallDir" -ForegroundColor White
  if (-not $NoLink) { Write-Host "  Commands   $BinDir" -ForegroundColor White }
  Write-Host ""
}

if (-not $InstallDir) {
  $base = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME ".local" }
  $InstallDir = Join-Path $base "REAforge"
}
if (-not $BinDir) { $BinDir = Join-Path $InstallDir "bin" }

$fullInstall = [IO.Path]::GetFullPath($InstallDir)
$root = [IO.Path]::GetPathRoot($fullInstall)
if ($fullInstall -eq $root -or $fullInstall.TrimEnd('\', '/') -eq $HOME.TrimEnd('\', '/')) {
  Stop-Install "refusing unsafe install directory: $fullInstall"
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) { Stop-Install "Node.js 22+ is required. Install it from https://nodejs.org or winget." }
$nodePath = $nodeCmd.Source
$nodeVersion = & $nodePath -p "process.versions.node"
if ([int]($nodeVersion.Split(".")[0]) -lt 22) {
  Stop-Install "Node.js 22+ is required; found $nodeVersion at $nodePath."
}

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) { $npmCmd = Get-Command npm -ErrorAction SilentlyContinue }
if (-not $npmCmd) { Stop-Install "npm was not found. Install Node.js with npm." }
$npmPath = $npmCmd.Source
$npmVersion = (& $npmPath --version 2>$null | Select-Object -First 1)
if (-not $npmVersion) { $npmVersion = "unknown" }

Write-Host ""
Write-Host "  \||/  REAforge installer" -ForegroundColor Cyan
Write-Host "        Created by Mohammed Sayeed" -ForegroundColor Magenta
Write-Host "  @ $Repo@$Branch" -ForegroundColor DarkGray
Write-Host ""

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("reaforge-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  $zip = Join-Path $tmp "source.zip"
  $url = if ($ZipUrl) { $ZipUrl } else { "https://codeload.github.com/$Repo/zip/$Branch" }
  Write-Dragon "Downloading REAforge source"
  Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
  Write-Dragon "OK  source archive downloaded"

  $extract = Join-Path $tmp "extract"
  Expand-Archive -Path $zip -DestinationPath $extract -Force
  $src = Get-ChildItem -Path $extract -Directory | Select-Object -First 1
  if (-not $src) { Stop-Install "the downloaded archive is empty." }
  if (-not (Test-Path (Join-Path $src.FullName "package.json"))) {
    Stop-Install "the downloaded archive does not look like REAforge (package.json missing)."
  }
  if (-not (Test-Path (Join-Path $src.FullName "package-lock.json"))) {
    Stop-Install "package-lock.json is missing; refusing an unpinned install."
  }

  $pkg = Get-Content (Join-Path $src.FullName "package.json") -Raw | ConvertFrom-Json
  $version = $pkg.version
  $marker = Join-Path $InstallDir ".reaforge-install"
  $action = if (Test-Path $marker) { "Update" } else { "Install" }
  Show-TuiBanner -Version $version -Action $action -NpmVersion $npmVersion

  if ((Test-Path $InstallDir) -and -not (Test-Path $marker)) {
    if (Get-ChildItem -Force $InstallDir | Select-Object -First 1) {
      Stop-Install "$InstallDir already exists and was not created by this installer. Choose another directory with -InstallDir."
    }
  }

  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  if (Test-Path $marker) {
    Get-ChildItem -Force $InstallDir |
      Where-Object { $_.Name -ne ".reaforge-install" } |
      Remove-Item -Recurse -Force
  }
  Get-ChildItem -Force $src.FullName | Copy-Item -Destination $InstallDir -Recurse -Force
  Set-Content -Path $marker -Value "REAforge managed install. Re-run scripts/install.ps1 to replace it." -Encoding ASCII

  Push-Location $InstallDir
  try {
    $haveDist = (-not $doBuild) -and
      (Test-Path (Join-Path $InstallDir "dist/server/reader-main.js")) -and
      (Test-Path (Join-Path $InstallDir "dist/server/combined-main.js"))

    if ($haveDist) {
      Say "Using prebuilt dist from the archive"
      Write-Dragon "Installing runtime dependencies (production only)"
      & $npmPath ci --omit=dev --omit=optional --no-audit --no-fund
      if ($LASTEXITCODE -ne 0) { Stop-Install "npm ci failed with exit code $LASTEXITCODE." }
      Write-Dragon "OK  runtime dependencies installed"
    }
    else {
      Write-Dragon "Installing dependencies (pinned lockfile)"
      & $npmPath ci --no-audit --no-fund
      if ($LASTEXITCODE -ne 0) { Stop-Install "npm ci failed with exit code $LASTEXITCODE." }

      Write-Dragon "Building"
      & $npmPath run build
      if ($LASTEXITCODE -ne 0) { Stop-Install "npm run build failed with exit code $LASTEXITCODE." }

      if (-not (Test-Path (Join-Path $InstallDir "dist/server/reader-main.js"))) {
        Stop-Install "build did not emit dist/server/reader-main.js."
      }

      if (-not $KeepDev) {
        Write-Dragon "Removing build-only dependencies"
        & $npmPath prune --omit=dev --no-audit --no-fund | Out-Null
        if ($LASTEXITCODE -ne 0) { Stop-Install "npm prune failed with exit code $LASTEXITCODE." }
      }
    }
  }
  finally {
    Pop-Location
  }

  if (-not $NoLink) {
    New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
    $wrappers = @{
      "reaforge" = "dist\server\reader-main.js"
      "reaforge-combined" = "dist\server\combined-main.js"
      "reaforge-connect" = "scripts\connect.mjs"
    }
    foreach ($name in $wrappers.Keys) {
      $target = Join-Path $InstallDir $wrappers[$name]
      $content = "@echo off`r`n`"$nodePath`" `"$target`" %*`r`n"
      Set-Content -Path (Join-Path $BinDir "$name.cmd") -Value $content -Encoding ASCII
    }
    Say "Commands: $BinDir\reaforge.cmd, reaforge-combined.cmd, reaforge-connect.cmd"
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if (($userPath -split ";") -notcontains $BinDir) {
      Say "Add to PATH (new terminals): [Environment]::SetEnvironmentVariable('Path', '$BinDir;' + [Environment]::GetEnvironmentVariable('Path', 'User'), 'User')"
    }
  }

  Write-Host ""
  Write-Host "  \||/  REAforge $version installed" -ForegroundColor Green
  Write-Host "        Created by Mohammed Sayeed" -ForegroundColor Magenta
  Write-Host "  Location  $InstallDir" -ForegroundColor White
  Write-Host ""

  if ($Client) {
    $connect = if ($env:OS -eq "Windows_NT") {
      Join-Path $BinDir "reaforge-connect.cmd"
    } else {
      Join-Path $InstallDir "scripts/connect.mjs"
    }
    if (-not (Test-Path $connect)) { Stop-Install "cannot register $Client because -NoLink was used." }
    $arguments = @("install", $Client)
    if ($Combined) {
      $env:REAFORGE_COMBINED = "1"
      $arguments += "--combined"
    }
    if ($env:OS -eq "Windows_NT") {
      & $connect @arguments
    } else {
      & $nodePath $connect @arguments
    }
    if ($LASTEXITCODE -ne 0) { Stop-Install "client registration failed with exit code $LASTEXITCODE." }
  }
  else {
    $mode = if ($Combined) { "combined (302 tools)" } else { "reader-only (17 tools)" }
    Say "Mode for registration: $mode"
    $interactive = (-not $NoConnect) -and (-not $env:CI) -and
      (-not [Console]::IsInputRedirected) -and (-not [Console]::IsOutputRedirected)
    if ($interactive) {
      $connect = if ($env:OS -eq "Windows_NT") {
        Join-Path $BinDir "reaforge-connect.cmd"
      } else {
        Join-Path $InstallDir "scripts/connect.mjs"
      }
      if (Test-Path $connect) {
        Say "Starting the client setup menu"
        $menuArgs = @("menu")
        if ($Combined) { $menuArgs += "--combined" }
        if ($env:OS -eq "Windows_NT") {
          & $connect @menuArgs
        } else {
          & $nodePath $connect @menuArgs
        }
        if ($LASTEXITCODE -ne 0) {
          Say "Client setup exited with code $LASTEXITCODE; run reaforge-connect menu to retry."
        }
      }
    }
    Say "Next: reaforge-connect doctor"
    Say "      reaforge-connect menu             # choose a client and connect it"
    Say "      reaforge-connect install opencode # or claude, cursor, codex, gemini, vscode, windsurf"
  }
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
