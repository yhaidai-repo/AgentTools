# How often the "PowerLoom Updater" task ticks (user decision 2026-12-01): every minute, so an Update click starts within
# about a minute. A tick only asks the API whether an update was requested; the release check (git fetch) still runs every
# 15 minutes (Update-PowerLoom.ps1). Loaded by Update-PowerLoom.ps1, Register-UpdateTask.ps1 and install.ps1.

$UpdateTickMinutes = 1
$ReleaseCheckMinutes = 15

# Null without a task.
function Get-UpdateTaskIntervalMinutes {
    $task = Get-ScheduledTask -TaskName "PowerLoom Updater" -ErrorAction SilentlyContinue

    if (-not $task) {
        return $null
    }

    $interval = @($task.Triggers)[0].Repetition.Interval

    if (-not $interval) {
        return 0
    }

    return [int][Xml.XmlConvert]::ToTimeSpan($interval).TotalMinutes
}

# An existing task that ticks at another interval (a 15-minute one from before this decision); no task is not stale.
function Test-UpdateScheduleStale {
    $minutes = Get-UpdateTaskIntervalMinutes

    return $null -ne $minutes -and $minutes -ne $UpdateTickMinutes
}
