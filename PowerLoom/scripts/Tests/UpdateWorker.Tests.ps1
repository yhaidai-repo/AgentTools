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
    . (Join-Path $scripts 'Deployment.UpdateChoices.ps1')

    foreach ($function in Get-ScriptFunctions (Join-Path $scripts 'Update-PowerLoom.ps1')) {
        . $function
    }

    function Get-ProcessStartTicks([int]$ProcessId) {
        return (Get-Process -Id $ProcessId).StartTime.ToUniversalTime().Ticks
    }

    function Set-TestLock([hashtable]$Lock) {
        Write-FileAtomically $UpdateLockFile ($Lock | ConvertTo-Json)
    }
}

Describe 'The worker lock a tick reads' {
    BeforeEach {
        $UpdateLockFile = Join-Path $TestDrive 'logs/update-lock.json'
        Remove-Item -LiteralPath $UpdateLockFile -ErrorAction SilentlyContinue
        Mock Stop-Process {}
        Mock Write-Host {}
        Mock Write-Warning {}
    }
    It 'lets the tick go on when there is no lock' {
        Test-WorkerRunning | Should -BeFalse
    }
    It 'stops the tick while the worker it names runs, and says so' {
        Set-TestLock @{ pid = $PID; started = (Get-ProcessStartTicks $PID) }

        Test-WorkerRunning | Should -BeTrue

        Test-Path -LiteralPath $UpdateLockFile | Should -BeTrue
        Should -Invoke Write-Host -Times 1 -Exactly -ParameterFilter { "$Object" -like "*process $PID*" }
    }
    It 'clears a lock whose process is gone' -ForEach @(
        @{ Case = 'no such process'; Lock = @{ pid = 999999; started = 1 } }
        @{ Case = 'its id reused by another process'; Lock = @{ pid = $PID; started = 1 } }
    ) {
        Set-TestLock $Lock

        Test-WorkerRunning | Should -BeFalse

        Test-Path -LiteralPath $UpdateLockFile | Should -BeFalse
        Should -Invoke Stop-Process -Times 0
    }
    It 'stops a worker that has run past its time limit, and clears its lock' {
        Set-TestLock @{ pid = 4242; started = [DateTime]::UtcNow.AddHours(-7).Ticks }
        Mock Test-ProcessAlive { $true }

        Test-WorkerRunning | Should -BeFalse

        Should -Invoke Stop-Process -Times 1 -Exactly -ParameterFilter { $Id -eq 4242 }
        Test-Path -LiteralPath $UpdateLockFile | Should -BeFalse
    }
    It 'clears a lock it can''t read' {
        New-Item -ItemType Directory -Force (Split-Path -Parent $UpdateLockFile) | Out-Null
        Set-Content -LiteralPath $UpdateLockFile -Value '{ not json'

        Test-WorkerRunning | Should -BeFalse

        Test-Path -LiteralPath $UpdateLockFile | Should -BeFalse
    }
}

Describe 'Starting the worker' {
    BeforeEach {
        $UpdateLockFile = Join-Path $TestDrive 'logs/update-lock.json'
        Remove-Item -LiteralPath $UpdateLockFile -ErrorAction SilentlyContinue
        $script:Branch = 'release'
        $script:MainBranch = 'main'
        $script:WaitMinutes = 240
        $script:VerifySignatures = [switch]$true
        Mock Start-Process { Get-Process -Id $PID }
    }
    It 'runs the updater with -Worker and the tick''s values, without a window' {
        Start-UpdateWorker

        Should -Invoke Start-Process -Times 1 -Exactly -ParameterFilter {
            $FilePath -eq 'conhost.exe' -and
            $ArgumentList -like "--headless *-File `"$(Join-Path $scripts 'Update-PowerLoom.ps1')`" -Branch release -MainBranch main -VerifySignatures -WaitMinutes 240 -Worker" -and
            $PassThru
        }
    }
    It 'writes the lock for the process it started before the tick ends' {
        Start-UpdateWorker

        $lock = Read-UpdateLock
        $lock.pid | Should -Be $PID
        $lock.started | Should -Be (Get-ProcessStartTicks $PID)
    }
}

Describe 'The worker''s run' {
    BeforeEach {
        $UpdateLockFile = Join-Path $TestDrive 'logs/update-lock.json'
        Remove-Item -LiteralPath $UpdateLockFile -ErrorAction SilentlyContinue
        Mock Sync-UpdateSchedule {}
    }
    It 'registers a task of an older registration again before the check, holding the lock' {
        $script:order = [Collections.Generic.List[string]]::new()
        Mock Sync-UpdateSchedule { $script:order.Add("sync $((Read-UpdateLock).pid)") }
        Mock Invoke-UpdateCheck { $script:order.Add('check') }

        Invoke-UpdateWorker

        $order | Should -Be @("sync $PID", 'check')
    }
    It 'holds its own lock while it checks, and removes it after' {
        $script:lockDuringCheck = $null
        Mock Invoke-UpdateCheck { $script:lockDuringCheck = Read-UpdateLock }

        Invoke-UpdateWorker

        $lockDuringCheck.pid | Should -Be $PID
        Test-Path -LiteralPath $UpdateLockFile | Should -BeFalse
    }
    It 'removes its lock when the check fails' {
        Mock Invoke-UpdateCheck { throw 'offline' }

        { Invoke-UpdateWorker } | Should -Throw

        Test-Path -LiteralPath $UpdateLockFile | Should -BeFalse
    }
    It 'leaves a lock that names another process' {
        Mock Invoke-UpdateCheck { Set-TestLock @{ pid = 4242; started = 1 } }

        Invoke-UpdateWorker

        (Read-UpdateLock).pid | Should -Be 4242
    }
}

Describe 'The task''s registration after an update' {
    BeforeEach {
        $check = @{ latestCommit = 'b' * 40; currentCommit = 'a' * 40 }
        Mock Get-UnsafeMigrations { @() }
        Mock Send-Report {}
        Mock Start-Update {}
        Mock Stop-Update {}
        Mock Remove-PendingUpdate {}
        Mock Remove-SavedImages {}
        Mock Save-OfferedNewChoices {}
        Mock Send-Progress {}
        Mock Send-FinalCheck {}
        Mock Write-ReplacedEdits {}
        Mock Update-UpdateTaskRegistration {}
        Mock Write-Host {}
    }
    It 'registers the task again once the update worked, after its final report' {
        $script:order = [Collections.Generic.List[string]]::new()
        Mock Send-Progress { $script:order.Add("progress $phase") }
        Mock Update-UpdateTaskRegistration { $script:order.Add('register') }

        Invoke-Update $check

        $order | Should -Be @('progress idle', 'register')
    }
    It 'leaves the task as it is when the update failed' {
        Mock Start-Update { throw 'build failed' }

        Invoke-Update $check

        Should -Invoke Stop-Update -Times 1 -Exactly
        Should -Invoke Update-UpdateTaskRegistration -Times 0
    }
}
