# Deploys a web change: rebuilds the shared app image and recreates only the web container. The agent-runner is
# recreated only with -WithRunner, and only while no agent run is in progress: recreating it kills a running run
# (WWW-010, 2026-10-19: a vault review was lost that way). -Force recreates it anyway.
# -WithApi also rebuilds and recreates PowerLoom's API (it migrates the database at start), under the same guard, since
# a run in progress reports its end to it; it goes first, so a new web and runner find the migrated schema.
# Last, it starts every service the current profiles enable that has no container yet (a service added to the compose
# file, or a profile switched on in .env, such as observability), without recreating any existing container.
# The self-update (Update-PowerLoom.ps1) adds: -WaitForRuns, which lets agent runs in progress finish (the maintenance
# lease starts no new one) for up to -WaitMinutes instead of refusing; -BuildOnly, then -SkipBuild, to split the build
# from the recreation; -RollbackOnFailure, which keeps the running images and goes back to them when a step fails.
param(
    [switch]$WithApi,
    [switch]$WithRunner,
    [switch]$Force,
    [switch]$WaitForRuns,
    [int]$WaitMinutes = 240,
    [switch]$BuildOnly,
    [switch]$SkipBuild,
    [switch]$RollbackOnFailure,
    # The updater moving a checkout from main to the release branch: the release's compose file mounts other folders.
    [switch]$BranchSwitch
)

$ErrorActionPreference = "Stop"
. "$PSScriptRoot/Deployment.Compose.ps1"
. "$PSScriptRoot/Deployment.Checkout.ps1"
. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.ShippedSkills.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"
. "$PSScriptRoot/Deployment.Observability.ps1"
# Chat sessions (the MCP server's runs, stage chat) don't hold the guard: they report their end later and survive a restart.
$RunningRunsSql = "select id || ' ' || stage || ' ' || coalesce(item_id, '-') || ' since ' || to_char(started_at, 'HH24:MI') from agent_run where outcome = 'running' and stage <> 'chat' order by id"

function Get-RunningRuns {
    $rows = $RunningRunsSql | docker exec -i powerloom-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At'

    if ($LASTEXITCODE -ne 0) {
        throw "Could not read the runs in progress from the database."
    }

    return @($rows | Where-Object { $_ })
}

function Show-RunningRuns([string[]]$runs) {
    if ($runs.Count -eq 0) {
        Write-Host "No agent run in progress."

        return
    }

    Write-Host "Agent runs in progress:"
    $runs | ForEach-Object { Write-Host "  RUN-$_" }
}

# Services the current profiles enable whose container doesn't exist, not even stopped.
function Get-ServicesWithoutContainer {
    $enabled = Get-ComposeServices @('config', '--services')
    $created = Get-ComposeServices @('ps', '-a', '--services')

    return @($enabled | Where-Object { $_ -notin $created })
}

function Invoke-PowerLoomDeployment {
    # A failed monitoring cutover must abort before the app receives a new exporter hostname. A build alone recreates
    # nothing, so it leaves the viewer to the recreation.
    if (-not $BuildOnly) {
        Set-TelemetryDashboard
    }

    Invoke-Deployment
}

Set-Location (Join-Path $PSScriptRoot "..")
Assert-DeploymentCheckout (Join-Path $PSScriptRoot '..') -AcceptBindChanges:$BranchSwitch
Invoke-PowerLoomDeployment
