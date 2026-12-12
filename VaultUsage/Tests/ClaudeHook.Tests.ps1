BeforeAll {
    $hookPath = Join-Path $PSScriptRoot '..' 'Adapters' 'ClaudeCode' 'Invoke-ClaudeHook.ps1'

    function New-HookSetup {
        $vaultRoot = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        New-Item -ItemType Directory -Path (Join-Path $vaultRoot '.obsidian') -Force | Out-Null
        'x' | Set-Content (Join-Path $vaultRoot 'index.md')
        'x' | Set-Content (Join-Path $vaultRoot 'plain.txt')

        $configPath = Join-Path $TestDrive ([guid]::NewGuid().Guid + '.json')
        [pscustomobject]@{
            vaults         = @($vaultRoot)
            extensions     = @('.md')
            excludeFolders = @('.obsidian', '.usage')
            logFolder      = '.usage'
            logFile        = 'usage.jsonl'
        } | ConvertTo-Json | Set-Content -LiteralPath $configPath

        return [pscustomobject]@{
            VaultRoot  = $vaultRoot
            ConfigPath = $configPath
            LogPath    = Join-Path $vaultRoot '.usage' 'usage.jsonl'
        }
    }

    function Invoke-Hook {
        param(
            [Parameter(Mandatory)][object]$Setup,
            [Parameter(Mandatory)][hashtable]$Payload
        )

        $env:VAULT_USAGE_CONFIG = $Setup.ConfigPath
        $json = [pscustomobject]$Payload | ConvertTo-Json -Depth 5 -Compress

        $json | pwsh -NoProfile -NonInteractive -File $hookPath
        $exitCode = $LASTEXITCODE
        Remove-Item Env:\VAULT_USAGE_CONFIG

        return $exitCode
    }

    function New-ReadPayload {
        param([string]$FilePath, [string]$Cwd)

        return @{
            tool_use_id = 'toolu_1'
            tool_name   = 'Read'
            tool_input  = @{ file_path = $FilePath }
            cwd         = $Cwd
            session_id  = 's1'
        }
    }

    function New-ShellPayload {
        param([string]$Command, [object]$Response, [string]$Cwd)

        return @{
            tool_use_id   = 'toolu_2'
            tool_name     = 'Bash'
            tool_input    = @{ command = $Command }
            tool_response = $Response
            cwd           = $Cwd
            session_id    = 's1'
        }
    }
}

Describe 'Invoke-ClaudeHook' {
    BeforeEach {
        $setup = New-HookSetup
    }

    It 'records a read of a tracked note' {
        $exitCode = Invoke-Hook -Setup $setup -Payload (New-ReadPayload -FilePath (Join-Path $setup.VaultRoot 'index.md') -Cwd $setup.VaultRoot)

        $exitCode | Should -Be 0
        Get-Content -LiteralPath $setup.LogPath | Should -Match '"file":"index.md"'
    }

    It 'leaves a read of a file without a tracked extension unrecorded and exits 0' {
        $exitCode = Invoke-Hook -Setup $setup -Payload (New-ReadPayload -FilePath (Join-Path $setup.VaultRoot 'plain.txt') -Cwd $setup.VaultRoot)

        $exitCode | Should -Be 0
        Test-Path -LiteralPath $setup.LogPath | Should -BeFalse
    }

    It 'leaves a shell command that names no tracked note unrecorded' {
        $payload = New-ShellPayload -Command 'cat plain.txt' -Response $null -Cwd $setup.VaultRoot

        $exitCode = Invoke-Hook -Setup $setup -Payload $payload

        $exitCode | Should -Be 0
        Test-Path -LiteralPath $setup.LogPath | Should -BeFalse
    }

    It 'records a shell command that names a tracked note' {
        $payload = New-ShellPayload -Command 'cat index.md' -Response $null -Cwd $setup.VaultRoot

        Invoke-Hook -Setup $setup -Payload $payload | Out-Null

        Get-Content -LiteralPath $setup.LogPath | Should -Match '"kind":"shell"'
    }

    It 'leaves a tool that is not a file tool unrecorded' {
        $payload = @{ tool_use_id = 'toolu_3'; tool_name = 'Glob'; tool_input = @{ pattern = '*.md' }; cwd = $setup.VaultRoot }

        $exitCode = Invoke-Hook -Setup $setup -Payload $payload

        $exitCode | Should -Be 0
        Test-Path -LiteralPath $setup.LogPath | Should -BeFalse
    }
}
