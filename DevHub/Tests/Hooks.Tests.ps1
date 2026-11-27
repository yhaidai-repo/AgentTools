BeforeAll {
    $script:HooksDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'hooks'

    function Invoke-Hook([string] $Script, [hashtable] $Arguments, [hashtable] $Environment) {
        $stack = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        $saved = @{}
        $all = @{ LOCAL_STACK_DIR = $stack; DEV_SECRETS_VALUES_DIR = $TestDrive }

        foreach ($name in $Environment.Keys) {
            $all[$name] = $Environment[$name]
        }

        foreach ($name in $all.Keys) {
            $saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $all[$name])
        }

        try {
            $output = & pwsh -NoProfile -File (Join-Path $script:HooksDir $Script) @(foreach ($name in $Arguments.Keys) { "-$name"; $Arguments[$name] }) 2>&1

            return @{ Output = ($output | Out-String); ExitCode = $LASTEXITCODE; Stack = $all.LOCAL_STACK_DIR }
        }
        finally {
            foreach ($name in $saved.Keys) {
                [Environment]::SetEnvironmentVariable($name, $saved[$name])
            }
        }
    }

    function New-Repo() {
        $repo = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Path $repo | Out-Null
        & git -C $repo init -b main --quiet
        Set-Content -LiteralPath (Join-Path $repo 'source.txt') -Value 'one'
        & git -C $repo add source.txt
        & git -C $repo -c user.name=Tests -c user.email=tests@example.invalid commit -m fixture --quiet --no-gpg-sign

        return $repo
    }
}

Describe 'Write-SourceIdentity' {
    It 'does nothing without a strict branch in the run config' {
        $result = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = (New-Repo); Resource = 'api' } @{ DEVHUB_RESOURCE_CONFIG = '{}' }

        $result.ExitCode | Should -Be 0
        $result.Output | Should -Match 'skipped'
        Test-Path (Join-Path $result.Stack 'identity-api.json') | Should -BeFalse
    }

    It 'records the commit and a hash of the changes on the requested branch' {
        $result = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = (New-Repo); Resource = 'api' } @{ DEVHUB_RESOURCE_CONFIG = '{"strictBranch": "main"}' }

        $result.ExitCode | Should -Be 0
        (Get-Content (Join-Path $result.Stack 'identity-api.json') -Raw | ConvertFrom-Json).repo | Should -Match ';source='
    }

    It 'finds the source unchanged after the build, and refuses it when it changed during the build' {
        $repo = New-Repo
        $config = @{ DEVHUB_RESOURCE_CONFIG = '{"strictBranch": "main"}' }
        $stack = Join-Path $TestDrive 'identity-stack'

        $record = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = $repo; Resource = 'api'; Phase = 'Record' } ($config + @{ LOCAL_STACK_DIR = $stack })
        $same = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = $repo; Resource = 'api'; Phase = 'Check' } ($config + @{ LOCAL_STACK_DIR = $stack })

        $record.ExitCode | Should -Be 0
        $same.ExitCode | Should -Be 0
        $same.Output | Should -Match 'unchanged'

        Set-Content -LiteralPath (Join-Path $repo 'source.txt') -Value 'edited during the build'

        $changed = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = $repo; Resource = 'api'; Phase = 'Check' } ($config + @{ LOCAL_STACK_DIR = $stack })

        $changed.ExitCode | Should -Not -Be 0
        $changed.Output | Should -Match 'Source changed during build'
    }

    It 'refuses the check when nothing was recorded before the build' {
        $result = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = (New-Repo); Resource = 'api'; Phase = 'Check' } @{ DEVHUB_RESOURCE_CONFIG = '{"strictBranch": "main"}' }

        $result.ExitCode | Should -Not -Be 0
        $result.Output | Should -Match 'No source identity was recorded'
    }

    It 'refuses a repo that is on another branch' {
        $result = Invoke-Hook 'Write-SourceIdentity.ps1' @{ Repo = (New-Repo); Resource = 'api' } @{ DEVHUB_RESOURCE_CONFIG = '{"strictBranch": "feature/other"}' }

        $result.ExitCode | Should -Not -Be 0
        $result.Output | Should -Match 'different branch'
    }
}

Describe 'Restore-WorkerConfig' {
    It 'says so when nothing was replaced' {
        $result = Invoke-Hook 'Restore-WorkerConfig.ps1' @{ Resource = 'host' } @{}

        $result.ExitCode | Should -Be 0
        $result.Output | Should -Match 'No worker configuration to restore'
    }

    It 'puts back the file that was there before and forgets the state' {
        $output = Join-Path $TestDrive 'out'
        $file = Join-Path $output 'workerConfigs.Development.json'

        New-Item -ItemType Directory -Path $output | Out-Null
        Set-Content -LiteralPath $file -Value 'replaced' -NoNewline

        $stack = Join-Path $TestDrive 'stack-restore'
        $before = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('original'))

        New-Item -ItemType Directory -Path $stack | Out-Null
        @{ file = $file; existed = $true; previous = $before; published = $true } | ConvertTo-Json | Set-Content (Join-Path $stack 'worker-config-host.json')

        [Environment]::SetEnvironmentVariable('LOCAL_STACK_DIR', $stack)

        try {
            & pwsh -NoProfile -File (Join-Path $script:HooksDir 'Restore-WorkerConfig.ps1') -Resource host | Out-Null
        }
        finally {
            [Environment]::SetEnvironmentVariable('LOCAL_STACK_DIR', $null)
        }

        Get-Content -LiteralPath $file -Raw | Should -Be 'original'
        Test-Path (Join-Path $stack 'worker-config-host.json') | Should -BeFalse
    }
}
