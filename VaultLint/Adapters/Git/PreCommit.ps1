# What the vault's git pre-commit hook does: each staged note is linted against HEAD, and only new errors stop a commit.

. (Join-Path $PSScriptRoot '..' '..' 'LintClient.ps1')

# The command's output exactly as git writes it (UTF-8, line endings and NUL separators kept).
function Get-GitOutput {
    param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][string[]]$Arguments)

    $start = [Diagnostics.ProcessStartInfo]::new('git')
    $start.RedirectStandardOutput = $true
    $start.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)
    @('-C', $Folder) + $Arguments | ForEach-Object { $start.ArgumentList.Add($_) }

    $process = [Diagnostics.Process]::Start($start)
    $output = $process.StandardOutput.ReadToEnd()
    $process.WaitForExit()

    if ($process.ExitCode -ne 0) {
        throw "git $($Arguments -join ' ') failed"
    }

    return $output
}

# The added, copied, modified and renamed notes in the index.
function Get-StagedNotes {
    param([Parameter(Mandatory)][string]$VaultRoot)

    $output = Get-GitOutput -Folder $VaultRoot -Arguments @('diff', '--cached', '--name-status', '-z', '-M', '--diff-filter=ACMR', '--relative')
    $tokens = @($output.Split([char]0, [StringSplitOptions]::RemoveEmptyEntries))
    $next = 0

    # `M path`, and for a rename or copy `R100 old new`.
    while ($next -lt $tokens.Count) {
        $pathCount = if ($tokens[$next] -match '^[RC]') { 2 } else { 1 }
        $note = [pscustomobject]@{ Path = $tokens[$next + $pathCount]; PreviousPath = $tokens[$next + 1] }
        $next += 1 + $pathCount

        if ($note.Path.EndsWith('.md', [StringComparison]::OrdinalIgnoreCase)) {
            $note
        }
    }
}

function Get-StagedNoteIssues {
    param([Parameter(Mandatory)][string]$VaultRoot, [Parameter(Mandatory)][object]$Connection, [Parameter(Mandatory)][object]$Note)

    $content = Get-GitOutput -Folder $VaultRoot -Arguments @('show', ":./$($Note.Path)")
    $files = Invoke-LintRequest -Connection $Connection -Path $Note.Path -Content $content -PreviousPath $Note.PreviousPath

    foreach ($file in $files) {
        $file.issues | ForEach-Object { [pscustomobject]@{ Severity = $_.severity; Line = "$($file.path): $(Format-LintIssue -Issue $_)" } }
    }
}

# The exit code of the hook: 1 only when the commit adds errors. Whatever can't be checked lets the commit through.
function Invoke-PreCommitCheck {
    param([Parameter(Mandatory)][string]$VaultRoot)

    $found = [Collections.Generic.List[object]]::new()

    try {
        Add-StagedIssues -VaultRoot $VaultRoot -Found $found
    }
    catch {
        [Console]::Error.WriteLine("vault-lint: PowerLoom can't check this commit ($($_.Exception.Message))")
    }

    # Every note's report names the same unreadable rule files, so a line is printed once.
    $found.Line | Select-Object -Unique | ForEach-Object { [Console]::Error.WriteLine($_) }

    if (@($found | Where-Object Severity -EQ 'error').Count -eq 0) {
        return 0
    }

    [Console]::Error.WriteLine('vault-lint: the commit adds rule errors (AGENTS.md, POWERLOOM.md); fix them and commit again.')

    return 1
}

# Fills $Found note by note, so errors already found still count when a later request fails.
function Add-StagedIssues {
    param(
        [Parameter(Mandatory)][string]$VaultRoot,
        [Parameter(Mandatory)][AllowEmptyCollection()][Collections.Generic.List[object]]$Found
    )

    $connection = Get-LintConnection -VaultRoot $VaultRoot

    if (-not $connection) {
        return
    }

    foreach ($note in Get-StagedNotes -VaultRoot $VaultRoot) {
        Get-StagedNoteIssues -VaultRoot $VaultRoot -Connection $connection -Note $note | ForEach-Object { $Found.Add($_) }
    }
}
