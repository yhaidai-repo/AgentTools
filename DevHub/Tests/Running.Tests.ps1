BeforeAll {
    $script:ToolDir = Split-Path -Parent $PSScriptRoot

    . (Join-Path $script:ToolDir 'DevHub.Host.ps1')

    $script:Build = (Join-Path $script:ToolDir 'DevHub' 'bin') + [IO.Path]::DirectorySeparatorChar
    $script:StartScript = Join-Path $script:ToolDir 'Start-DevHub.ps1'

    function New-Task([string]$Arguments) {
        return [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = $Arguments }) }
    }

    # A script of the tool, or a piece of it, in a shell of its own with the given functions standing in first.
    function Invoke-InShell([string]$Command) {
        $saved = $env:DEV_SECRETS_VALUES_DIR
        $env:DEV_SECRETS_VALUES_DIR = $null

        try {
            return (pwsh -NoProfile -NonInteractive -Command $Command 2>&1 | Out-String)
        }
        finally {
            $env:DEV_SECRETS_VALUES_DIR = $saved
        }
    }
}

Describe 'The running DevHub''s stacks' {
    BeforeEach {
        $script:calls = [Collections.Generic.List[string]]::new()
        Mock Get-DevHubProcesses { @('DevHub') }
        Mock Invoke-RestMethod {
            $script:calls.Add("$Method $($Uri.AbsoluteUri)")

            if ("$Uri" -like '*/stacks') {
                return @([pscustomobject]@{ project = 'a b&c'; phase = 'ready' }, [pscustomobject]@{ project = 'idle-one'; phase = 'idle' })
            }
        }
    }

    It 'names the projects a restart would stop' {
        Get-DevHubRunningProjects 47811 'token' | Should -Be @('a b&c')
    }

    It 'has none while no DevHub runs, without asking' {
        Mock Get-DevHubProcesses { @() }

        @(Get-DevHubRunningProjects 47811 'token').Count | Should -Be 0
        $calls.Count | Should -Be 0
    }

    It 'counts a DevHub that does not answer as running something' {
        Mock Invoke-RestMethod { throw 'refused' }

        @(Get-DevHubRunningProjects 47811 'token') | Should -BeLike 'unknown*'
    }

    It 'stops each by its escaped project name' {
        Stop-DevHubStacks 47811 'token'

        $calls | Should -Contain 'Delete http://127.0.0.1:47811/stack?project=a%20b%26c'
    }

    It 'only warns when they cannot be stopped' {
        Mock Invoke-RestMethod { throw 'refused' }
        Mock Write-Warning {}

        Stop-DevHubStacks 47811 'token'

        Should -Invoke Write-Warning -Times 1 -Exactly
    }
}

