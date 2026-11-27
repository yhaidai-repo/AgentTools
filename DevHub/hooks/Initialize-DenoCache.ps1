<#
.SYNOPSIS
    Hook: installs the Deno dependency cache of a script folder when it is missing.

.DESCRIPTION
    A runner that starts Deno with --cached-only needs the git-ignored vendor folder to be complete.
    The manifest names this hook (hook "deno-cache", with the folder as the reference's path).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Path
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../LocalStack.Dependencies.ps1"

Initialize-DenoCache $Path
