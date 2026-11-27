<#
.SYNOPSIS
    Runs DevHub: a small HTTP API on this machine through which PowerLoom's agents (in Docker) start,
    inspect and stop local stacks (one DevHub.AppHost per project).

.DESCRIPTION
    Listens on 127.0.0.1 only; containers reach it as http://host.docker.internal:<port>.
    Every call except /health needs "Authorization: Bearer <token>", the dev-secrets value "dev-hub-token"
    (created on the first run; never printed).
    -Store names your dev-secrets store folder; without it DEV_SECRETS_VALUES_DIR does (PowerLoom's installer sets it).
    There is no default folder. A store without a project is fine: DevHub runs and says how to add the first one.
    -Log (the scheduled task): everything goes to <stack folder>/service/devhub.log, and a DevHub that fails is started
    again a few times.
    A stack stops when its time is up (ttlMinutes, default 60) and when DevHub stops (Ctrl+C).

    GET    /services                    runnable services
    POST   /stack {services, branch?, ttlMinutes?}   start (202); GET /stack until phase is ready or failed
    GET    /stack                       phase, services, start output
    GET    /stack/logs/{service}?lines=200&error=false
    DELETE /stack                       stop
    GET    /secrets/names               the dev-secrets value names (never the values)
    GET    /secrets/value?name=         one value, for PowerLoom's browser to type or fill in
    GET    /secrets/redaction           the values PowerLoom's browser hides in what it answers
    GET    /repos/branch?repo=&branch=  a branch of a repo's checkout on this PC (map.json repos) and its commit

.EXAMPLE
    ./Start-DevHub.ps1
#>
[CmdletBinding()]
param(
    [int] $Port,

    [string] $Store,

    [switch] $Log
)

$ErrorActionPreference = "Stop"

# Set before the shared scripts are loaded: they resolve the store from it.
if ($Store) {
    $env:DEV_SECRETS_VALUES_DIR = $Store
}

. "$PSScriptRoot/DevHub.Host.ps1"

if (-not $Port) {
    $Port = $DevHubDefaultPort
}

$store = Get-ValuesDir

if ($Log) {
    $logFile = Get-DevHubLogPath (Get-StackDir)
    $startScript = $PSCommandPath

    Reset-DevHubLog $logFile
    exit (Invoke-WithRestarts { Invoke-LoggedStart $startScript @{ Port = $Port; Store = $store } $logFile } $DevHubStartAttempts $DevHubRestartPauseSeconds)
}

$env:DevHub__Token = Get-HubToken $store
$env:DevHub__ScriptsDir = $PSScriptRoot
$env:DevHub__ProjectDir = Get-StoreDir
# The scripts DevHub runs inherit this: they must read the project DevHub reads, not resolve it again.
$env:DEV_SECRETS_STORE_DIR = $env:DevHub__ProjectDir
$env:DevHub__ValuesDir = $store
$env:ASPNETCORE_URLS = "http://127.0.0.1:$Port"

Write-Host "DevHub on http://127.0.0.1:$Port (containers: http://host.docker.internal:$Port). Ctrl+C stops it and its stack."

Build-DevHub

dotnet run --project $DevHubProject -c Release --no-build
exit $LASTEXITCODE
