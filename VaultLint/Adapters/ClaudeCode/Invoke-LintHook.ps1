<#
.SYNOPSIS
    Claude Code PostToolUse hook: lints a vault note right after Claude writes it, with PowerLoom's vault linter.
.NOTES
    Only what the write added counts (the linter compares with the note's committed version). New errors are fed back to
    Claude to fix; warnings are added to its context. Files outside a vault and any failure end silently: linting helps,
    it never breaks the session.
#>
$ErrorActionPreference = 'Stop'
# Claude Code writes and reads UTF-8; the Windows console default would garble a note's name.
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

. (Join-Path $PSScriptRoot 'LintHook.ps1')

function Invoke-LintHook {
    $payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $notePath = Get-WrittenNotePath -Payload $payload

    if (-not $notePath) {
        return
    }

    $issues = Invoke-VaultLint -NotePath $notePath
    $output = ConvertTo-LintHookOutput -NotePath $notePath -Issues $issues

    if ($output) {
        [Console]::Out.Write($output)
    }
}

try {
    Invoke-LintHook
}
catch {
    [Console]::Error.WriteLine("vault-lint hook: $_")
}

exit 0
