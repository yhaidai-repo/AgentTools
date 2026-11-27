<#
.SYNOPSIS
    Prints name, state, health, current targets and URLs of every resource, one line each.

.DESCRIPTION
    Filters the output of `aspire describe --format Json`, which is large (every environment
    variable, command and health report of every resource). Reads a saved describe file with -Path,
    or asks the running AppHost when -Path is not given. Parameters are left out.

.EXAMPLE
    ./state.ps1 -AppHost ../DevHub.AppHost
    ./state.ps1 -Path describe.json -Name orders
#>
[CmdletBinding()]
param(
    [string] $AppHost = (Join-Path $PSScriptRoot '../DevHub.AppHost'),
    [string] $Path,
    [string[]] $Name = @()
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Read-Describe {
    if ($Path) {
        return Get-Content -Raw -LiteralPath $Path
    }

    return (aspire describe --apphost $AppHost --format Json --non-interactive --nologo | Out-String)
}

function ConvertTo-Resources([string] $raw) {
    # The CLI can print a banner or progress lines before the JSON body.
    $json = $raw.Substring($raw.IndexOf('{')) | ConvertFrom-Json

    return $json.resources | Where-Object { $_.resourceType -ne 'Parameter' }
}

function Select-ByName($resources) {
    if ($Name.Count -eq 0) {
        return $resources
    }

    return $resources | Where-Object { $resource = $_; $Name | Where-Object { $resource.displayName -like "*$_*" } }
}

function Get-Targets($resource) {
    $targets = $resource.properties.PSObject.Properties |
        Where-Object { $_.Name -like 'target.*' } |
        ForEach-Object { '{0}={1}' -f $_.Name.Substring('target.'.Length), $_.Value }

    return ($targets -join ',')
}

function Get-Urls($resource) {
    return (@($resource.urls) | ForEach-Object { $_.url }) -join ','
}

function Get-Health($resource) {
    return $resource.PSObject.Properties['healthStatus']?.Value
}

function Get-Summary($resource) {
    [pscustomobject]@{
        name    = $resource.displayName
        state   = $resource.state
        health  = Get-Health $resource
        targets = Get-Targets $resource
        urls    = Get-Urls $resource
    }
}

Select-ByName (ConvertTo-Resources (Read-Describe)) | ForEach-Object { Get-Summary $_ } | Format-Table -AutoSize | Out-String -Width 250
