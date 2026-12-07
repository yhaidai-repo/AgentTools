<#
.SYNOPSIS
    Git pre-commit hook of a vault: lints the staged notes with PowerLoom's vault linter.
.NOTES
    Exits 1 only when the commit adds rule errors; `git commit --no-verify` skips it once.
#>
param([Parameter(Mandatory)][string]$VaultRoot)

$ErrorActionPreference = 'Stop'
# Git's terminal reads UTF-8; the Windows console default would garble note names.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

. (Join-Path $PSScriptRoot 'PreCommit.ps1')

exit (Invoke-PreCommitCheck -VaultRoot $VaultRoot)
