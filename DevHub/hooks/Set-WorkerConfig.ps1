<#
.SYNOPSIS
    Hook (after the build, before the start): writes the per-run worker configuration of a background host.

.DESCRIPTION
    Reads the resource's run config (DEVHUB_RESOURCE_CONFIG, for example {"workers": {"Mail": {"RunAtStart": true}}}),
    turns every worker off except the named ones and writes workerConfigs.<Environment>.json into the build output.
    The original file is kept for Restore-WorkerConfig.ps1. The folder the host must read its files from, and its
    environment name, are handed to the AppHost as environment variables of the resource ("devhub-env: NAME=VALUE").
    One stack at a time may use a build output: a second one is refused. Assert-WorkerConfig.ps1 (after the start)
    checks that the host read what was written here; the record it fills starts as "starting" in this hook.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Project,

    [Parameter(Mandatory)]
    [string] $LaunchProfile,

    [Parameter(Mandatory)]
    [string] $Resource
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../DevSecrets.Common.ps1"
. "$PSScriptRoot/../LocalStack.WorkerConfig.ps1"
. "$PSScriptRoot/../LocalStack.WorkerCheck.ps1"

function Read-RequestedWorkers() {
    $config = ($env:DEVHUB_RESOURCE_CONFIG ?? "{}") | ConvertFrom-Json -AsHashtable

    return $config.workers ?? @{}
}

function Get-StatePath() {
    return Get-StateFilePath (Get-StackDir) $Resource
}

function Read-EarlierState() {
    $path = Get-StatePath

    return (Test-Path -LiteralPath $path) ? (Read-JsonFile $path) : $null
}

function Save-RestoreState([hashtable] $Prepared) {
    New-Item -ItemType Directory -Force -Path (Get-StackDir) | Out-Null
    $Prepared | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Get-StatePath) -Encoding utf8NoBOM
}

function Write-StartingRecord([hashtable] $Prepared) {
    Write-CheckRecord (Get-StackDir) $Resource @{ status = "starting"; reason = $null; requested = $Prepared.workers; workersSeen = @() }
}

$prepared = Prepare-WorkerConfigs $Project $LaunchProfile (Read-RequestedWorkers)

Set-Owner $prepared (Get-StackDir) $Resource
Assert-OutputFree $prepared
Use-EarlierOriginal $prepared (Read-EarlierState)
Write-Claim $prepared

Save-RestoreState $prepared
Publish-WorkerConfigs $prepared
Save-RestoreState $prepared
Write-StartingRecord $prepared

Write-Host "Workers on: $(if ($prepared.workers.Count -gt 0) { $prepared.workers -join ', ' } else { '(none)' })"
$prepared.environment.GetEnumerator() | ForEach-Object { Write-Host "devhub-env: $($_.Key)=$($_.Value)" }
