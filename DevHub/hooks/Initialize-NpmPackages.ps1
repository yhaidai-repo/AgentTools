<#
.SYNOPSIS
    Hook: installs the node_modules of a package folder when they are missing.

.DESCRIPTION
    An app that serves its git-ignored node_modules needs them installed in a fresh branch worktree.
    The manifest names this hook (hook "npm-install", with the folder as the reference's path).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Path
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../LocalStack.Dependencies.ps1"

Initialize-NpmPackages $Path
