BeforeAll {
    $scripts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

    function Get-ScriptFunctions([string]$Path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)

        return $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) }
    }

    . (Join-Path $scripts 'Deployment.Apps.ps1')
    . (Join-Path $scripts 'Deployment.Maintenance.ps1')
    . (Join-Path $scripts 'Deployment.UpdateSchedule.ps1')

    foreach ($script in @('deploy-web.ps1', 'Repair-UpdateTask.ps1')) {
        foreach ($function in Get-ScriptFunctions (Join-Path $scripts $script)) {
            . $function
        }
    }

    # The task an updater from before this release registered: the one-minute tick of 2026-12-01, no logon trigger, the
    # six-hour limit, no state file.
    function New-OldUpdaterTask([string]$Extra) {
        $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"pwsh.exe`" -NoProfile -File `"$(Join-Path $scripts 'Update-PowerLoom.ps1')`" $Extra"
        $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
        $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 6)

        return [pscustomobject]@{ Actions = @($action); Triggers = @($trigger); Settings = $settings }
    }

    function Get-ProcessStartTicks([int]$ProcessId) {
        return (Get-Process -Id $ProcessId).StartTime.ToUniversalTime().Ticks
    }
}

Describe 'The recreation at the end of an update starts the task''s new registration' {
    BeforeEach {
        $script:RollbackOnFailure = [switch]$true
        $script:BuildOnly = [switch]$false
        $script:ComposeArgs = @()
        Mock Start-UpdateTaskRepair {}
    }
    It 'starts it for the updater''s recreation' {
        Request-UpdateTaskRepair

        Should -Invoke Start-UpdateTaskRepair -Times 1 -Exactly
    }
    It 'starts nothing for <Case>' -ForEach @(
        @{ Case = 'the update''s build step'; BuildOnly = $true; Rollback = $true; Compose = @() }
        @{ Case = 'a deployment by hand'; BuildOnly = $false; Rollback = $false; Compose = @() }
        @{ Case = 'another stack'; BuildOnly = $false; Rollback = $true; Compose = @('-p', 'powerloom-flowdev') }
    ) {
        $script:BuildOnly = [switch]$BuildOnly
        $script:RollbackOnFailure = [switch]$Rollback
        $script:ComposeArgs = $Compose

        Request-UpdateTaskRepair

        Should -Invoke Start-UpdateTaskRepair -Times 0
    }
    It 'is the last thing deploy-web.ps1 does, after the deployment itself' {
        $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $scripts 'deploy-web.ps1'), [ref]$null, [ref]$null)
        $last = $ast.EndBlock.Statements[-1].Extent.Text.Trim()

        $last | Should -Be 'Request-UpdateTaskRepair'
    }
}

Describe 'Starting the repair from inside the updater' {
    BeforeEach {
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        Mock Start-Process {}
        Mock Write-Host {}
        Mock Write-Warning {}
    }
    It 'starts Repair-UpdateTask.ps1 without a window, waiting for this updater, when the old task is stale' {
        Mock Get-ScheduledTask { New-OldUpdaterTask '-Branch release -MainBranch main' }

        Start-UpdateTaskRepair

        Should -Invoke Start-Process -Times 1 -Exactly -ParameterFilter {
            $FilePath -eq 'conhost.exe' -and
            "$ArgumentList" -like "--headless *-File `"$(Join-Path $scripts 'Repair-UpdateTask.ps1')`" -AfterProcessId $PID -AfterProcessStarted $(Get-ProcessStartTicks $PID)"
        }
    }
    It 'starts nothing when the task is current or another checkout''s' -ForEach @(
        @{ Case = 'no task'; Task = $null }
        @{ Case = 'another checkout'; Task = [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = '-File "D:/other/scripts/Update-PowerLoom.ps1"' }) } }
    ) {
        Mock Get-ScheduledTask { $Task }

        Start-UpdateTaskRepair

        Should -Invoke Start-Process -Times 0
    }
    It 'never fails the deployment: a repair that can''t start is a warning' {
        Mock Get-ScheduledTask { New-OldUpdaterTask '-Branch release' }
        Mock Start-Process { throw 'no conhost' }

        { Start-UpdateTaskRepair } | Should -Not -Throw

        Should -Invoke Write-Warning -Times 1 -Exactly
    }
}

Describe 'The repair once the updater has exited' {
    BeforeEach {
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        $RegisterTaskScript = Join-Path $TestDrive 'Register.ps1'
        Set-Content $RegisterTaskScript 'param($Branch, $MainBranch, [int]$IntervalMinutes, [switch]$VerifySignatures) $global:ranWith = "$Branch $MainBranch $IntervalMinutes $VerifySignatures"'
        $global:ranWith = $null
        $ExitWaitLimit = New-TimeSpan -Seconds 0
        $ExitPollSeconds = 0
        Mock Write-Warning {}
    }
    It 'registers the old task again with the branch and signature check of its action, at the one-minute tick' {
        $script:AfterProcessId = 999999
        $script:AfterProcessStarted = 1
        Mock Get-ScheduledTask { New-OldUpdaterTask '-Branch release -MainBranch main -VerifySignatures' }

        Invoke-UpdateTaskRepair

        $global:ranWith | Should -Be 'release main 1 True'
    }
    It 'registers nothing while the updater still runs, and leaves it to the ticks' {
        $script:AfterProcessId = $PID
        $script:AfterProcessStarted = Get-ProcessStartTicks $PID
        Mock Get-ScheduledTask { New-OldUpdaterTask '-Branch release' }

        Invoke-UpdateTaskRepair

        $global:ranWith | Should -BeNullOrEmpty
        Should -Invoke Write-Warning -Times 1 -Exactly -ParameterFilter { $Message -like "*process $PID*" }
    }
    It 'registers nothing when the ticks already registered the task meanwhile' {
        $script:AfterProcessId = 999999
        $script:AfterProcessStarted = 1
        Mock Test-UpdateScheduleStale { $false }

        Invoke-UpdateTaskRepair

        $global:ranWith | Should -BeNullOrEmpty
    }
    It 'waits for the updater to exit' {
        $script:polls = 0
        $ExitWaitLimit = New-TimeSpan -Minutes 1
        Mock Test-ProcessAlive { $script:polls++ -lt 3 }
        Mock Start-Sleep {}

        Wait-ProcessExit 4242 1 | Should -BeTrue

        Should -Invoke Start-Sleep -Times 3 -Exactly
    }
}

Describe 'The repair by hand' {
    BeforeEach {
        $UpdateTaskStateFile = Join-Path $TestDrive 'logs/update-task.json'
        Remove-Item -LiteralPath $UpdateTaskStateFile -ErrorAction SilentlyContinue
        $script:AfterProcessId = 0
        Mock Update-UpdateTaskRegistration {}
        Mock Write-Warning {}
    }
    It 'registers this checkout''s task again at once, current or not' {
        Mock Get-ScheduledTask { New-OldUpdaterTask '-Branch release' }

        Invoke-UpdateTaskRepair

        Should -Invoke Update-UpdateTaskRegistration -Times 1 -Exactly
    }
    It 'names Register-UpdateTask.ps1 when this checkout has no task' {
        Mock Get-ScheduledTask { $null }

        Invoke-UpdateTaskRepair

        Should -Invoke Update-UpdateTaskRegistration -Times 0
        Should -Invoke Write-Warning -Times 1 -Exactly -ParameterFilter { $Message -like '*Register-UpdateTask.ps1*' }
    }
}
