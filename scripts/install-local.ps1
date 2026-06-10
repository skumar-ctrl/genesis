#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Compile the Genesis CLI from this workspace and expose it system-wide as `genesis`.

.DESCRIPTION
  This is the dev-loop way to use Genesis from anywhere on your machine before
  the packages are published to a registry. It:

    1. Compiles @genesis/engine, @genesis/standards-core, @genesis/projen-genesis,
       and @genesis/cli (skipping lint to side-step a fixture lint quirk).
    2. Runs `pnpm link --global` from packages/cli so the `genesis` binary is
       added to your pnpm global bin directory.

  After running this once, edit-and-recompile is enough — the symlink picks up
  changes on the next CLI invocation. Re-run this script after pulling new
  changes if the build output structure changes.

.EXAMPLE
  pwsh -File scripts/install-local.ps1
  genesis --version
  genesis explain ARCH-001

.NOTES
  - Requires pnpm 9+ and Node 20+.
  - On Windows, ensure $env:LOCALAPPDATA\pnpm is on your PATH (run `pnpm setup`
    once if not — open a new terminal afterwards).
#>

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot  = Split-Path -Parent $ScriptDir

# ---------------------------------------------------------------------------
# Ensure pnpm's global bin directory is discoverable AND set as PNPM_HOME for
# the current process. `pnpm setup` writes PNPM_HOME to the user environment
# but on some Windows configurations doesn't successfully append it to the
# user PATH, and child PowerShell processes started before `pnpm setup` ran
# don't inherit the env var. We also need PNPM_HOME set in *this* process so
# `pnpm link --global` knows where to put the binary.
# ---------------------------------------------------------------------------
$PnpmDir = if (-not [string]::IsNullOrEmpty($env:PNPM_HOME)) {
  $env:PNPM_HOME
} elseif (-not [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable('PNPM_HOME', 'User'))) {
  [Environment]::GetEnvironmentVariable('PNPM_HOME', 'User')
} else {
  "$env:LOCALAPPDATA\pnpm"
}
if (-not (Test-Path $PnpmDir)) {
  New-Item -ItemType Directory -Path $PnpmDir | Out-Null
}

# Persist for future terminals
if ([string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable('PNPM_HOME', 'User'))) {
  [Environment]::SetEnvironmentVariable('PNPM_HOME', $PnpmDir, 'User')
  Write-Host "=> Set persisted user PNPM_HOME=$PnpmDir." -ForegroundColor Cyan
}
$persistedPath = [Environment]::GetEnvironmentVariable('PATH', 'User')
if (-not (($persistedPath -split ';') -contains $PnpmDir)) {
  $newPath = if ([string]::IsNullOrEmpty($persistedPath)) { $PnpmDir } else { "$PnpmDir;$persistedPath" }
  [Environment]::SetEnvironmentVariable('PATH', $newPath, 'User')
  Write-Host "=> Added $PnpmDir to persisted user PATH." -ForegroundColor Cyan
}

# Patch the *current* process so the pnpm calls below can see them
$env:PNPM_HOME = $PnpmDir
if (-not (($env:PATH -split ';') -contains $PnpmDir)) {
  $env:PATH = "$PnpmDir;$env:PATH"
}

Write-Host "=> Compiling packages..." -ForegroundColor Cyan
pnpm --filter @genesis/engine          compile
pnpm --filter @genesis/standards-core  compile
pnpm --filter @genesis/projen-genesis  compile
pnpm --filter @genesis/cli             compile

Write-Host ""
Write-Host "=> Linking @genesis/cli globally..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot 'packages\cli')
try {
  pnpm link --global
}
finally {
  Pop-Location
}

Write-Host ""
Write-Host "=> Verifying..." -ForegroundColor Cyan
$genesisPath = (Get-Command genesis -ErrorAction SilentlyContinue)
if ($null -eq $genesisPath) {
  Write-Warning "`genesis` command not found on PATH. Run `pnpm setup` and reopen your terminal."
  exit 1
}
Write-Host "Found: $($genesisPath.Source)"
$version = & genesis --version
Write-Host "genesis --version: $version"

Write-Host ""
Write-Host "Done. Try: genesis --help, genesis doctor, genesis explain ARCH-001" -ForegroundColor Green