Describe 'The running DevHub''s processes' {
    BeforeEach {
        $script:task = $null
        Mock Get-ScheduledTask { $script:task }
        Mock Get-Process {
            @(
                [pscustomobject]@{ Id = 11; Path = "${script:Build}Release\net10.0\DevHub.exe" }
                [pscustomobject]@{ Id = 12; Path = 'E:\Other\DevHub\DevHub\bin\Release\net10.0\DevHub.exe' }
                [pscustomobject]@{ Id = 13; Path = $null }
            )
        }
        Mock Get-CimInstance {
            @(
                [pscustomobject]@{ ProcessId = 21; CommandLine = "pwsh.exe -File `"$script:StartScript`" -Store x -Log" }
                [pscustomobject]@{ ProcessId = 22; CommandLine = 'pwsh.exe -File "E:\Other\DevHub\Start-DevHub.ps1" -Log' }
                [pscustomobject]@{ ProcessId = 23; CommandLine = $null }
                [pscustomobject]@{ ProcessId = $PID; CommandLine = "pwsh.exe $script:StartScript" }
            )
        }
    }

    It 'are this folder''s' {
        @(Get-DevHubProcesses).Id | Should -Be @(11)
        @(Get-DevHubStartShells).ProcessId | Should -Be @(21)
    }

    It 'include those of the folder the task starts from' {
        $script:task = New-Task '--headless pwsh.exe -File "E:\Other\DevHub\Start-DevHub.ps1" -Log'

        @(Get-DevHubProcesses).Id | Should -Be @(11, 12)
        @(Get-DevHubStartShells).ProcessId | Should -Be @(21, 22)
    }

    It 'end the starting shells first, so none starts DevHub again' {
        $script:stopped = [Collections.Generic.List[int]]::new()
        Mock Stop-Process { $script:stopped.Add($Id[0]) }
        Mock Wait-Process {}

        Stop-DevHubProcesses

        $stopped | Should -Be @(21, 11)
    }
}

Describe 'Stopping the running DevHub' {
    It 'stops its stacks, then the task, then the processes' {
        $script:steps = [Collections.Generic.List[string]]::new()
        Mock Get-DevHubProcesses { @('DevHub') }
        Mock Stop-DevHubStacks { $script:steps.Add('stacks') }
        Mock Test-DevHubTask { $true }
        Mock Stop-ScheduledTask { $script:steps.Add('task') }
        Mock Stop-DevHubProcesses { $script:steps.Add('processes') }

        Stop-RunningDevHub 'token'

        $steps | Should -Be @('stacks', 'task', 'processes')
    }
}

Describe 'Restart-DevHub.ps1' {
    BeforeAll {
        $script:Restart = Join-Path $script:ToolDir 'Restart-DevHub.ps1'
        # Nothing of this PC is asked or touched: no task, process or stack.
        $script:Fakes = "function Stop-ScheduledTask { 'task stopped' | Out-Host }; function Start-ScheduledTask { 'task started' | Out-Host }; function Get-Process {}; function Get-CimInstance {}; "
    }

    It 'refuses without a scheduled task' {
        $output = Invoke-InShell "$Fakes function Get-ScheduledTask {}; & '$Restart'"

        $output | Should -BeLike '*No scheduled task*'
        $output | Should -Not -BeLike '*task started*'
    }

    It 'stops DevHub and starts its task again' {
        $store = Join-Path $TestDrive 'restart-store'
        New-Item -ItemType Directory -Force -Path $store | Out-Null
        Set-Content -LiteralPath (Join-Path $store 'values.dev.json') -Value '{"dev-hub-token":"t"}'

        $output = Invoke-InShell "$Fakes function Get-ScheduledTask { [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = '' }) } }; `$env:DEV_SECRETS_VALUES_DIR = '$store'; & '$Restart'"

        ($output -replace '\s+', ' ') | Should -BeLike '*task stopped*task started*'
    }
}

Describe 'Starting DevHub with a log' {
    BeforeEach {
        $script:folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Force -Path $folder | Out-Null
    }

    It 'keeps one earlier log' {
        $log = Get-DevHubLogPath (Join-Path $folder 'stack')
        Reset-DevHubLog $log
        Set-Content -LiteralPath $log -Value 'first'

        Reset-DevHubLog $log

        Test-Path $log | Should -BeFalse
        Get-Content ($log -replace '\.log$', '.previous.log') | Should -Be 'first'
    }

    It 'writes what a start says and why it failed, and answers with its exit code' {
        $log = Join-Path $folder 'start.log'
        $failing = Join-Path $folder 'failing.ps1'
        Set-Content -LiteralPath $failing -Value 'param($Word) "said $Word"; throw "broke"'
        $exiting = Join-Path $folder 'exiting.ps1'
        Set-Content -LiteralPath $exiting -Value 'Write-Warning "careful"; exit 3'

        Invoke-LoggedStart $failing @{ Word = 'this' } $log | Should -Be 1
        Invoke-LoggedStart $exiting @{} $log | Should -Be 3

        $text = Get-Content -Raw $log
        $text | Should -BeLike '*said this*broke*careful*'
    }

    It 'starts a failed DevHub again, a limited number of times' -ForEach @(
        @{ Codes = @(0); Runs = 1; Result = 0 }
        @{ Codes = @(1, 1, 0); Runs = 3; Result = 0 }
        @{ Codes = @(1, 1, 1, 1, 0); Runs = 4; Result = 1 }
    ) {
        $script:codes = [Collections.Generic.Queue[int]]::new([int[]]$Codes)
        $script:runs = 0

        $result = Invoke-WithRestarts { $script:runs++; $script:codes.Dequeue() } 4 0

        $result | Should -Be $Result
        $runs | Should -Be $Runs
    }

    # dotnet is replaced by a function, so the script runs up to the launch and starts nothing.
    It 'sends everything to the log in the stack folder with -Log' {
        $store = Join-Path $folder 'store'
        $fake = "function dotnet { `$global:LASTEXITCODE = 0; `"fake dotnet `$(`$args[0])`" }; "

        $output = Invoke-InShell "$fake . '$ToolDir/DevHub.Host.ps1'; Initialize-DevSecretsStore '$store'; & '$StartScript' -Store '$store' -Log; `"exit `$LASTEXITCODE`""

        $log = Get-Content -Raw (Join-Path $store 'stack' 'service' 'devhub.log')
        $log | Should -BeLike '*DevHub on http://127.0.0.1:47811*fake dotnet build*fake dotnet run*'
        $output | Should -BeLike '*exit 0*'
        $output | Should -Not -BeLike '*fake dotnet run*'
    }
}
