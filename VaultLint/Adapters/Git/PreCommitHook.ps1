# Writes the vault's .git/hooks/pre-commit, which runs Invoke-PreCommit.ps1. A hook of someone else's is never
# replaced without being told to.

# The line that marks a hook as PowerLoom's own, so a later setup may rewrite it.
$script:HookMarker = '# PowerLoom vault lint'

function Get-PreCommitHookText {
    param([Parameter(Mandatory)][string]$ScriptPath)

    $quoted = $ScriptPath.Replace('\', '/').Replace("'", "'\''")
    $lines = @(
        '#!/bin/sh'
        "$script:HookMarker (written by VaultLint; a new setup rewrites it). Skip once with: git commit --no-verify"
        "script='$quoted'"
        '# A moved AgentTools folder or a missing pwsh must not stop commits.'
        '[ -f "$script" ] && command -v pwsh >/dev/null 2>&1 || exit 0'
        'exec pwsh -NoProfile -NonInteractive -File "$script" -VaultRoot "$(git rev-parse --show-toplevel)"'
    )

    return ($lines -join "`n") + "`n"
}

# The folder git runs this repository's hooks from; $null when core.hooksPath moves them (maybe shared by other repos).
function Get-HooksFolder {
    param([Parameter(Mandatory)][string]$VaultRoot)

    if (git -C $VaultRoot config core.hooksPath) {
        return $null
    }

    $folder = git -C $VaultRoot rev-parse --git-path hooks

    return [IO.Path]::GetFullPath($folder, $VaultRoot)
}

function Test-ForeignHook {
    param([Parameter(Mandatory)][string]$HookFile)

    return (Test-Path -LiteralPath $HookFile) -and -not (Select-String -LiteralPath $HookFile -SimpleMatch $script:HookMarker -Quiet)
}

# What happened, as one line for the setup chat.
function Install-VaultPreCommitHook {
    param(
        [Parameter(Mandatory)][string]$VaultRoot,
        [switch]$Replace,
        [string]$ScriptPath = (Join-Path $PSScriptRoot 'Invoke-PreCommit.ps1')
    )

    if (-not (Test-Path -LiteralPath (Join-Path $VaultRoot '.git'))) {
        return "Not installed: $VaultRoot is not a git repository."
    }

    $folder = Get-HooksFolder -VaultRoot $VaultRoot

    if (-not $folder) {
        return 'Not installed: this repository sets core.hooksPath, so .git/hooks is not used.'
    }

    $hookFile = Join-Path $folder 'pre-commit'

    if (-not $Replace -and (Test-ForeignHook -HookFile $hookFile)) {
        return "Not installed: $hookFile holds another hook. Run again with -Replace to overwrite it."
    }

    $text = Get-PreCommitHookText -ScriptPath $ScriptPath

    if ((Test-Path -LiteralPath $hookFile) -and (Get-Content -LiteralPath $hookFile -Raw) -ceq $text) {
        return "Up to date: $hookFile"
    }

    if ($WhatIfPreference) {
        return "Would install: $hookFile"
    }

    Write-PreCommitHook -HookFile $hookFile -Text $text

    return "Installed: $hookFile"
}

function Write-PreCommitHook {
    param([Parameter(Mandatory)][string]$HookFile, [Parameter(Mandatory)][string]$Text)

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $HookFile) | Out-Null
    [IO.File]::WriteAllText($HookFile, $Text, [Text.UTF8Encoding]::new($false))

    if (-not $IsWindows) {
        chmod +x $HookFile
    }
}
