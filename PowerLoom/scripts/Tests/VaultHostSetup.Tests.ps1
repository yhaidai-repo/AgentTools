BeforeAll {
    $script:Scripts = Split-Path -Parent $PSScriptRoot
    $script:AgentTools = (Split-Path -Parent (Split-Path -Parent $script:Scripts)).Replace('\', '/')
    $script:Units = Get-Content -Raw -LiteralPath (Join-Path $script:Scripts 'vault-agents-old-blocks.json') | ConvertFrom-Json

    function New-Folder {
        $folder = Join-Path $TestDrive ([guid]::NewGuid())
        New-Item -ItemType Directory -Path $folder | Out-Null

        return $folder
    }

    # Every path the script could write is a temporary one: the real homes and vaults are never named.
    function Invoke-Setup([string]$ClaudeHome, [string]$CodexHome, [string[]]$Vaults, [switch]$DryRun, [string]$From = $script:AgentTools) {
        $parameters = @{
            ClaudeHome = $ClaudeHome
            CodexHome  = $CodexHome
            Vaults     = $Vaults ? $Vaults : @((New-Folder))
            AgentTools = $From
            EnvFile    = Join-Path $TestDrive 'no.env'
        }

        return (& (Join-Path $script:Scripts 'Apply-VaultHostSetup.ps1') @parameters -WhatIf:$DryRun 6>&1 | Out-String)
    }

    function Get-Commands([string]$File, [string]$Event) {
        $settings = Get-Content -Raw -LiteralPath $File | ConvertFrom-Json

        return @($settings.hooks.$Event | ForEach-Object { $_.hooks } | ForEach-Object { $_.command })
    }

    function Get-OldLines([string]$Name, [int]$Part = 0) {
        return @(($script:Units | Where-Object name -EQ $Name).parts[$Part].old[0])
    }

    function New-Vault([string[]]$Lines, [string]$Ending = "`n") {
        $vault = New-Folder
        Set-Content -LiteralPath (Join-Path $vault 'POWERLOOM.md') -Value '## Vault notes PowerLoom reads'
        [IO.File]::WriteAllText((Join-Path $vault 'AGENTS.md'), (($Lines -join $Ending) + $Ending))

        return $vault
    }

    function Get-OldAgentsLines {
        return @('# My vault') + (Get-OldLines 'WWW format') + (Get-OldLines 'draft template' 0) + (Get-OldLines 'draft template' 1) +
            @('') + (Get-OldLines 'closing a question') + (Get-OldLines 'record layout') + (Get-OldLines 'follow-up records') + @('- My own rule.')
    }
}

Describe 'Claude Code and Codex hooks' {
    BeforeEach {
        $claude = New-Folder
        $codex = New-Folder
        $settings = Join-Path $claude 'settings.json'
    }

    It 'adds the three hooks to an empty settings file' {
        Set-Content -LiteralPath $settings -Value ''

        Invoke-Setup $claude $codex | Should -Match 'added the VaultLint hook'

        Get-Commands $settings 'PostToolUse' | Should -HaveCount 2
        Get-Commands $settings 'Stop' | Should -Match "$([regex]::Escape($script:AgentTools))/VaultCapture/"
        (Get-Content -Raw -LiteralPath $settings | ConvertFrom-Json).hooks.PostToolUse.matcher | Should -Contain 'Write|Edit|MultiEdit'
    }

    It 'keeps other settings and hooks, and backs the file up' {
        $before = '{"theme":"dark","since":"2026-01-02T03:04:05Z","env":{"A":"1"},"hooks":{"PostToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"mine.sh"}]}],"PreToolUse":[{"hooks":[{"type":"command","command":"guard.sh"}]}]}}'
        Set-Content -LiteralPath $settings -Value $before -NoNewline

        Invoke-Setup $claude $codex | Out-Null

        $text = Get-Content -Raw -LiteralPath $settings
        $text | Should -Match '"theme": "dark"'
        $text | Should -Match '"since": "2026-01-02T03:04:05Z"'
        Get-Commands $settings 'PreToolUse' | Should -Be 'guard.sh'
        Get-Commands $settings 'PostToolUse' | Should -Contain 'mine.sh'
        Get-Commands $settings 'PostToolUse' | Should -HaveCount 3
        Get-Content -Raw -LiteralPath "$settings.powerloom-backup" | Should -Be $before
    }

    It 'points a hook at an old location to this checkout, keeping the rest of it' {
        $old = @{ hooks = @{ Stop = @(@{ hooks = @(@{ type = 'command'; timeout = 99; command = 'pwsh -File "C:\Old Tools\VaultCapture\Adapters\ClaudeCode\Invoke-ContextLimitHook.ps1" -Verbose' }) }) } }
        $old | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $settings

        Invoke-Setup $claude $codex | Should -Match 'pointed the VaultCapture hook'

        Get-Commands $settings 'Stop' | Should -Be "pwsh -File `"$($script:AgentTools)/VaultCapture/Adapters/ClaudeCode/Invoke-ContextLimitHook.ps1`" -Verbose"
        (Get-Content -Raw -LiteralPath $settings | ConvertFrom-Json).hooks.Stop[0].hooks[0].timeout | Should -Be 99
    }

    It 'changes nothing on a second run' {
        Invoke-Setup $claude $codex | Out-Null
        Remove-Item -LiteralPath "$settings.powerloom-backup" -ErrorAction SilentlyContinue
        $first = Get-Content -Raw -LiteralPath $settings

        Invoke-Setup $claude $codex | Should -Match 'already has'

        Get-Content -Raw -LiteralPath $settings | Should -Be $first
        Test-Path -LiteralPath "$settings.powerloom-backup" | Should -BeFalse
    }

    It 'leaves a settings file it cannot read, and still sets up the rest' {
        Set-Content -LiteralPath $settings -Value '{ not json'
        Set-Content -LiteralPath (Join-Path $codex 'hooks.json') -Value '{}'

        Invoke-Setup $claude $codex | Should -Match 'Claude Code hooks failed and was left as it is'

        Get-Content -Raw -LiteralPath $settings | Should -Match 'not json'
        Get-Commands (Join-Path $codex 'hooks.json') 'Stop' | Should -Match 'VaultCapture/Adapters/Codex'
    }

    It 'creates no Codex hooks file, and no Claude folder' {
        $missing = Join-Path $TestDrive 'no-claude'

        Invoke-Setup $missing $codex | Should -Match 'no Claude Code folder'

        Test-Path -LiteralPath $missing | Should -BeFalse
        Test-Path -LiteralPath (Join-Path $codex 'hooks.json') | Should -BeFalse
    }

    It 'moves no hook to a checkout that lacks the scripts' {
        Invoke-Setup $claude $codex -From (New-Folder).Replace('\', '/') | Should -Match 'hooks left as they are'

        Test-Path -LiteralPath $settings | Should -BeFalse
    }
}

Describe 'Repeated blocks of AGENTS.md' {
    BeforeEach {
        $claude = New-Folder
        $codex = New-Folder
    }

    It 'replaces the unchanged old blocks with the pointers and keeps the rest, line endings included' {
        $vault = New-Vault (Get-OldAgentsLines) "`r`n"

        Invoke-Setup $claude $codex $vault | Should -Match 'removed from .* WWW format, draft template, closing a question, record layout, follow-up records'

        $text = Get-Content -Raw -LiteralPath (Join-Path $vault 'AGENTS.md')
        $text | Should -Not -Match 'Draft template|www-record|A resolved record never'
        $text | Should -Match 'template in `POWERLOOM.md`'
        $text | Should -Match "- My own rule\.`r`n$"
        $text | Should -Not -Match "(?<!`r)`n"
        Get-ChildItem -LiteralPath (Join-Path $vault '.powerloom-backup') -Filter 'AGENTS-*.md' | Get-Content -Raw | Should -Match 'Draft template'
    }

    It 'keeps an edited block, and the line that points at it' {
        $lines = (Get-OldAgentsLines) -replace '^captured: YYYY-MM-DD$', 'captured: DD.MM.YYYY'
        $vault = New-Vault $lines

        Invoke-Setup $claude $codex $vault | Should -Match 'keeps draft template: the text differs'

        $text = Get-Content -Raw -LiteralPath (Join-Path $vault 'AGENTS.md')
        $text | Should -Match 'captured: DD.MM.YYYY'
        $text | Should -Match '\(template below\)'
        $text | Should -Not -Match 'www-record'
    }

    It 'changes nothing on a second run' {
        $vault = New-Vault (Get-OldAgentsLines)
        Invoke-Setup $claude $codex $vault | Out-Null
        $first = Get-Content -Raw -LiteralPath (Join-Path $vault 'AGENTS.md')

        Invoke-Setup $claude $codex $vault | Should -Not -Match 'removed from|keeps'

        Get-Content -Raw -LiteralPath (Join-Path $vault 'AGENTS.md') | Should -Be $first
        Get-ChildItem -LiteralPath (Join-Path $vault '.powerloom-backup') | Should -HaveCount 1
    }

    It 'waits for the POWERLOOM.md the pointers name' {
        $vault = New-Vault (Get-OldAgentsLines)
        Set-Content -LiteralPath (Join-Path $vault 'POWERLOOM.md') -Value '# older'

        Invoke-Setup $claude $codex $vault | Should -Match 'kept: POWERLOOM.md'
    }
}

Describe 'Pre-commit hooks' {
    BeforeEach {
        $claude = New-Folder
        $codex = New-Folder
        $vault = New-Folder
        git -C $vault init -q
        $hook = Join-Path $vault '.git' 'hooks' 'pre-commit'
    }

    It 'installs one, then finds it up to date' {
        Invoke-Setup $claude $codex $vault | Should -Match 'Installed'
        Invoke-Setup $claude $codex $vault | Should -Match 'Up to date'
    }

    It 'logs another hook and leaves it' {
        Set-Content -LiteralPath $hook -Value '#!/bin/sh'

        Invoke-Setup $claude $codex $vault | Should -Match 'holds another hook'

        Get-Content -Raw -LiteralPath $hook | Should -Not -Match 'PowerLoom'
    }
}

Describe 'A dry run' {
    It 'says what it would change and writes nothing' {
        $claude = New-Folder
        $codex = New-Folder
        Set-Content -LiteralPath (Join-Path $codex 'hooks.json') -Value '{}'
        $vault = New-Vault (Get-OldAgentsLines)
        git -C $vault init -q
        $before = @(Get-ChildItem -LiteralPath $claude, $codex, $vault -Recurse -Force -File | Get-FileHash | ForEach-Object { "$($_.Path) $($_.Hash)" })

        $log = Invoke-Setup $claude $codex $vault -DryRun

        $log | Should -Match '\(dry run\) would have added the VaultLint hook'
        $log | Should -Match '\(dry run\) would have removed'
        $log | Should -Match 'Would install'
        @(Get-ChildItem -LiteralPath $claude, $codex, $vault -Recurse -Force -File | Get-FileHash | ForEach-Object { "$($_.Path) $($_.Hash)" }) | Should -Be $before
    }
}

Describe 'Invoke-VaultHostSetupSafely' {
    BeforeAll {
        . (Join-Path $script:Scripts 'Deployment.VaultHostSetup.ps1')
    }

    It 'warns instead of failing the update' {
        $failing = Join-Path $TestDrive 'failing.ps1'
        Set-Content -LiteralPath $failing -Value 'throw "disk full"'

        { $script:Output = Invoke-VaultHostSetupSafely $failing 3>&1 } | Should -Not -Throw

        "$($script:Output)" | Should -Match 'disk full'
    }

    It 'runs at the end of an update and of an install' {
        $deploy = Get-Content -Raw -LiteralPath (Join-Path $script:Scripts 'deploy-web.ps1')
        $install = Get-Content -Raw -LiteralPath (Join-Path $script:Scripts 'install.ps1')

        $deploy | Should -Match '(?m)^Update-VaultHostSetup\r?$'
        $install | Should -Match 'Register-Updater\r?\n    Invoke-VaultHostSetupSafely'
    }
}
