# Deploys a web change: rebuilds the shared app image and recreates the installed apps' containers (web, flow, config and mcp,
# as COMPOSE_PROFILES in .env lists them; install.ps1 -Apps changes that). An .env that names no app is one from before the
# choice: it gets every app first, and one from before the record of offered choices (INSTALL_CHOICES_OFFERED) keeps SearXNG, which ran
# before it was a choice. Containers of apps and SearXNG that are no longer installed are removed. The agent-runner is
# recreated only with -WithRunner, and only while no agent run is in progress: recreating it kills a running run
# (WWW-010, 2026-10-19: a vault review was lost that way). -Force recreates it anyway.
# -WithApi also rebuilds and recreates PowerLoom's API (it migrates the database at start), under the same guard, since
# a run in progress reports its end to it; it goes first, so a new web and runner find the migrated schema.
# With -WithRunner it also rebuilds and recreates the services that run the app image or an image of their own: the sandbox and
# its egress proxy, the browser and its egress proxy (Deployment.OptionServices.ps1), under the same guard, after the apps
# and before the runner: recreating the sandbox removes the runs' sandboxes. A sandbox image that does not exist yet is built first.
# The guard then also counts the open chat sandboxes and browser sessions (read from those services), which the run guard
# skips: it refuses with their list, unless -Force.
# Last, it starts every service the current profiles enable that has no container yet (a service added to the compose
# file, or a profile switched on in .env, such as observability), without recreating any existing container.
# The self-update (Update-PowerLoom.ps1) adds: -WaitForRuns, which lets agent runs in progress finish (the maintenance
# lease starts no new one) for up to -WaitMinutes instead of refusing; -BuildOnly, then -SkipBuild, to split the build
# from the recreation; -RollbackOnFailure, which keeps the running images and goes back to them when a step fails.
# On the live stack it also installs and starts DevHub, when this install uses it and it is not installed or running
# (Deployment.DevHubUpdate.ps1): a problem there is one warning, never a failed deployment.
# An update's recreation also applies PowerLoom's configuration on this PC (Apply-VaultHostSetup.ps1), the same way.
# No value binds by its position: a stray one fails instead of landing in another parameter.
[CmdletBinding(PositionalBinding = $false)]
param(
    [switch]$WithApi,
    [switch]$WithRunner,
    [switch]$Force,
    # The global compose options another stack needs, in pairs: -ComposeArgs -p,powerloom-flowdev,-f,docker-compose.yml,--env-file,.env.flowdev
    [string[]]$ComposeArgs = @(),
    # The tag of the images this deploy builds and runs. Compose's own default is dev, so only this script (and install.ps1)
    # ever writes the live tag: a build elsewhere cannot retag the images the live stack runs.
    [string]$ImageTag = "live",
    [switch]$WaitForRuns,
    [int]$WaitMinutes = 240,
    [switch]$BuildOnly,
    [switch]$SkipBuild,
    [switch]$RollbackOnFailure,
    # Passed by updaters that switch a checkout from main to the release branch; the checkout check no longer needs it.
    [switch]$BranchSwitch
)

$ErrorActionPreference = "Stop"
. "$PSScriptRoot/Deployment.Apps.ps1"
. "$PSScriptRoot/Deployment.TimeZone.ps1"
. "$PSScriptRoot/Deployment.AppContainers.ps1"
. "$PSScriptRoot/Deployment.Checkout.ps1"
. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.ShippedSkills.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"
. "$PSScriptRoot/Deployment.OptionServices.ps1"
. "$PSScriptRoot/Deployment.Observability.ps1"
. "$PSScriptRoot/Deployment.Host.ps1"
. "$PSScriptRoot/Deployment.DevHub.ps1"
. "$PSScriptRoot/Deployment.DevHubUpdate.ps1"
. "$PSScriptRoot/Deployment.UpdateSchedule.ps1"
. "$PSScriptRoot/Deployment.VaultHostSetup.ps1"
# Chat sessions (the MCP server's runs, stage chat) don't hold the guard: they report their end later and survive a restart.
$RunningRunsSql = "select id || ' ' || stage || ' ' || coalesce(item_id, '-') || ' since ' || to_char(started_at, 'HH24:MI') from agent_run where outcome = 'running' and stage <> 'chat' order by id"

function Get-RunningRuns {
    return Invoke-DatabaseQuery $RunningRunsSql "Could not read the runs in progress from the database."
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

# Before the containers are recreated, which read DEVHUB_URL and DEVHUB_TOKEN from .env. Only the live stack: another stack's
# deployment must not touch this PC's DevHub.
function Invoke-DevHubUpdate {
    if ($BuildOnly -or $ComposeArgs.Count -gt 0) {
        return
    }

    Update-DevHubInstallation (Join-Path (Get-Location) ".env") (Split-Path -Parent (Get-Location))
}

# The recreation that ends an update (-RollbackOnFailure is the updater's; -BuildOnly is the update's build step), never a
# deployment by hand or of another stack. Every updater runs this release's deploy-web.ps1 after moving the checkout, even
# one that was loaded before this release's steps existed, so those steps are started here.
function Test-EndOfUpdate {
    return $RollbackOnFailure -and -not $BuildOnly -and $ComposeArgs.Count -eq 0
}

# The first update to this release registers the task again here.
function Request-UpdateTaskRepair {
    if (Test-EndOfUpdate) {
        Start-UpdateTaskRepair
    }
}

function Update-VaultHostSetup {
    if (Test-EndOfUpdate) {
        Invoke-VaultHostSetupSafely
    }
}

Set-Location (Join-Path $PSScriptRoot "..")
# The compose options and the image tag are in the environment only while the deployment runs; without -ComposeArgs the
# project, files and env file of the caller's shell are cleared, so the live `powerloom` project is always the target.
Invoke-WithComposeEnvironment $ComposeArgs $ImageTag {
    # First: compose refuses to read the file while POWERLOOM_SERVICE_TOKEN is empty, and Assert-ComposeProject below reads it.
    Initialize-ServiceToken (Get-DeploymentEnvFile)
    Initialize-PersonToken (Get-DeploymentEnvFile)
    # This PC's zone, for whatever has none of its own; compose reads it with the rest of the file.
    Initialize-HostTimeZone (Get-DeploymentEnvFile) | Out-Null
    Assert-ComposeProject
    # The checkout check and every compose call below read the profiles from .env.
    Update-LegacyAppProfiles (Join-Path (Get-Location) ".env")
    # An .env from before the record of offered choices keeps SearXNG, which ran before it was a choice (a profile now).
    Update-LegacyChoices (Join-Path (Get-Location) ".env")
    Assert-DeploymentCheckout (Join-Path $PSScriptRoot '..')
    Invoke-DevHubUpdate
    Invoke-PowerLoomDeployment
}

Update-VaultHostSetup
Request-UpdateTaskRepair
