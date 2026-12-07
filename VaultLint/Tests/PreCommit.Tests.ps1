BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Adapters' 'Git' 'PreCommit.ps1')
    . (Join-Path $PSScriptRoot '..' 'Adapters' 'Git' 'PreCommitHook.ps1')

    function New-TestRepository {
        $root = Join-Path $TestDrive ([guid]::NewGuid())
        New-Item -ItemType Directory -Path $root | Out-Null
        git -C $root init -q
        git -C $root config user.name t
        git -C $root config user.email t@t

        return $root
    }

    function Add-StagedFile([string]$Root, [string]$Name, [string]$Text) {
        [IO.File]::WriteAllText((Join-Path $Root $Name), $Text)
        git -C $Root add -- $Name
    }

    function New-Report([string]$Severity) {
        $issue = [pscustomobject]@{ severity = $Severity; rule = 'link-broken'; message = 'no note' }

        return [pscustomobject]@{ files = @([pscustomobject]@{ issues = @($issue) }) }
    }
}

Describe 'Invoke-PreCommitCheck' {
    BeforeEach {
        $root = New-TestRepository
        @{ mcpServers = @{ powerloom = @{ url = 'http://127.0.0.1:3199/mcp' } } } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $root '.mcp.json')
    }

    It 'blocks a commit that adds errors' {
        Add-StagedFile $root 'note.md' 'See [[gone]].'
        Mock Invoke-RestMethod { New-Report 'error' }

        Invoke-PreCommitCheck -VaultRoot $root | Should -Be 1
    }

    It 'lets warnings through' {
        Add-StagedFile $root 'note.md' 'x'
        Mock Invoke-RestMethod { New-Report 'warning' }

        Invoke-PreCommitCheck -VaultRoot $root | Should -Be 0
    }

    It 'sends each staged note as staged, and only notes' {
        Add-StagedFile $root 'nóte.md' "staged ünicode`n"
        Add-StagedFile $root 'script.ps1' 'x'
        [IO.File]::WriteAllText((Join-Path $root 'nóte.md'), 'changed after staging')
        Mock Invoke-RestMethod { [pscustomobject]@{ files = @() } }

        Invoke-PreCommitCheck -VaultRoot $root | Should -Be 0

        Should -Invoke Invoke-RestMethod -Times 1 -Exactly -ParameterFilter {
            $sent = [Text.Encoding]::UTF8.GetString($Body) | ConvertFrom-Json
            $sent.path -eq 'nóte.md' -and $sent.content -ceq "staged ünicode`n"
        }
    }

    It 'names the old file of a renamed note' {
        Add-StagedFile $root 'old.md' 'the same text in both'
        git -C $root commit -qm start
        git -C $root mv old.md new.md
        Mock Invoke-RestMethod { [pscustomobject]@{ files = @() } }

        Invoke-PreCommitCheck -VaultRoot $root | Should -Be 0

        Should -Invoke Invoke-RestMethod -Times 1 -Exactly -ParameterFilter {
            $sent = [Text.Encoding]::UTF8.GetString($Body) | ConvertFrom-Json
            $sent.path -eq 'new.md' -and $sent.previousPath -eq 'old.md'
        }
    }

    It 'lets the commit through when PowerLoom is unreachable' {
        Add-StagedFile $root 'note.md' 'x'
        Mock Invoke-RestMethod { throw 'connection refused' }

        Invoke-PreCommitCheck -VaultRoot $root | Should -Be 0
    }
}

Describe 'Install-VaultPreCommitHook' {
    BeforeEach {
        $root = New-TestRepository
        $hook = Join-Path $root '.git' 'hooks' 'pre-commit'
    }

    It 'writes the hook, and rewrites its own' {
        Install-VaultPreCommitHook -VaultRoot $root -ScriptPath 'C:/old/Invoke-PreCommit.ps1' | Should -Match '^Installed'
        Install-VaultPreCommitHook -VaultRoot $root | Should -Match '^Installed'
        Install-VaultPreCommitHook -VaultRoot $root | Should -Match '^Up to date'

        Get-Content -LiteralPath $hook -Raw | Should -Match 'Invoke-PreCommit\.ps1'
    }

    It 'leaves another hook until told to replace it' {
        Set-Content -LiteralPath $hook -Value '#!/bin/sh'

        Install-VaultPreCommitHook -VaultRoot $root | Should -Match 'another hook'
        Get-Content -LiteralPath $hook -Raw | Should -Not -Match 'PowerLoom'

        Install-VaultPreCommitHook -VaultRoot $root -Replace | Should -Match '^Installed'
    }

    It 'does nothing outside a git repository or with core.hooksPath' {
        $plain = Join-Path $TestDrive ([guid]::NewGuid())
        New-Item -ItemType Directory -Path $plain | Out-Null
        git -C $root config core.hooksPath shared

        Install-VaultPreCommitHook -VaultRoot $plain | Should -Match 'not a git repository'
        Install-VaultPreCommitHook -VaultRoot $root | Should -Match 'core\.hooksPath'
    }

    It 'writes a hook git can run' {
        Install-VaultPreCommitHook -VaultRoot $root | Out-Null
        Add-StagedFile $root 'note.md' 'x'

        git -C $root commit -qm start 2>$null

        $LASTEXITCODE | Should -Be 0
    }
}

Describe 'Invoke-PreCommit.ps1' {
    It 'prints a line every note repeats once' {
        $found = [Collections.Generic.List[object]]::new()
        $root = New-TestRepository
        @{ mcpServers = @{ powerloom = @{ url = 'http://127.0.0.1:3199/mcp' } } } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $root '.mcp.json')
        Add-StagedFile $root 'a.md' 'a'
        Add-StagedFile $root 'b.md' 'b'
        Mock Invoke-RestMethod { [pscustomobject]@{ files = @([pscustomobject]@{ path = 'AGENTS.md'; issues = @([pscustomobject]@{ severity = 'warning'; rule = 'rules'; message = 'off' }) }) } }

        Add-StagedIssues -VaultRoot $root -Found $found

        @($found.Line | Select-Object -Unique) | Should -Be @('AGENTS.md: - warning [rules]: off')
    }
}
