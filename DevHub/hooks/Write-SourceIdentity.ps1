<#
.SYNOPSIS
    Hook: records which source a resource is built from (commit plus a hash of every uncommitted change) and checks that it did not change during the build.

.DESCRIPTION
    Only when the resource's run config names a branch ({"strictBranch": "feature/x"}): the repo must be on that branch.
    -Phase Record (before the build) writes the fingerprint to <stack folder>/identity-<resource>.json.
    -Phase Check (after the build) fingerprints again and refuses when it differs from the record: the source changed
    during the build, so what was built is not what was recorded.
    Without a branch both phases do nothing, because fingerprinting a big checkout takes a while.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Repo,

    [Parameter(Mandatory)]
    [string] $Resource,

    [ValidateSet("Record", "Check")]
    [string] $Phase = "Record"
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../DevSecrets.Common.ps1"
. "$PSScriptRoot/../LocalStack.Identity.ps1"

function Get-IdentityPath() {
    return Join-Path (Get-StackDir) "identity-$Resource.json"
}

function Save-Identity($Identity) {
    New-Item -ItemType Directory -Force -Path (Get-StackDir) | Out-Null
    $Identity | ConvertTo-Json | Set-Content -LiteralPath (Get-IdentityPath) -Encoding utf8NoBOM
    Write-Host "Source identity of $Resource recorded ($($Identity.repo))."
}

function Assert-IdentityUnchanged($Identity) {
    if (-not (Test-Path -LiteralPath (Get-IdentityPath))) {
        throw "No source identity was recorded for $Resource before the build."
    }

    $recorded = Read-JsonFile (Get-IdentityPath)

    if ($recorded.repo -ne $Identity.repo) {
        throw "Source changed during build. Retry the stack on stable sources."
    }

    Write-Host "Source identity of $Resource unchanged by the build."
}

$config = ($env:DEVHUB_RESOURCE_CONFIG ?? "{}") | ConvertFrom-Json -AsHashtable

if (-not $config.strictBranch) {
    Write-Host "No strict branch requested: source identity skipped."

    return
}

$identity = Get-StackBuildIdentity @{ repo = $Repo } $config.strictBranch

if ($Phase -eq "Record") {
    Save-Identity $identity
}
else {
    Assert-IdentityUnchanged $identity
}
