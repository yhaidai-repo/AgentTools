# The updater's tick and its worker (user requirement 2026-12-02: the updater task never stays blocked). A tick of the
# scheduled task stays short: when an update was requested or the release check is due, it starts Update-PowerLoom.ps1
# -Worker as a process of its own and ends. The worker does the check and the update and holds logs/update-lock.json
# while it runs (pid and start time, like logs/deployment-lease.json), so there is one check or update at a time, which the
# API relies on (UpdateCoordinator: no check is reported while an update runs). A tick that finds a live worker starts
# nothing; a lock whose process is gone is cleared. Loaded by Update-PowerLoom.ps1, whose parameters ($Branch, $MainBranch,
# $WaitMinutes, $VerifySignatures) these functions read; needs Deployment.Maintenance.ps1 and Deployment.UpdateSchedule.ps1.

$UpdateLockFile = Join-Path (Split-Path -Parent $PSScriptRoot) "logs/update-lock.json"
# The longest a worker may run: an update waits up to four hours for agent runs, then builds and recreates the containers.
# A worker still alive after it is hung and is stopped, as the task's own time limit stopped an update before the split.
$WorkerTimeLimit = New-TimeSpan -Hours 6

# The process a lock names: the tick writes the worker it started, and the worker writes itself once it runs.
function Save-UpdateLock([Diagnostics.Process]$Process) {
    $record = @{ pid = $Process.Id; started = $Process.StartTime.ToUniversalTime().Ticks }

    Write-FileAtomically $UpdateLockFile ($record | ConvertTo-Json)
}

# Null when there is none; an unreadable one is cleared, since no worker can be told from it.
function Read-UpdateLock {
    if (-not (Test-Path -LiteralPath $UpdateLockFile)) {
        return $null
    }

    try {
        return Get-Content -Raw -LiteralPath $UpdateLockFile | ConvertFrom-Json -AsHashtable
    }
    catch {
        Remove-UpdateLock

        return $null
    }
}

function Remove-UpdateLock {
    Remove-Item -LiteralPath $UpdateLockFile -Force -ErrorAction SilentlyContinue
}

# Only the worker's own lock: one a tick wrote for a newer worker stays.
function Remove-OwnUpdateLock {
    $lock = Read-UpdateLock

    if ($lock -and [long]$lock.pid -eq $PID) {
        Remove-UpdateLock
    }
}

function Test-WorkerOverdue([hashtable]$Lock) {
    $age = [TimeSpan]::FromTicks([DateTime]::UtcNow.Ticks - [long]$Lock.started)

    return $age -ge $WorkerTimeLimit
}

# "live", "hung" (alive past the time limit) or "gone".
function Get-WorkerState([hashtable]$Lock) {
    if (-not (Test-ProcessAlive $Lock.pid $Lock.started)) {
        return "gone"
    }

    return (Test-WorkerOverdue $Lock) ? "hung" : "live"
}

# True while a worker runs; a hung one is stopped and a gone one's lock cleared, so the tick may start a new one, whose
# check undoes an update the old one left half done (Resume-CutOffUpdate).
function Test-WorkerRunning {
    $lock = Read-UpdateLock

    if (-not $lock) {
        return $false
    }

    $state = Get-WorkerState $lock

    if ($state -eq "live") {
        Write-Host "A release check or update is running (process $($lock.pid)); this tick starts nothing."

        return $true
    }

    if ($state -eq "hung") {
        Stop-HungWorker $lock
    }

    Remove-UpdateLock

    return $false
}

function Stop-HungWorker([hashtable]$Lock) {
    Write-Warning "The updater's worker (process $($Lock.pid)) has run for over $($WorkerTimeLimit.TotalHours) hours: stopped."
    Stop-Process -Id $Lock.pid -Force -ErrorAction SilentlyContinue
}

# The worker runs the task's own command line (conhost --headless, no window) with -Worker; the lock is written before the
# tick ends, so the next tick sees it even while the worker is still starting.
function Start-UpdateWorker {
    $pwsh = (Get-Process -Id $PID).Path
    $arguments = (Get-UpdaterArguments $pwsh $Branch $MainBranch $VerifySignatures) + " -WaitMinutes $WaitMinutes -Worker"
    $worker = Start-Process -FilePath "conhost.exe" -ArgumentList $arguments -WorkingDirectory (Split-Path -Parent $PSScriptRoot) -WindowStyle Hidden -PassThru

    Save-UpdateLock $worker
}

# The worker's whole run: the check, and the update when one was requested. A task that differs from
# Register-UpdateTask.ps1's definition is registered again first, here rather than in the tick, so no tick rewrites the
# task it runs under.
function Invoke-UpdateWorker {
    Save-UpdateLock (Get-Process -Id $PID)

    try {
        Sync-UpdateSchedule
        Invoke-UpdateCheck
    }
    finally {
        Remove-OwnUpdateLock
    }
}
