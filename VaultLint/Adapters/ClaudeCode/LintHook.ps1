# Turns the vault linter's report for one written note into Claude Code PostToolUse hook output.

. (Join-Path $PSScriptRoot '..' '..' 'LintClient.ps1')

# The note a Write, Edit or MultiEdit call wrote; only Markdown notes are linted.
function Get-WrittenNotePath {
    param([Parameter(Mandatory)][object]$Payload)

    $path = [string]$Payload.tool_input.file_path

    if (-not $path -or -not $path.EndsWith('.md', [StringComparison]::OrdinalIgnoreCase)) {
        return $null
    }

    return $path
}

# The new issues of the note, or $null when the note is in no vault PowerLoom can lint.
function Invoke-VaultLint {
    param([Parameter(Mandatory)][string]$NotePath)

    $root = Find-VaultRoot -Folder (Split-Path -Parent $NotePath)

    if (-not $root) {
        return $null
    }

    $connection = Get-LintConnection -VaultRoot $root

    if (-not $connection) {
        return $null
    }

    $path = [IO.Path]::GetRelativePath($root, $NotePath).Replace('\', '/')
    $content = Get-Content -LiteralPath $NotePath -Raw

    $files = Invoke-LintRequest -Connection $connection -Path $path -Content ([string]$content)

    return @($files | ForEach-Object { $_.issues })
}

# Errors ask Claude to fix the note (the write already happened); warnings are only added to its context.
function ConvertTo-LintHookOutput {
    param(
        [Parameter(Mandatory)][string]$NotePath,
        [object[]]$Issues
    )

    if (-not $Issues -or $Issues.Count -eq 0) {
        return $null
    }

    $lines = @($Issues | ForEach-Object { Format-LintIssue -Issue $_ })
    $hasErrors = @($Issues | Where-Object { $_.severity -eq 'error' }).Count -gt 0

    if ($hasErrors) {
        $reason = "The note $NotePath breaks the vault rules (AGENTS.md, POWERLOOM.md). Fix the errors now:`n$($lines -join "`n")"

        return @{ decision = 'block'; reason = $reason } | ConvertTo-Json -Compress
    }

    $context = "Vault rule warnings for ${NotePath}:`n$($lines -join "`n")"

    return @{ hookSpecificOutput = @{ hookEventName = 'PostToolUse'; additionalContext = $context } } | ConvertTo-Json -Compress -Depth 3
}
