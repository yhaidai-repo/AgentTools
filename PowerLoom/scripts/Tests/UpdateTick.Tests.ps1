BeforeAll {
    $scripts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

    function Get-ScriptFunctions([string]$Path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)

        return $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) }
    }

    . (Join-Path $scripts 'Deployment.Apps.ps1')
    . (Join-Path $scripts 'Deployment.Maintenance.ps1')
    . (Join-Path $scripts 'Deployment.UpdateSchedule.ps1')
    . (Join-Path $scripts 'Deployment.UpdateWorker.ps1')
    . (Join-Path $scripts 'Install.Updater.ps1')

    foreach ($script in @('Update-PowerLoom.ps1', 'Register-UpdateTask.ps1')) {
        foreach ($function in Get-ScriptFunctions (Join-Path $scripts $script)) {
            . $function
        }
    }

    function New-TickState([int]$MinutesAgo) {
        return @{ lastCheck = [DateTime]::UtcNow.AddMinutes(-$MinutesAgo).Ticks }
    }

    function New-UpdaterTask([string]$Arguments) {
        return [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = $Arguments }) }
    }

    function Get-OwnTaskArguments([string]$Extra) {
        return "--headless `"pwsh.exe`" -NoProfile -File `"$(Join-Path $scripts 'Update-PowerLoom.ps1')`" $Extra"
    }
}

Describe 'A tick of the updater task' {
    BeforeEach {
        $script:LogFolder = Join-Path $TestDrive 'logs'
        $script:CheckStateFile = Join-Path $LogFolder 'update-check-state.json'
        $script:ReleaseCheckMinutes = 15
        $script:Api = 'http://127.0.0.1:5180'
        $script:EnvFile = Join-Path $TestDrive '.env'
        Remove-Item -Recurse -Force $LogFolder -ErrorAction SilentlyContinue
        Mock Get-ServiceTokenHeaders { @{} }
        Mock Start-UpdateWorker {}
        Mock Test-WorkerRunning { $false }
        Mock Test-UpdateScheduleStale { $false }
        Mock Write-Warning {}
    }
    It 'starts the worker on the next tick after a request, however recent the last release check' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'requested' } }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
    }
    It 'starts no release check before 15 minutes have passed, and asks the API only' {
        Save-CheckState (New-TickState 14)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 0
        Should -Invoke Invoke-RestMethod -Times 1 -Exactly -ParameterFilter { $Method -eq 'Get' -and $Uri -eq 'http://127.0.0.1:5180/api/update' }
    }
    It 'starts the release check after 15 minutes, and stamps it' {
        Save-CheckState (New-TickState 16)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
        Test-StampDue (Get-CheckState) 'lastCheck' | Should -BeFalse
    }
    It 'starts the release check at the first tick, when nothing was stamped' {
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
    }
    It 'logs an unreachable API once per 15 minutes, and checks only when due' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { throw 'connection refused' }

        Invoke-UpdateTick
        Invoke-UpdateTick
        Invoke-UpdateTick

        Should -Invoke Write-Warning -Times 1 -Exactly
        Should -Invoke Start-UpdateWorker -Times 0
    }
    It 'logs an unreachable API again after 15 minutes' {
        $state = New-TickState 1
        $state['unreachableLogged'] = [DateTime]::UtcNow.AddMinutes(-16).Ticks
        Save-CheckState $state
        Mock Invoke-RestMethod { throw 'connection refused' }

        Invoke-UpdateTick

        Should -Invoke Write-Warning -Times 1 -Exactly
    }
    It 'starts nothing and asks the API nothing while a worker runs, even with a request' {
        Mock Test-WorkerRunning { $true }
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'requested' } }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 0
        Should -Invoke Invoke-RestMethod -Times 0
    }
    It 'starts the worker for a task that differs from its definition, though no check is due' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }
        Mock Test-UpdateScheduleStale { $true }

        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
        Test-StampDue (Get-CheckState) 'taskRepair' | Should -BeFalse
    }
    It 'asks the scheduler at every tick while the task is current' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick
        Invoke-UpdateTick

        Should -Invoke Test-UpdateScheduleStale -Times 2 -Exactly
        Should -Invoke Start-UpdateWorker -Times 0
    }
    It 'doesn''t start a repair again within 15 minutes when registering failed' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }
        Mock Test-UpdateScheduleStale { $true }

        Invoke-UpdateTick
        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
        Should -Invoke Test-UpdateScheduleStale -Times 1 -Exactly
    }
    It 'keeps the 15-minute rhythm: the stamp is written before the worker starts' {
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick
        Invoke-UpdateTick

        Should -Invoke Start-UpdateWorker -Times 1 -Exactly
    }
}

