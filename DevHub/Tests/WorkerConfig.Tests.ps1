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

Describe 'A build output used by one stack at a time' {
    BeforeAll {
        function New-OwnedState([string] $Stack, [string] $Resource) {
            $prepared = Prepare-WorkerConfigs 'project' 'profile' @{}

            Set-Owner $prepared $Stack $Resource
            Assert-OutputFree $prepared
            Write-Claim $prepared
            Set-Content (Get-StateFilePath $Stack $Resource) 'state'

            return $prepared
        }
    }

    BeforeEach {
        $script:output = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        $script:first = Join-Path $output 'first-stack'
        $script:second = Join-Path $output 'second-stack'

        New-Item -ItemType Directory $output, $first, $second | Out-Null
        '{"WorkerConfigs":{"Known":{"Enabled":false}}}' | Set-Content (Join-Path $output 'workerConfigs.json')

        Mock Get-BuildOutputDir { $script:output }
        Mock Get-LaunchProfileEnvironment { 'Synthetic' }
    }

    It 'refuses a second stack while the first keeps its restore state' {
        New-OwnedState $first 'host' | Out-Null
        $other = Prepare-WorkerConfigs 'project' 'profile' @{}

        Set-Owner $other $second 'host'

        { Assert-OutputFree $other } | Should -Throw '*in use by service host of the stack kept in*first-stack*'
    }

    It 'lets the same stack and service start again' {
        New-OwnedState $first 'host' | Out-Null
        $again = Prepare-WorkerConfigs 'project' 'profile' @{}

        Set-Owner $again $first 'host'

        { Assert-OutputFree $again } | Should -Not -Throw
    }

    It 'takes over a claim whose stack kept no restore state' {
        $left = New-OwnedState $first 'host'
        Remove-Item (Get-StateFilePath $first 'host')
        $other = Prepare-WorkerConfigs 'project' 'profile' @{}

        Set-Owner $other $second 'host'
        Assert-OutputFree $other

        Test-Path $left.claim | Should -BeFalse
    }

    It 'frees the output when the owner restores, and only then' {
        $owner = New-OwnedState $first 'host'
        $stranger = Prepare-WorkerConfigs 'project' 'profile' @{}

        Set-Owner $stranger $second 'host'
        Restore-WorkerConfigs $stranger

        Test-Path $owner.claim | Should -BeTrue

        Restore-WorkerConfigs $owner

        Test-Path $owner.claim | Should -BeFalse
    }

    It 'keeps the original file of an earlier run of the same stack' {
        $override = Join-Path $output 'workerConfigs.Synthetic.json'
        $earlier = Prepare-WorkerConfigs 'project' 'profile' @{}

        Publish-WorkerConfigs $earlier

        $again = Prepare-WorkerConfigs 'project' 'profile' @{}

        Use-EarlierOriginal $again $earlier
        Publish-WorkerConfigs $again
        Restore-WorkerConfigs $again

        $again.existed | Should -BeFalse
        Test-Path $override | Should -BeFalse
    }

    It 'sets the content root and the environment name of the host' {
        $prepared = Prepare-WorkerConfigs 'project' 'profile' @{}

        $prepared.environment.DOTNET_CONTENTROOT | Should -Be $output
        $prepared.environment.DOTNET_ENVIRONMENT | Should -Be 'Synthetic'
        $prepared.environment.ASPNETCORE_ENVIRONMENT | Should -Be 'Synthetic'
        $prepared.outputDir | Should -Be $output
        $prepared.environmentName | Should -Be 'Synthetic'
    }
}

