<#
.SYNOPSIS
    Hook (after the build, before the start): writes the per-run worker configuration of a background host.

.DESCRIPTION
    Reads the resource's run config (DEVHUB_RESOURCE_CONFIG, for example {"workers": {"Mail": {"RunAtStart": true}}}),
    turns every worker off except the named ones and writes workerConfigs.<Environment>.json into the build output.
    The original file is kept for Restore-WorkerConfig.ps1. The folder the host must read its files from is
    handed to the AppHost as an environment variable of the resource ("devhub-env: NAME=VALUE").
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

function Read-RequestedWorkers() {
    $config = ($env:DEVHUB_RESOURCE_CONFIG ?? "{}") | ConvertFrom-Json -AsHashtable

    return $config.workers ?? @{}
}

function Save-RestoreState([hashtable] $Prepared) {
    New-Item -ItemType Directory -Force -Path (Get-StackDir) | Out-Null
    $Prepared | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path (Get-StackDir) "worker-config-$Resource.json") -Encoding utf8NoBOM
}

$prepared = Prepare-WorkerConfigs $Project $LaunchProfile (Read-RequestedWorkers)

Save-RestoreState $prepared
Publish-WorkerConfigs $prepared
Save-RestoreState $prepared

Write-Host "Workers on: $(if ($prepared.workers.Count -gt 0) { $prepared.workers -join ', ' } else { '(none)' })"
$prepared.environment.GetEnumerator() | ForEach-Object { Write-Host "devhub-env: $($_.Key)=$($_.Value)" }
