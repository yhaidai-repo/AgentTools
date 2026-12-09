BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'StaleArtefacts.Selection.ps1')

    $script:Now = [datetime]::new(2026, 10, 21, 3, 0, 0, [DateTimeKind]::Utc)

    function New-File([string] $Path, [int] $AgeDays, [string] $Content = 'x') {
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null
        Set-Content -LiteralPath $Path -Value $Content
        (Get-Item -LiteralPath $Path).LastWriteTimeUtc = $script:Now.AddDays(-$AgeDays)
    }

    function New-Worktree([hashtable] $Overrides) {
        $worktree = @{ Path = 'D:/Projects/Shop-wt/feature/33649-thing'; Branch = 'feature/33649-thing'; Dirty = $false; DirtyFiles = 0; HasUpstream = $true; Ahead = 0; PbiId = 33649; PbiClosedAt = $script:Now.AddDays(-30); Bytes = 10 }

        foreach ($key in $Overrides.Keys) {
            $worktree[$key] = $Overrides[$key]
        }

        return [pscustomobject] $worktree
    }
}

Describe 'Get-StaleLogs' {
    BeforeEach {
        $script:stack = Join-Path $TestDrive ([guid]::NewGuid().Guid)

        New-File (Join-Path $script:stack 'shop-api.log') 10
        New-File (Join-Path $script:stack 'shop-web.log') 2
        New-File (Join-Path $script:stack 'projects' 'other' 'api.log') 10
    }

    It 'takes only logs older than the buffer, in every project of a stopped stack' {
        $logs = Get-StaleLogs $script:stack $script:Now 7

        $logs.Path | Sort-Object | Should -Be @(
            (Join-Path $script:stack 'projects' 'other' 'api.log'),
            (Join-Path $script:stack 'shop-api.log'))
    }

    It 'takes nothing of a project whose stack runs' {
        New-File (Join-Path $script:stack 'devhub-desired.json') 10

        $logs = Get-StaleLogs $script:stack $script:Now 7

        $logs.Path | Should -Be (Join-Path $script:stack 'projects' 'other' 'api.log')
    }

    It 'takes nothing when there is no stack folder' {
        Get-StaleLogs (Join-Path $TestDrive 'missing') $script:Now 7 | Should -BeNullOrEmpty
    }
}

Describe 'Get-CleanupRepos' {
    BeforeEach {
        $script:values = Join-Path $TestDrive ([guid]::NewGuid().Guid)
    }

    It 'is AgentTools alone without any project naming repos' {
        Get-CleanupRepos $script:values | Should -Be @('AgentTools')
    }

    It 'adds the repos every project names, each once' {
        New-File (Join-Path $script:values 'projects' 'one' 'cleanup.json') 0 '{"repos": ["Shop", "AgentTools"]}'
        New-File (Join-Path $script:values 'projects' 'two' 'cleanup.json') 0 '{"repos": ["Billing"]}'

        Get-CleanupRepos $script:values | Should -Be @('AgentTools', 'Shop', 'Billing')
    }

    It 'reports a file it cannot use and keeps the repos of the others' {
        New-File (Join-Path $script:values 'projects' 'broken' 'cleanup.json') 0 '{"repos": ['
        New-File (Join-Path $script:values 'projects' 'empty' 'cleanup.json') 0 '{}'
        New-File (Join-Path $script:values 'projects' 'good' 'cleanup.json') 0 '{"repos": ["Shop"]}'

        $output = @(Get-CleanupRepos $script:values 3>&1)

        $warnings = @($output | Where-Object { $_ -is [System.Management.Automation.WarningRecord] })
        @($output | Where-Object { $_ -is [string] }) | Should -Be @('AgentTools', 'Shop')
        $warnings.Count | Should -Be 2
        $warnings.Message -join ' ' | Should -Match 'broken'
        $warnings.Message -join ' ' | Should -Match 'empty'
    }
}

Describe 'Get-StaleRecordings' {
    BeforeEach {
        $script:recordings = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        $script:inbox = Join-Path $TestDrive ([guid]::NewGuid().Guid)

        # Imported 10 days ago: transcript there, inbox file gone.
        New-File (Join-Path $script:recordings 'old-meeting' 'mic.wav') 10
        New-File (Join-Path $script:recordings 'old-meeting' 'transcript.md') 10
        # Imported, but recent.
        New-File (Join-Path $script:recordings 'new-meeting' 'mic.wav') 2
        New-File (Join-Path $script:recordings 'new-meeting' 'transcript.md') 2
        # Handed over, still waiting in the inbox.
        New-File (Join-Path $script:recordings 'waiting' 'system.wav') 10
        New-File (Join-Path $script:recordings 'waiting' 'transcript.md') 10
        New-File (Join-Path $script:inbox 'waiting.json') 10
        # Set aside in failed/.
        New-File (Join-Path $script:recordings 'failed-one' 'system.wav') 10
        New-File (Join-Path $script:recordings 'failed-one' 'transcript.md') 10
        New-File (Join-Path $script:inbox 'failed' 'failed-one.json') 10
        # Never transcribed: 20 and 40 days old.
        New-File (Join-Path $script:recordings 'test-20' 'mic.wav') 20
        New-File (Join-Path $script:recordings 'test-40' 'mic.wav') 40
    }

    It 'takes the audio of imported sessions after 7 days and of untouched ones after 30, never transcripts' {
        $audio = Get-StaleRecordings $script:recordings $script:inbox $script:Now 7 30
        $names = @($audio | ForEach-Object { Split-Path -Leaf (Split-Path -Parent $_.Path) }) | Sort-Object

        $names | Should -Be @('old-meeting', 'test-40')
        $audio | ForEach-Object { $_.Path | Should -BeLike '*.wav' }
    }
}

