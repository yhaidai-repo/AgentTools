BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Adapters' 'ClaudeCode' 'LintHook.ps1')
}

Describe 'Get-WrittenNotePath' {
    It 'returns a written Markdown note' {
        $payload = [pscustomobject]@{ tool_input = [pscustomobject]@{ file_path = 'D:/v/note.md' } }

        Get-WrittenNotePath -Payload $payload | Should -Be 'D:/v/note.md'
    }

    It 'ignores files that are not notes' {
        $payload = [pscustomobject]@{ tool_input = [pscustomobject]@{ file_path = 'D:/v/script.ps1' } }

        Get-WrittenNotePath -Payload $payload | Should -BeNullOrEmpty
    }

    It 'ignores calls without a file path' {
        $payload = [pscustomobject]@{ tool_input = [pscustomobject]@{} }

        Get-WrittenNotePath -Payload $payload | Should -BeNullOrEmpty
    }
}

Describe 'ConvertTo-LintHookOutput' {
    It 'writes nothing without issues' {
        ConvertTo-LintHookOutput -NotePath 'n.md' -Issues @() | Should -BeNullOrEmpty
    }

    It 'blocks with the issue list when an error is new' {
        $issues = @(
            [pscustomobject]@{ severity = 'error'; rule = 'link-broken'; message = 'no note [[gone]]'; line = 4 },
            [pscustomobject]@{ severity = 'warning'; rule = 'too-long'; message = '90 lines' }
        )

        $output = ConvertTo-LintHookOutput -NotePath 'n.md' -Issues $issues | ConvertFrom-Json

        $output.decision | Should -Be 'block'
        $output.reason | Should -Match 'error \[link-broken\] line 4: no note \[\[gone\]\]'
        $output.reason | Should -Match 'warning \[too-long\]: 90 lines'
    }

    It 'only adds warnings to the context' {
        $issues = @([pscustomobject]@{ severity = 'warning'; rule = 'sensitive'; message = 'an IPv4 address'; line = 2 })

        $output = ConvertTo-LintHookOutput -NotePath 'n.md' -Issues $issues | ConvertFrom-Json

        $output.decision | Should -BeNullOrEmpty
        $output.hookSpecificOutput.hookEventName | Should -Be 'PostToolUse'
        $output.hookSpecificOutput.additionalContext | Should -Match 'warning \[sensitive\] line 2'
    }
}