Describe 'The updater task''s definition' {
    BeforeEach {
        $script:Branch = 'release'
        $script:MainBranch = 'main'
        $script:IntervalMinutes = 1
        $script:VerifySignatures = [switch]$true
        $script:Registered = $null
        $script:PowerLoomRoot = $TestDrive
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        Mock Register-ScheduledTask { $script:Registered = @{ Name = $TaskName; Action = $Action; Trigger = $Trigger; Settings = $Settings; Principal = $Principal } }
        Mock Write-Host {}
    }
    It 'repeats every minute, indefinitely, from a minute after registering' {
        Register-UpdateTask

        $repeating = @($Registered.Trigger)[0]
        $repeating.CimClass.CimClassName | Should -Be 'MSFT_TaskTimeTrigger'
        $repeating.Repetition.Interval | Should -Be 'PT1M'
        $repeating.Repetition.Duration | Should -BeNullOrEmpty
        $repeating.Repetition.StopAtDurationEnd | Should -BeFalse
    }
    It 'starts at the sign-in of the user it runs as' {
        Register-UpdateTask

        $logon = @($Registered.Trigger)[1]
        $logon.CimClass.CimClassName | Should -Be 'MSFT_TaskLogonTrigger'
        $logon.UserId | Should -Be ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
        $Registered.Principal.UserId | Should -Be ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
        "$($Registered.Principal.LogonType)" | Should -Be 'Interactive'
    }
    It 'gives a tick five minutes, one at a time, and starts a missed one when the PC wakes' {
        Register-UpdateTask

        "$($Registered.Settings.MultipleInstances)" | Should -Be 'IgnoreNew'
        $Registered.Settings.ExecutionTimeLimit | Should -Be 'PT5M'
        $Registered.Settings.StartWhenAvailable | Should -BeTrue
        $Registered.Settings.DisallowStartIfOnBatteries | Should -BeFalse
        $Registered.Settings.StopIfGoingOnBatteries | Should -BeFalse
    }
    It 'runs this checkout''s updater without a window, with the branch and the signature check' {
        Register-UpdateTask

        $Registered.Action.Execute | Should -Be 'conhost.exe'
        $Registered.Action.Arguments | Should -BeLike "--headless *-File `"$(Join-Path $scripts 'Update-PowerLoom.ps1')`" -Branch release -MainBranch main -VerifySignatures"
    }
    It 'keeps what it was registered with, at the current version' {
        $script:IntervalMinutes = 5

        Register-UpdateTask

        $state = Read-UpdateTaskState
        $state.version | Should -Be $UpdateTaskVersion
        $state.branch | Should -Be 'release'
        $state.mainBranch | Should -Be 'main'
        $state.intervalMinutes | Should -Be 5
        $state.verifySignatures | Should -BeTrue
    }
    It 'forgets it when the task is removed' {
        Register-UpdateTask
        Mock Get-ScheduledTask { $null }
        Mock Clear-RecordedLease {}

        Remove-UpdateTask

        Test-Path -LiteralPath $UpdateTaskStateFile | Should -BeFalse
    }
}

Describe 'Which updater task is stale' {
    BeforeEach {
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        $script:Branch = 'release'
        $script:MainBranch = 'main'
        $script:IntervalMinutes = 1
        $script:VerifySignatures = [switch]$false
        $script:PowerLoomRoot = $TestDrive
        Mock Register-ScheduledTask { $script:Registered = [pscustomobject]@{ Actions = @($Action); Triggers = @($Trigger); Settings = $Settings } }
        Mock Write-Host {}
        Register-UpdateTask
        $script:task = $Registered
        Mock Get-ScheduledTask { $script:task }
    }
    It 'sees the task as Register-UpdateTask.ps1 registers it as current' {
        Test-UpdateScheduleStale | Should -BeFalse
    }
    It 'sees this checkout''s task without a state file as stale (registered before the logon trigger)' {
        Remove-UpdateTaskState

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'sees this checkout''s task of an older version as stale' {
        Write-FileAtomically $UpdateTaskStateFile (@{ version = $UpdateTaskVersion - 1; intervalMinutes = 1 } | ConvertTo-Json)

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'sees a task without the logon trigger as stale' {
        $task.Triggers = @($task.Triggers[0])

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'sees a repetition that ends as stale' {
        $task.Triggers[0].Repetition.Duration = 'P1D'

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'sees a repetition at another interval than it was registered with as stale' {
        Write-FileAtomically $UpdateTaskStateFile (@{ version = $UpdateTaskVersion; intervalMinutes = 5 } | ConvertTo-Json)

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'sees the old six-hour limit as stale' {
        $task.Settings.ExecutionTimeLimit = 'PT6H'

        Test-UpdateScheduleStale | Should -BeTrue
    }
    It 'leaves no task, and another checkout''s task, alone' -ForEach @(
        @{ Task = $null }
        @{ Task = 'D:/other/PowerLoom/scripts/Update-PowerLoom.ps1' }
    ) {
        Remove-UpdateTaskState
        $found = if ($Task) { New-UpdaterTask "--headless `"pwsh.exe`" -File `"$Task`" -Branch release" }
        Mock Get-ScheduledTask { $found }

        Test-UpdateScheduleStale | Should -BeFalse
    }
}