Describe 'Get-StaleScratch' {
    It 'takes folders nothing was written to for the buffer, by their newest file' {
        $root = Join-Path $TestDrive ([guid]::NewGuid().Guid)

        New-File (Join-Path $root 'old' 'a.txt') 10
        New-File (Join-Path $root 'active' 'old.txt') 10
        New-File (Join-Path $root 'active' 'sub' 'new.txt') 1

        $stale = Get-StaleScratch $root $script:Now 7

        @($stale).Count | Should -Be 1
        $stale[0].Path | Should -Be (Join-Path $root 'old')
    }
}

Describe 'Get-PbiClosedDate' {
    It 'reads the closed note from the backlog vault or its trash, and ignores open ones' {
        $backlog = Join-Path $TestDrive ([guid]::NewGuid().Guid)

        New-File (Join-Path $backlog 'work' 'pbi' 'PBI-100-closed' 'PBI-100.md') 1 "---`nid: `"PBI-100`"`nstatus: `"closed`"`nupdated: `"2026-10-01`"`n---`n# x"
        New-File (Join-Path $backlog 'work' '.trash' 'pbi' 'PBI-200-done' 'PBI-200.md') 1 "---`nstatus: `"done`"`nupdated: `"2026-09-15`"`n---"
        New-File (Join-Path $backlog 'work' 'pbi' 'PBI-300-open' 'PBI-300.md') 1 "---`nstatus: `"development`"`nupdated: `"2026-10-01`"`n---"

        (Get-PbiClosedDate $backlog 100) | Should -Be ([datetime]::new(2026, 10, 1))
        (Get-PbiClosedDate $backlog 200) | Should -Be ([datetime]::new(2026, 9, 15))
        (Get-PbiClosedDate $backlog 300) | Should -BeNullOrEmpty
        (Get-PbiClosedDate $backlog 400) | Should -BeNullOrEmpty
    }
}

Describe 'Get-PbiIdOfBranch' {
    It 'reads the id from type/id-name branches and nothing from other names' {
        Get-PbiIdOfBranch 'improvement/33649-state-codes' | Should -Be 33649
        Get-PbiIdOfBranch 'feature/powerloom-artefact-cleanup' | Should -BeNullOrEmpty
        Get-PbiIdOfBranch 'main' | Should -BeNullOrEmpty
    }
}

Describe 'Select-Worktrees' {
    It 'removes only a clean, pushed worktree of a PBI closed long enough' {
        $result = Select-Worktrees @(New-Worktree @{}) $script:Now 14

        $result[0].Remove | Should -BeTrue
    }

    It 'keeps dirty, detached, local-only, unpushed, no-PBI, open and recently closed ones with the reason' {
        $cases = @(
            @{ Over = @{ Dirty = $true; DirtyFiles = 3 }; Reason = 'dirty*' },
            @{ Over = @{ Branch = $null }; Reason = 'detached*' },
            @{ Over = @{ HasUpstream = $false }; Reason = 'no remote*' },
            @{ Over = @{ Ahead = 2 }; Reason = '2 commit(s)*' },
            @{ Over = @{ Branch = 'feature/no-id'; PbiId = $null }; Reason = 'no PBI*' },
            @{ Over = @{ PbiClosedAt = $null }; Reason = '*not closed' },
            @{ Over = @{ PbiClosedAt = $script:Now.AddDays(-3) }; Reason = '*less than 14 d ago' },
            @{ Over = @{ Path = 'D:/Projects/Shop/.claude/worktrees/claude-x' }; Reason = "Claude Code's*" }
        )

        foreach ($case in $cases) {
            $result = Select-Worktrees @(New-Worktree $case.Over) $script:Now 14

            $result[0].Remove | Should -BeFalse
            $result[0].Reason | Should -BeLike $case.Reason
        }
    }
}

Describe 'Remove-WorktreeCandidate' {
    BeforeAll {
        $script = Join-Path $PSScriptRoot '..' 'Remove-StaleArtefacts.ps1'
        $ast = [System.Management.Automation.Language.Parser]::ParseFile($script, [ref] $null, [ref] $null)
        $function = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Remove-WorktreeCandidate' }, $true)

        . ([scriptblock]::Create($function.Extent.Text))
    }

    It 'removes a worktree through its main repo, found with one parent step from the common git dir' {
        $repo = Join-Path $TestDrive 'main-repo'
        $worktree = Join-Path $TestDrive 'main-repo-wt'

        New-Item -ItemType Directory -Path $repo | Out-Null
        & git -C $repo init -b main --quiet
        & git -C $repo -c user.name=Tests -c user.email=tests@example.invalid commit --allow-empty -m fixture --quiet --no-gpg-sign
        & git -C $repo worktree add $worktree -b feature/1-x --quiet

        Remove-WorktreeCandidate ([pscustomobject] @{ Path = $worktree })

        Test-Path -LiteralPath $worktree | Should -BeFalse
        Test-Path -LiteralPath $repo | Should -BeTrue
    }
}