Describe 'What a background host says about itself' {
    BeforeAll {
        . "$PSScriptRoot/../LocalStack.WorkerCheck.ps1"

        function New-Log([string] $ContentRoot, [string] $Environment, [string[]] $Jobs = @()) {
            $lines = @(
                '2026-12-13 10:00:00,100 [1] INFO  - Service Version: 1.0'
                "2026-12-13 10:00:01,100 [1] INFO  - Hosting environment: $Environment"
                "2026-12-13 10:00:01,200 [1] INFO  - Content root path: $ContentRoot"
            )

            return $lines + @($Jobs | ForEach-Object { "2026-12-13 10:00:02,100 [7] INFO  - $_ job starting in thread #7" })
        }

        function New-State([string] $Output) {
            return @{ outputDir = $Output; environmentName = 'Synthetic'; workers = @('ProcessFileHistoryWorker') }
        }
    }

    It 'is accepted when it read the build output and the environment of the file' {
        $startup = Get-HostStartup (New-Log 'D:\out\net9.0\' 'Synthetic')

        Get-StartupProblem $startup (New-State 'D:/out/net9.0') | Should -BeNullOrEmpty
    }

    It 'is refused when its content root is the project folder' {
        $startup = Get-HostStartup (New-Log 'D:\src\Host' 'Synthetic')

        Get-StartupProblem $startup (New-State 'D:/out/net9.0') | Should -BeLike '*content root is D:\src\Host*'
    }

    It 'is refused when its environment is another one' {
        $startup = Get-HostStartup (New-Log 'D:\out\net9.0' 'Development')

        Get-StartupProblem $startup (New-State 'D:/out/net9.0') | Should -BeLike "*environment 'Development'*'Synthetic'*"
    }

    It 'has no startup before it has said both lines' {
        Get-HostStartup @('2026-12-13 10:00:01,100 [1] INFO  - Hosting environment: Synthetic') | Should -BeNullOrEmpty
    }

    It 'reads only the last start of a log that holds several' {
        $lines = (New-Log 'D:\old' 'Development' @('OldJob')) + (New-Log 'D:\out\net9.0' 'Synthetic' @('ProcessFileHistoryJob'))
        $startup = Get-HostStartup $lines

        $startup.contentRoot | Should -Be 'D:\out\net9.0'
        Get-JobStarts $lines $startup.after | Should -Be @('ProcessFileHistoryJob')
    }

    It 'meets a worker and its job by name, also when the job name differs a little' {
        Get-UnrequestedJobs @('ProcessFileHistoryJob') @('ProcessFileHistoryWorker') | Should -BeNullOrEmpty
        Get-UnrequestedJobs @('ReverificationJobQueue') @('ReverificationQueueWorker') | Should -BeNullOrEmpty
        Get-UnrequestedJobs @('PatientSyncJob', 'ProcessFileHistoryJob') @('ProcessFileHistoryWorker') | Should -Be @('PatientSyncJob')
    }

    It 'names the requested worker of a job that started' {
        Get-WorkersSeen @('ProcessFileHistoryJob', 'PatientSyncJob') @('ProcessFileHistoryWorker') | Should -Be @('PatientSyncJob', 'ProcessFileHistoryWorker')
    }

    It 'sees that the worker file was replaced' {
        $file = Join-Path $TestDrive 'workerConfigs.Synthetic.json'
        $state = @{ file = $file; content = '{"a":1}' }

        Get-FileProblem $state | Should -BeLike '*is gone*'

        Set-Content $file '{"a":1}'

        Get-FileProblem $state | Should -BeNullOrEmpty

        Set-Content $file '{"a":2}'

        Get-FileProblem $state | Should -BeLike '*no longer holds*'
    }

    It 'ignores colour codes in the console lines' {
        $path = Join-Path $TestDrive 'console.log'

        Set-Content $path "$([char]27)[32m2026-12-13 INFO  - Content root path: D:\out$([char]27)[0m"

        (Read-HostLog $path) -join '' | Should -BeLike '*Content root path: D:\out'
    }
}

Describe 'The after-start hook Assert-WorkerConfig' {
    BeforeAll {
        $script:hook = Join-Path (Split-Path -Parent $PSScriptRoot) 'hooks/Assert-WorkerConfig.ps1'

        function Invoke-Assert([string[]] $Log, [string[]] $Workers = @('ProcessFileHistoryWorker')) {
            $stack = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
            $logPath = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).log"
            $override = Join-Path $TestDrive 'workerConfigs.Synthetic.json'
            $state = @{ file = $override; content = '{}'; outputDir = 'D:/out/net9.0'; environmentName = 'Synthetic'; workers = $Workers }

            New-Item -ItemType Directory $stack | Out-Null
            Set-Content $override '{}'
            $state | ConvertTo-Json | Set-Content (Join-Path $stack 'worker-config-host.json')
            Set-Content $logPath $Log

            $saved = @{ LOCAL_STACK_DIR = $env:LOCAL_STACK_DIR; DEVHUB_RESOURCE_LOG = $env:DEVHUB_RESOURCE_LOG }
            $env:LOCAL_STACK_DIR = $stack
            $env:DEVHUB_RESOURCE_LOG = $logPath

            try {
                $output = & pwsh -NoProfile -File $script:hook -Resource host -StartupSeconds 1 -WatchSeconds 1 -PollMilliseconds 100 2>&1

                return @{ Output = ($output | Out-String); ExitCode = $LASTEXITCODE; Record = (Get-Content -Raw (Join-Path $stack 'worker-check-host.json') | ConvertFrom-Json) }
            }
            finally {
                $env:LOCAL_STACK_DIR = $saved.LOCAL_STACK_DIR
                $env:DEVHUB_RESOURCE_LOG = $saved.DEVHUB_RESOURCE_LOG
            }
        }

        function New-HostLog([string] $ContentRoot, [string] $Environment, [string[]] $Jobs = @()) {
            return @("Hosting environment: $Environment", "Content root path: $ContentRoot") + @($Jobs | ForEach-Object { "$_ job starting in thread #7" })
        }
    }

    It 'passes on a clean log and records the workers it saw' {
        $result = Invoke-Assert (New-HostLog 'D:\out\net9.0\' 'Synthetic' @('ProcessFileHistoryJob'))

        $result.ExitCode | Should -Be 0
        $result.Record.status | Should -Be 'ok'
        $result.Record.workersSeen | Should -Be @('ProcessFileHistoryWorker')
    }

    It 'fails on a content root that is the project folder' {
        $result = Invoke-Assert (New-HostLog 'D:\src\Host' 'Synthetic')

        $result.ExitCode | Should -Not -Be 0
        $result.Record.status | Should -Be 'failed'
        $result.Record.reason | Should -BeLike '*content root is D:\src\Host*'
    }

    It 'fails on another environment name' {
        $result = Invoke-Assert (New-HostLog 'D:\out\net9.0' 'Development')

        $result.ExitCode | Should -Not -Be 0
        $result.Record.reason | Should -BeLike "*environment 'Development'*"
    }

    It 'fails on a job of a worker that was not asked for' {
        $result = Invoke-Assert (New-HostLog 'D:\out\net9.0' 'Synthetic' @('ProcessFileHistoryJob', 'PatientSyncJob'))

        $result.ExitCode | Should -Not -Be 0
        $result.Record.status | Should -Be 'failed'
        $result.Record.reason | Should -BeLike '*not asked for: PatientSyncJob*'
        $result.Record.workersSeen | Should -Contain 'PatientSyncJob'
        $result.Output | Should -Match 'Worker check failed'
    }

    It 'fails when the host never says where it reads its files from' {
        $result = Invoke-Assert @('nothing useful')

        $result.ExitCode | Should -Not -Be 0
        $result.Record.reason | Should -BeLike '*did not report its environment and content root within 1 seconds*'
    }
}