Describe 'Registering the updater task again' {
    BeforeEach {
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        $RegisterTaskScript = Join-Path $TestDrive 'Register.ps1'
        Set-Content $RegisterTaskScript 'param($Branch, $MainBranch, [int]$IntervalMinutes, [switch]$VerifySignatures) $global:ranWith = "$Branch $MainBranch $IntervalMinutes $VerifySignatures"'
        $global:ranWith = $null
        Mock Write-Warning {}
    }
    It 'uses the values the task was registered with' {
        Write-FileAtomically $UpdateTaskStateFile (@{ version = 2; branch = 'release'; mainBranch = 'trunk'; intervalMinutes = 5; verifySignatures = $true } | ConvertTo-Json)
        Mock Get-ScheduledTask { New-UpdaterTask (Get-OwnTaskArguments '-Branch other') }

        Update-UpdateTaskRegistration

        $global:ranWith | Should -Be 'release trunk 5 True'
    }
    It 'reads a task from before the state file from its action, at the one-minute tick' {
        Mock Get-ScheduledTask { New-UpdaterTask (Get-OwnTaskArguments '-Branch release -MainBranch main -VerifySignatures') }

        Update-UpdateTaskRegistration

        $global:ranWith | Should -Be 'release main 1 True'
    }
    It 'reads no signature check an action doesn''t have' {
        Mock Get-ScheduledTask { New-UpdaterTask (Get-OwnTaskArguments '-Branch release -MainBranch main') }

        Update-UpdateTaskRegistration

        $global:ranWith | Should -Be 'release main 1 False'
    }
    It 'leaves another checkout''s task and a missing task alone' -ForEach @(
        @{ Task = $null }
        @{ Task = 'D:/other/PowerLoom/scripts/Update-PowerLoom.ps1' }
    ) {
        $found = if ($Task) { New-UpdaterTask "--headless `"pwsh.exe`" -File `"$Task`" -Branch release" }
        Mock Get-ScheduledTask { $found }

        Update-UpdateTaskRegistration

        $global:ranWith | Should -BeNullOrEmpty
    }
    It 'warns and keeps the old registration when registering fails' {
        Set-Content $RegisterTaskScript 'throw "access denied"'
        Mock Get-ScheduledTask { New-UpdaterTask (Get-OwnTaskArguments '-Branch release') }

        { Update-UpdateTaskRegistration } | Should -Not -Throw

        Should -Invoke Write-Warning -Times 1 -Exactly -ParameterFilter { $Message -like '*access denied*' }
    }
    It 'registers again before a check only when the task is stale' -ForEach @(
        @{ Stale = $true; Times = 1 }
        @{ Stale = $false; Times = 0 }
    ) {
        Mock Test-UpdateScheduleStale { $Stale }
        Mock Update-UpdateTaskRegistration {}

        Sync-UpdateSchedule

        Should -Invoke Update-UpdateTaskRegistration -Times $Times -Exactly
    }
}

Describe 'An install run again' {
    BeforeEach {
        $script:SkipUpdateTask = $false
        Mock Get-UpdaterTaskScript { (Join-Path $scripts 'Update-PowerLoom.ps1') }
        Mock Add-UpdaterTask {}
        Mock Update-UpdateTaskRegistration {}
        Mock Write-Host {}
    }
    It 'registers this checkout''s stale task again with its own values' {
        Mock Test-UpdateScheduleStale { $true }

        Register-Updater

        Should -Invoke Update-UpdateTaskRegistration -Times 1 -Exactly
        Should -Invoke Add-UpdaterTask -Times 0
    }
    It 'keeps this checkout''s current task' {
        Mock Test-UpdateScheduleStale { $false }

        Register-Updater

        Should -Invoke Update-UpdateTaskRegistration -Times 0
        Should -Invoke Add-UpdaterTask -Times 0
    }
    It 'registers a missing task' {
        Mock Get-UpdaterTaskScript { '' }

        Register-Updater

        Should -Invoke Add-UpdaterTask -Times 1 -Exactly
    }
}
