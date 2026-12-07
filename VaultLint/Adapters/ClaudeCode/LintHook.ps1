# Turns the vault linter's JSON report for one written note into Claude Code PostToolUse hook output.

# The note a Write, Edit or MultiEdit call wrote; only Markdown notes are linted.
function Get-WrittenNotePath {
    param([Parameter(Mandatory)][object]$Payload)

    $path = [string]$Payload.tool_input.file_path

    if (-not $path -or -not $path.EndsWith('.md', [StringComparison]::OrdinalIgnoreCase)) {
        return $null
    }

    return $path
}

function Get-VaultLintCommand {
    $repoRoot = Join-Path $PSScriptRoot '..' '..' '..'
    $tsxName = if ($IsWindows) { 'tsx.cmd' } else { 'tsx' }

    return [pscustomobject]@{
        Tsx = Join-Path $repoRoot 'node_modules' '.bin' $tsxName
        Cli = Join-Path $repoRoot 'PowerLoom' 'packages' 'vault' 'src' 'lint' 'cli.ts'
    }
}

# The new issues of the note, or $null when the note is in no vault or the linter could not run (exit 2).
function Invoke-VaultLint {
    param([Parameter(Mandatory)][string]$NotePath)

    $command = Get-VaultLintCommand
    $output = & $command.Tsx $command.Cli check $NotePath --json 2>$null

    if ($LASTEXITCODE -gt 1 -or -not $output) {
        return $null
    }

    $report = ($output -join "`n") | ConvertFrom-Json

    return @($report.files | ForEach-Object { $_.issues })
}

function Format-LintIssue {
    param([Parameter(Mandatory)][object]$Issue)

    $where = if ($Issue.line) { " line $($Issue.line)" } else { '' }

    return "- $($Issue.severity) [$($Issue.rule)]${where}: $($Issue.message)"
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
