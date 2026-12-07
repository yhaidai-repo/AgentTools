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

Describe 'Invoke-VaultLint' {
    BeforeAll {
        $vault = Join-Path $TestDrive 'vault'
        $note = Join-Path $vault 'shop' 'note.md'
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $note) | Out-Null
        Set-Content -LiteralPath $note -Value 'See [[gone]].'
        Set-Content -LiteralPath (Join-Path $vault 'POWERLOOM.md') -Value '# PowerLoom'

        function Set-McpEntry([string]$Url) {
            $entry = @{ url = $Url; headers = @{ Authorization = 'Bearer secret'; 'X-PowerLoom-Vault' = 'notes' } }
            @{ mcpServers = @{ powerloom = $entry } } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $vault '.mcp.json')
        }
    }

    BeforeEach {
        Set-McpEntry 'http://127.0.0.1:3199/mcp'
        Mock Invoke-RestMethod { [pscustomobject]@{ files = @([pscustomobject]@{ path = 'shop/note.md'; issues = @([pscustomobject]@{ severity = 'error'; rule = 'link-broken' }) }) } }
    }

    It 'asks the service the vault names, with its token and vault' {
        $issues = Invoke-VaultLint -NotePath $note

        $issues.rule | Should -Be 'link-broken'
        Should -Invoke Invoke-RestMethod -Times 1 -Exactly -ParameterFilter {
            $sent = [Text.Encoding]::UTF8.GetString($Body) | ConvertFrom-Json
            $Uri -eq 'http://127.0.0.1:3199/vault/lint' -and $Headers.Authorization -eq 'Bearer secret' -and
            $Headers.'X-PowerLoom-Vault' -eq 'notes' -and $sent.path -eq 'shop/note.md' -and $sent.content -match 'gone' -and $TimeoutSec -le 10
        }
    }

    It 'asks nothing for a note outside a vault' {
        $other = Join-Path $TestDrive 'other.md'
        Set-Content -LiteralPath $other -Value 'x'

        Invoke-VaultLint -NotePath $other | Should -BeNullOrEmpty

        Should -Invoke Invoke-RestMethod -Times 0
    }

    It 'never sends a note off this PC' {
        Set-McpEntry 'https://example.com/mcp'

        Invoke-VaultLint -NotePath $note | Should -BeNullOrEmpty

        Should -Invoke Invoke-RestMethod -Times 0
    }
}

Describe 'Invoke-LintHook.ps1' {
    It 'ends silently when the service is down' {
        $vault = Join-Path $TestDrive 'down'
        New-Item -ItemType Directory -Force -Path $vault | Out-Null
        Set-Content -LiteralPath (Join-Path $vault 'POWERLOOM.md') -Value '# PowerLoom'
        Set-Content -LiteralPath (Join-Path $vault 'note.md') -Value 'x'
        @{ mcpServers = @{ powerloom = @{ url = 'http://127.0.0.1:1/mcp' } } } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $vault '.mcp.json')
        $payload = @{ tool_input = @{ file_path = (Join-Path $vault 'note.md') } } | ConvertTo-Json

        $output = $payload | pwsh -NoProfile -NonInteractive -File (Join-Path $PSScriptRoot '..' 'Adapters' 'ClaudeCode' 'Invoke-LintHook.ps1') 2>$null

        $LASTEXITCODE | Should -Be 0
        $output | Should -BeNullOrEmpty
    }
}
