BeforeAll {
    $script:ToolDir = Split-Path -Parent $PSScriptRoot
    $script:Names = 'DEV_SECRETS_VALUES_DIR', 'DEVHUB_VALUES_DIR', 'DEV_SECRETS_STORE_DIR', 'DEV_SECRETS_PROJECT', 'LOCAL_STACK_DIR'

    # A script of the tool in a shell of its own, with only the variables given. Returns what it wrote.
    function Invoke-ToolScript([string]$Script, [string[]]$Arguments, [hashtable]$Variables = @{}) {
        $saved = @{}

        foreach ($name in $script:Names) {
            $saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $Variables[$name])
        }

        try {
            return (pwsh -NoProfile -NonInteractive -File (Join-Path $script:ToolDir $Script) @Arguments 2>&1 | Out-String)
        }
        finally {
            $saved.GetEnumerator() | ForEach-Object { [Environment]::SetEnvironmentVariable($_.Key, $_.Value) }
        }
    }
}

Describe 'The configured store' {
    BeforeEach {
        $script:saved = @{}

        foreach ($name in $script:Names) {
            $script:saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $null)
        }
    }

    AfterEach {
        foreach ($name in $script:saved.Keys) {
            [Environment]::SetEnvironmentVariable($name, $script:saved[$name])
        }
    }

    It 'is the folder of DEV_SECRETS_VALUES_DIR, with its stack folder' {
        $env:DEV_SECRETS_VALUES_DIR = 'X:/store'
        $env:DEVHUB_VALUES_DIR = 'X:/other'

        . (Join-Path $ToolDir 'DevSecrets.Common.ps1')

        Get-ValuesDir | Should -Be 'X:/store'
        Get-StackDir | Should -Be (Join-Path 'X:/store' 'stack')
    }

    It 'is the folder DevHub''s AppHost gives its hooks when that is all there is' {
        $env:DEVHUB_VALUES_DIR = 'X:/hooks'

        . (Join-Path $ToolDir 'DevSecrets.Common.ps1')

        Get-ValuesDir | Should -Be 'X:/hooks'
    }

    It 'is refused with what to set when nothing is configured, and loading the scripts still works' {
        . (Join-Path $ToolDir 'DevSecrets.Common.ps1')

        $ValuesDir | Should -BeNullOrEmpty
        { Get-ValuesDir } | Should -Throw '*set DEV_SECRETS_VALUES_DIR to your store folder*'
        { Get-StackDir } | Should -Throw '*DEV_SECRETS_VALUES_DIR*'
        { Get-StoreDir } | Should -Throw '*DEV_SECRETS_VALUES_DIR*'
    }

    It 'still allows a stack folder of its own' {
        $env:LOCAL_STACK_DIR = 'X:/stack'

        . (Join-Path $ToolDir 'DevSecrets.Common.ps1')

        Get-StackDir | Should -Be 'X:/stack'
    }
}

Describe 'A script without a store' {
    It '<Script> says what to set' -ForEach @(
        @{ Script = 'Start-DevHub.ps1'; Arguments = @() }
        @{ Script = 'Use-DevSecrets.ps1'; Arguments = @('-All', '-Check') }
        @{ Script = 'Remove-StaleArtefacts.ps1'; Arguments = @('-DryRun') }
        @{ Script = 'hooks/Restore-WorkerConfig.ps1'; Arguments = @('-Resource', 'worker') }
    ) {
        $output = Invoke-ToolScript $Script $Arguments

        $LASTEXITCODE | Should -Not -Be 0
        ($output -replace '\s*\r?\n[\s|]*', ' ') | Should -BeLike '*set DEV_SECRETS_VALUES_DIR to your store folder*'
    }

    It 'no script or setting of DevHub names a store folder of its own' {
        $files = Get-ChildItem -Path $ToolDir -Recurse -File -Include *.ps1, *.cs, *.md, *.html, *.js, *.json |
            Where-Object { $_.FullName -notmatch '[\\/](bin|obj|Tests|DevHub\.AppHost\.Tests)[\\/]' }

        $files | Where-Object { (Get-Content -Raw $_.FullName) -match '[A-Za-z]:[\\/]+Projects[\\/]+dev-secrets' } | Should -BeNullOrEmpty
    }
}
