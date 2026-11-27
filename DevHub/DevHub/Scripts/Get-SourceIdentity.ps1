<#
.SYNOPSIS
    Prints the current source identity (commit and a hash of every uncommitted change) of each repo, as JSON.

.DESCRIPTION
    DevHub compares it with what the source identity hook recorded before the build: a stack's build identity holds only
    while its sources are what they were. With -Branch every repo must be on that branch.

.EXAMPLE
    ./Get-SourceIdentity.ps1 -Roots '{"orders":"D:/Projects/orders"}'
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Roots,

    [string] $Branch
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../../LocalStack.Identity.ps1"

$table = $Roots | ConvertFrom-Json -AsHashtable
$expected = if ($Branch) { $Branch } else { $null }

Get-StackBuildIdentity $table $expected | ConvertTo-Json -Compress
