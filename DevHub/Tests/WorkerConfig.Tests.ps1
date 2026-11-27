BeforeAll {
    . "$PSScriptRoot/../LocalStack.WorkerConfig.ps1"
}

Describe 'A per-stack worker configuration' {
    BeforeEach {
        $script:output = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        $script:override = Join-Path $output 'workerConfigs.Synthetic.json'

        New-Item -ItemType Directory $output | Out-Null
        '{"WorkerConfigs":{"Known":{"Enabled":false,"RunAtStart":false},"Other":{"Enabled":true}}}' |
            Set-Content (Join-Path $output 'workerConfigs.json')

        Mock Get-BuildOutputDir { $script:output }
        Mock Get-LaunchProfileEnvironment { 'Synthetic' }
    }

    It 'refuses an unknown worker and writes nothing' {
        { Prepare-WorkerConfigs 'project' 'profile' @{ Unknown = @{} } } | Should -Throw '*Unknown worker*'

        Test-Path $override | Should -BeFalse
    }

    It 'turns on only the named workers' {
        $prepared = Prepare-WorkerConfigs 'project' 'profile' @{ Known = @{ RunAtStart = $true } }

        Publish-WorkerConfigs $prepared

        $workers = (Get-Content -Raw $override | ConvertFrom-Json).WorkerConfigs
        $workers.Known.Enabled | Should -BeTrue
        $workers.Known.RunAtStart | Should -BeTrue
        $workers.Other.Enabled | Should -BeFalse
    }

    It 'restores the bytes of the file it replaced' {
        [IO.File]::WriteAllBytes($override, [byte[]]@(239, 187, 191, 111, 108, 100))
        $prepared = Prepare-WorkerConfigs 'project' 'profile' @{}
        Publish-WorkerConfigs $prepared

        Restore-WorkerConfigs $prepared

        [Convert]::ToBase64String([IO.File]::ReadAllBytes($override)) | Should -Be '77u/b2xk'
    }

    It 'removes the file when there was none before' {
        $prepared = Prepare-WorkerConfigs 'project' 'profile' @{}
        Publish-WorkerConfigs $prepared

        Restore-WorkerConfigs $prepared

        Test-Path $override | Should -BeFalse
    }
}
