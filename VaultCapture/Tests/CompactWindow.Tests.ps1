BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Adapters' 'Shared' 'CaptureMarker.ps1')
    . (Join-Path $PSScriptRoot '..' 'Adapters' 'ClaudeCode' 'ContextUsage.ps1')

    function Set-Settings {
        param([string]$Folder, [string]$File, [hashtable]$Settings)

        New-Item -ItemType Directory -Path $Folder -Force | Out-Null
        $Settings | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $Folder $File)
    }

    function Resolve-TestWindow {
        param([string]$Model = 'claude-test', [string]$TranscriptPath)

        return Resolve-CompactWindow -Model $Model -Cwd $script:ProjectDir -Config $script:Config -TranscriptPath $TranscriptPath
    }

    function Set-BoundaryTranscript {
        param([long[]]$PreTokens, [string]$Trigger = 'auto')

        $lines = $PreTokens | ForEach-Object {
            @{ type = 'system'; subtype = 'compact_boundary'; compactMetadata = @{ trigger = $Trigger; preTokens = $_ } } | ConvertTo-Json -Compress -Depth 4
        }
        $script:TranscriptPath = Join-Path $TestDrive ([guid]::NewGuid().Guid)

        Set-Content -LiteralPath $script:TranscriptPath -Value (@('not json') + $lines)
    }
}

