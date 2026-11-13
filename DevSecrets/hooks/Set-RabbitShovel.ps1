<#
.SYNOPSIS
    Hook (once the broker is ready): creates the shovel that forwards the local broker's cloud events to the Service Bus topic.

.DESCRIPTION
    Created after the broker is up, not from its definitions file: a shovel defined there starts before the listeners
    and dies, and the definitions file would hold the Service Bus key. The values come from the run's environment
    (DEVHUB_ENVIRONMENT); nothing is printed.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $ManagementUrl
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../DevSecrets.Common.ps1"
. "$PSScriptRoot/../DevSecrets.Resolve.ps1"
. "$PSScriptRoot/../LocalStack.RabbitMq.ps1"

Set-RabbitShovel $ManagementUrl (Read-NamedValues ($env:DEVHUB_ENVIRONMENT ?? "dev"))

Write-Host "Shovel set on $ManagementUrl; it connects once the consumer has created its topic."
