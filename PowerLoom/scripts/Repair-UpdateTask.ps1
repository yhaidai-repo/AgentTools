# Registers the "PowerLoom Updater" task of this checkout again, with the values it was registered with (branch, interval,
# signature check: logs/update-task.json, or the task's own action), by this checkout's Register-UpdateTask.ps1.
# deploy-web.ps1 starts it at the end of an update with -AfterProcessId/-AfterProcessStarted: it first waits for that
# updater to exit, so the task run that finishes the update is never touched, and registers only a task that is still stale
# then (the updater's ticks may have done it meanwhile). By hand, without them, it registers the task again at once; a PC
# without the task needs Register-UpdateTask.ps1 instead.
#
#   pwsh scripts/Repair-UpdateTask.ps1
param(
    [long]$AfterProcessId = 0,
    [long]$AfterProcessStarted = 0
)

$ErrorActionPreference = "Stop"

# An updater past its recreation only reports and checks once more; one still alive after this has hung, and the ticks
# register the task once it is gone.
$ExitWaitLimit = New-TimeSpan -Minutes 60
$ExitPollSeconds = 5

. "$PSScriptRoot/Deployment.Apps.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"
. "$PSScriptRoot/Deployment.UpdateSchedule.ps1"

# True once the process is gone, false when it still runs after the limit.
function Wait-ProcessExit([long]$ProcessId, [long]$Started) {
    $deadline = [DateTime]::UtcNow + $ExitWaitLimit

    while ((Test-ProcessAlive $ProcessId $Started) -and [DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Seconds $ExitPollSeconds
    }

    return -not (Test-ProcessAlive $ProcessId $Started)
}

function Invoke-AfterUpdaterExit {
    if (-not (Wait-ProcessExit $AfterProcessId $AfterProcessStarted)) {
        Write-Warning "The updater (process $AfterProcessId) still runs after $($ExitWaitLimit.TotalMinutes) minutes: its next ticks register the task."

        return
    }

    Sync-UpdateSchedule
}

function Invoke-ByHand {
    if (-not (Test-OwnUpdateTask)) {
        Write-Warning "This checkout has no $UpdateTaskName task: run pwsh scripts/Register-UpdateTask.ps1 (with -VerifySignatures if it used it)."

        return
    }

    Update-UpdateTaskRegistration
}

function Invoke-UpdateTaskRepair {
    if ($AfterProcessId -gt 0) {
        Invoke-AfterUpdaterExit

        return
    }

    Invoke-ByHand
}

Invoke-UpdateTaskRepair
