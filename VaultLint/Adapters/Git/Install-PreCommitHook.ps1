<#
.SYNOPSIS
    Installs the vault's git pre-commit lint hook (the setup chat of a vault runs this).
.NOTES
    Writes the hook only when there is none or it is PowerLoom's own; -Replace overwrites another one.
#>
param(
    [Parameter(Mandatory)][string]$VaultRoot,
    [switch]$Replace
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'PreCommitHook.ps1')

Install-VaultPreCommitHook -VaultRoot (Resolve-Path -LiteralPath $VaultRoot).Path -Replace:$Replace
