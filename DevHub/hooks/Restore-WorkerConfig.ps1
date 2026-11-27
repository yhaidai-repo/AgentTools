<#
.SYNOPSIS
    Hook (after the stop): puts back the worker configuration file Set-WorkerConfig.ps1 replaced.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Resource
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../DevSecrets.Common.ps1"
. "$PSScriptRoot/../LocalStack.WorkerConfig.ps1"

$statePath = Join-Path (Get-StackDir) "worker-config-$Resource.json"

if (-not (Test-Path -LiteralPath $statePath)) {
    Write-Host "No worker configuration to restore for $Resource."

    return
}

Restore-WorkerConfigs (Read-JsonFile $statePath)
Remove-Item -LiteralPath $statePath -Force
Write-Host "Restored the worker configuration of $Resource."