Describe 'Resolve-CompactWindow' {
    BeforeEach {
        $script:ProjectDir = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        $script:UserDir = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        $script:Config = [pscustomobject]@{ stateFolder = Join-Path $TestDrive ([guid]::NewGuid().Guid) }
        $env:CLAUDE_CONFIG_DIR = $script:UserDir
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = $null
        $env:CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = $null
    }

    AfterEach {
        Remove-Item Env:\CLAUDE_CONFIG_DIR, Env:\CLAUDE_CODE_AUTO_COMPACT_WINDOW, Env:\CLAUDE_AUTOCOMPACT_PCT_OVERRIDE -ErrorAction SilentlyContinue
    }

    It 'returns null when nothing gives a window' {
        Resolve-TestWindow | Should -BeNullOrEmpty
    }

    It 'prefers the environment variable over the settings' {
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = '400000'
        Set-Settings -Folder (Join-Path $script:ProjectDir '.claude') -File 'settings.json' -Settings @{ autoCompactWindow = 123 }

        $window = Resolve-TestWindow

        $window.Tokens | Should -Be 400000
        $window.Source | Should -Be 'env CLAUDE_CODE_AUTO_COMPACT_WINDOW'
    }

    It 'reads the <Text> suffix of the environment variable' -ForEach @(
        @{ Text = '400k'; Tokens = 400000 }
        @{ Text = '1M'; Tokens = 1000000 }
        @{ Text = '1.5m'; Tokens = 1500000 }
    ) {
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = $Text

        (Resolve-TestWindow).Tokens | Should -Be $Tokens
    }

    It 'ignores an environment variable that is not a token count' {
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = 'auto'

        Resolve-TestWindow | Should -BeNullOrEmpty
    }

    It 'prefers settings.local.json over the project settings over the user settings' {
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ autoCompactWindow = 300 }
        Set-Settings -Folder (Join-Path $script:ProjectDir '.claude') -File 'settings.json' -Settings @{ autoCompactWindow = 200 }

        (Resolve-TestWindow).Tokens | Should -Be 200

        Set-Settings -Folder (Join-Path $script:ProjectDir '.claude') -File 'settings.local.json' -Settings @{ autoCompactWindow = 100 }

        (Resolve-TestWindow).Tokens | Should -Be 100
    }

    It 'prefers the model setting over the global setting in the same file' {
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ autoCompactWindow = 300; modelSettings = @{ 'claude-test' = @{ autoCompactWindow = 150 } } }

        $window = Resolve-TestWindow

        $window.Tokens | Should -Be 150
        $window.Source | Should -Be 'modelSettings'
    }

    It 'uses the global setting for a model without its own' {
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ autoCompactWindow = 300; modelSettings = @{ 'claude-other' = @{ autoCompactWindow = 150 } } }

        (Resolve-TestWindow).Tokens | Should -Be 300
    }

    It 'matches the longest model key the model name starts with' {
        $modelSettings = @{ 'claude' = @{ autoCompactWindow = 1 }; 'claude-opus-5-5' = @{ autoCompactWindow = 2 }; 'claude-opus' = @{ autoCompactWindow = 3 } }
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ modelSettings = $modelSettings }

        (Resolve-TestWindow -Model 'claude-opus-5-5[1m]').Tokens | Should -Be 2
    }

    It 'lets "auto" fall through to the next source' {
        Set-Settings -Folder (Join-Path $script:ProjectDir '.claude') -File 'settings.json' -Settings @{ autoCompactWindow = 'auto'; modelSettings = @{ 'claude-test' = @{ autoCompactWindow = 'auto' } } }
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ autoCompactWindow = '250k' }

        (Resolve-TestWindow).Tokens | Should -Be 250000
    }

    It 'applies the percentage override to a configured window' {
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = '1000'
        $env:CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = '80'

        (Resolve-TestWindow).Tokens | Should -Be 800
    }

    It 'ignores a percentage override outside 1-100' {
        $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = '1000'
        $env:CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = '150'

        (Resolve-TestWindow).Tokens | Should -Be 1000
    }

    It 'learns the last auto compaction from the transcript and stores it' {
        Set-BoundaryTranscript -PreTokens 500, 368046

        $window = Resolve-TestWindow -TranscriptPath $script:TranscriptPath

        $window.Tokens | Should -Be 368046
        $window.Source | Should -Be 'learned compaction point'
        $stored = Get-Content -LiteralPath (Join-Path $script:Config.stateFolder 'compact-points.json') -Raw | ConvertFrom-Json
        $stored.'claude-test'.tokens | Should -Be 368046
    }

    It 'uses the stored compaction point in a session that has not compacted' {
        Set-BoundaryTranscript -PreTokens 368046
        Resolve-TestWindow -TranscriptPath $script:TranscriptPath | Out-Null
        $freshTranscript = Join-Path $TestDrive 'fresh.jsonl'
        Set-Content -LiteralPath $freshTranscript -Value 'not json'

        (Resolve-TestWindow -TranscriptPath $freshTranscript).Tokens | Should -Be 368046
    }

    It 'keeps the stored points of other models' {
        Set-BoundaryTranscript -PreTokens 111
        Resolve-TestWindow -Model 'claude-a' -TranscriptPath $script:TranscriptPath | Out-Null
        Set-BoundaryTranscript -PreTokens 222
        Resolve-TestWindow -Model 'claude-b' -TranscriptPath $script:TranscriptPath | Out-Null

        $stored = Get-Content -LiteralPath (Join-Path $script:Config.stateFolder 'compact-points.json') -Raw | ConvertFrom-Json
        $stored.'claude-a'.tokens | Should -Be 111
        $stored.'claude-b'.tokens | Should -Be 222
    }

    It 'does not learn from a manual compaction' {
        Set-BoundaryTranscript -PreTokens 50000 -Trigger 'manual'

        Resolve-TestWindow -TranscriptPath $script:TranscriptPath | Should -BeNullOrEmpty
    }

    It 'prefers a configured window over a learned one' {
        Set-BoundaryTranscript -PreTokens 368046
        Set-Settings -Folder $script:UserDir -File 'settings.json' -Settings @{ autoCompactWindow = 1000 }

        $window = Resolve-TestWindow -TranscriptPath $script:TranscriptPath

        $window.Tokens | Should -Be 1000
        Test-Path (Join-Path $script:Config.stateFolder 'compact-points.json') | Should -BeFalse
    }

    It 'does not apply the percentage override to a learned point' {
        $env:CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = '50'
        Set-BoundaryTranscript -PreTokens 368046

        (Resolve-TestWindow -TranscriptPath $script:TranscriptPath).Tokens | Should -Be 368046
    }
}
