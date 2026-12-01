BeforeAll {
    $scripts = Join-Path $PSScriptRoot '..'

    function Get-ScriptFunctions([string]$Path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)

        return $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) }
    }

    . (Join-Path $scripts 'Deployment.Apps.ps1')
    . (Join-Path $scripts 'Deployment.UpdateSchedule.ps1')
    . (Join-Path $scripts 'Install.Updater.ps1')

    foreach ($script in @('Update-PowerLoom.ps1', 'Register-UpdateTask.ps1')) {
        foreach ($function in Get-ScriptFunctions (Join-Path $scripts $script)) {
            . $function
        }
    }

    function New-TickState([int]$MinutesAgo) {
        return @{ lastCheck = [DateTime]::UtcNow.AddMinutes(-$MinutesAgo).Ticks }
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
        Mock Invoke-UpdateCheck {}
        Mock Sync-UpdateSchedule {}
        Mock Write-Warning {}
    }
    It 'picks up a request on the next tick, however recent the last release check' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'requested' } }

        Invoke-UpdateTick

        Should -Invoke Invoke-UpdateCheck -Times 1 -Exactly
    }
    It 'does no release check before 15 minutes have passed, and asks the API only' {
        Save-CheckState (New-TickState 14)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Invoke-UpdateCheck -Times 0
        Should -Invoke Invoke-RestMethod -Times 1 -Exactly -ParameterFilter { $Method -eq 'Get' -and $Uri -eq 'http://127.0.0.1:5180/api/update' }
    }
    It 'does the release check after 15 minutes, and stamps it' {
        Save-CheckState (New-TickState 16)
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Invoke-UpdateCheck -Times 1 -Exactly
        Test-StampDue (Get-CheckState) 'lastCheck' | Should -BeFalse
    }
    It 'does the release check at the first tick, when nothing was stamped' {
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }

        Invoke-UpdateTick

        Should -Invoke Invoke-UpdateCheck -Times 1 -Exactly
    }
    It 'logs an unreachable API once per 15 minutes, and checks only when due' {
        Save-CheckState (New-TickState 1)
        Mock Invoke-RestMethod { throw 'connection refused' }

        Invoke-UpdateTick
        Invoke-UpdateTick
        Invoke-UpdateTick

        Should -Invoke Write-Warning -Times 1 -Exactly
        Should -Invoke Invoke-UpdateCheck -Times 0
    }
    It 'logs an unreachable API again after 15 minutes' {
        $state = New-TickState 1
        $state['unreachableLogged'] = [DateTime]::UtcNow.AddMinutes(-16).Ticks
        Save-CheckState $state
        Mock Invoke-RestMethod { throw 'connection refused' }

        Invoke-UpdateTick

        Should -Invoke Write-Warning -Times 1 -Exactly
    }
    It 'keeps the 15-minute rhythm when the check fails, instead of retrying every minute' {
        Mock Invoke-RestMethod { [pscustomobject]@{ phase = 'idle' } }
        Mock Invoke-UpdateCheck { throw 'offline' }

        { Invoke-UpdateTick } | Should -Throw
        Invoke-UpdateTick

        Should -Invoke Invoke-UpdateCheck -Times 1 -Exactly
    }
}

Describe 'The updater task''s schedule' {
    BeforeEach {
        $script:TaskName = 'PowerLoom Updater'
        $script:Branch = 'release'
        $script:MainBranch = 'main'
        $script:IntervalMinutes = 1
        $script:VerifySignatures = [switch]$false
        $script:Registered = $null
        $script:UpdateScript = Join-Path $TestDrive 'Update-PowerLoom.ps1'
        $script:PowerLoomRoot = $TestDrive
        $script:ExecutionLimit = New-TimeSpan -Hours 6
        Mock Register-ScheduledTask { $script:Registered = @{ Trigger = $Trigger; Settings = $Settings } }
        Mock Write-Host {}
    }
    It 're-registers with a trigger that repeats every minute' {
        Register-UpdateTask

        $Registered.Trigger.Repetition.Interval | Should -Be 'PT1M'
    }
    It 'keeps a running update from being started twice (IgnoreNew)' {
        Register-UpdateTask

        "$($Registered.Settings.MultipleInstances)" | Should -Be 'IgnoreNew'
        $Registered.Settings.ExecutionTimeLimit | Should -Be 'PT6H'
    }
    It 'sees a 15-minute task as stale, a one-minute task and no task as current' -ForEach @(
        @{ Interval = 'PT15M'; Stale = $true }
        @{ Interval = 'PT1M'; Stale = $false }
        @{ Interval = $null; Stale = $false }
    ) {
        $task = if ($Interval) { [pscustomobject]@{ Triggers = @([pscustomobject]@{ Repetition = [pscustomobject]@{ Interval = $Interval } }) } }
        Mock Get-ScheduledTask { $task }

        Test-UpdateScheduleStale | Should -Be $Stale
    }
}

Describe 'Registering the one-minute schedule on an existing install' {
    BeforeEach {
        $script:Branch = 'release'
        $script:MainBranch = 'main'
        $script:VerifySignatures = [switch]$true
        Mock Write-Warning {}
    }
    It 'runs the registration with this run''s settings when the task is stale' {
        Mock Test-UpdateScheduleStale { $true }
        $script:RegisterScript = Join-Path $TestDrive 'Register.ps1'
        Set-Content $RegisterScript 'param($Branch, $MainBranch, [switch]$VerifySignatures) $global:ranWith = "$Branch $MainBranch $VerifySignatures"'

        Sync-UpdateSchedule

        $global:ranWith | Should -Be 'release main True'
    }
    It 'leaves a current task alone' {
        Mock Test-UpdateScheduleStale { $false }

        Sync-UpdateSchedule

        Should -Invoke Write-Warning -Times 0
    }
}

Describe 'An install run again' {
    BeforeEach {
        $script:SkipUpdateTask = $false
        Mock Get-UpdaterTaskScript { (Join-Path $scripts 'Update-PowerLoom.ps1') }
        Mock Add-UpdaterTask {}
        Mock Write-Host {}
    }
    It 're-registers this checkout''s task when it still ticks every 15 minutes' {
        Mock Test-UpdateScheduleStale { $true }

        Register-Updater

        Should -Invoke Add-UpdaterTask -Times 1 -Exactly
    }
    It 'keeps this checkout''s task once it ticks every minute' {
        Mock Test-UpdateScheduleStale { $false }

        Register-Updater

        Should -Invoke Add-UpdaterTask -Times 0
    }
}
