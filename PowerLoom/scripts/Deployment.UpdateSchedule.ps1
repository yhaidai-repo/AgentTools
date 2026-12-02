# How often the "PowerLoom Updater" task ticks (user decision 2026-12-01): every minute, so an Update click starts within
# about a minute. A tick only asks the API whether an update was requested; the release check (git fetch) still runs every
# 15 minutes (Update-PowerLoom.ps1). Loaded by Update-PowerLoom.ps1, Register-UpdateTask.ps1, Repair-UpdateTask.ps1,
# deploy-web.ps1 and install.ps1.

$UpdateTickMinutes = 1
$ReleaseCheckMinutes = 15
$UpdateTaskName = "PowerLoom Updater"
# A tick only asks the API and starts the check or update as a process of its own (Deployment.UpdateWorker.ps1), so a tick
# that hangs (an API that never answers) is stopped long before it holds up the ticks after it.
$UpdateTickTimeLimit = New-TimeSpan -Minutes 5
# Raised whenever Register-UpdateTask.ps1 registers the task differently, so a task registered by an older one is registered
# again even where its definition still looks current. 2: the logon trigger, the indefinite repetition and the short tick
# limit (user requirement 2026-12-02: the updater task autostarts).
$UpdateTaskVersion = 2
# What Register-UpdateTask.ps1 registered the task with, so a registration again keeps it.
$UpdateTaskStateFile = Join-Path (Split-Path -Parent $PSScriptRoot) "logs/update-task.json"
$RegisterTaskScript = Join-Path $PSScriptRoot "Register-UpdateTask.ps1"
$RepairTaskScript = Join-Path $PSScriptRoot "Repair-UpdateTask.ps1"
$UpdaterScript = Join-Path $PSScriptRoot "Update-PowerLoom.ps1"

# conhost --headless runs pwsh without a console window, which -WindowStyle Hidden still flashes at every run.
function Get-HeadlessArguments([string]$Pwsh, [string]$Script) {
    return "--headless `"$Pwsh`" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$Script`""
}

# The task's action and the worker a tick starts run the same command line.
function Get-UpdaterArguments([string]$Pwsh, [string]$Branch, [string]$MainBranch, [bool]$VerifySignatures) {
    $arguments = (Get-HeadlessArguments $Pwsh $UpdaterScript) + " -Branch $Branch -MainBranch $MainBranch"

    if ($VerifySignatures) {
        $arguments += " -VerifySignatures"
    }

    return $arguments
}

function Save-UpdateTaskState([string]$Branch, [string]$MainBranch, [int]$IntervalMinutes, [bool]$VerifySignatures) {
    $state = @{
        version = $UpdateTaskVersion
        branch = $Branch
        mainBranch = $MainBranch
        intervalMinutes = $IntervalMinutes
        verifySignatures = $VerifySignatures
    }

    Write-FileAtomically $UpdateTaskStateFile ($state | ConvertTo-Json)
}

# Null when there is none or it can't be read.
function Read-UpdateTaskState {
    if (-not (Test-Path -LiteralPath $UpdateTaskStateFile)) {
        return $null
    }

    try {
        return Get-Content -Raw -LiteralPath $UpdateTaskStateFile | ConvertFrom-Json -AsHashtable
    }
    catch {
        return $null
    }
}

function Remove-UpdateTaskState {
    Remove-Item -LiteralPath $UpdateTaskStateFile -Force -ErrorAction SilentlyContinue
}

function Get-UpdateTask {
    return Get-ScheduledTask -TaskName $UpdateTaskName -ErrorAction SilentlyContinue
}

# The script a task runs: its action is conhost --headless pwsh ... -File "<script>" ...
function Get-TaskScript($Task) {
    $arguments = "$($Task.Actions[0].Arguments)"

    return $arguments -match '-File "([^"]+)"' ? $Matches[1] : $arguments
}

# The script the task runs ("" without a task).
function Get-UpdaterTaskScript {
    $task = Get-UpdateTask

    if (-not $task) {
        return ""
    }

    return Get-TaskScript $task
}

function Test-SamePath([string]$Path, [string]$Other) {
    return [IO.Path]::GetFullPath($Path) -ieq [IO.Path]::GetFullPath($Other)
}

# The task when it runs this checkout's updater; null without one. Only that task is registered again: another
# checkout's task belongs to that checkout.
function Get-OwnUpdateTask {
    $task = Get-UpdateTask

    if (-not $task -or -not (Test-SamePath (Get-TaskScript $task) $UpdaterScript)) {
        return $null
    }

    return $task
}

function Test-OwnUpdateTask {
    return $null -ne (Get-OwnUpdateTask)
}

# This checkout's task differs from what Register-UpdateTask.ps1 registers: registered by an older one (no state file, or
# a lower version), or changed since (no logon trigger, a repetition that ends or ticks at another interval, another time
# limit or instance rule). No task, or another checkout's, is not stale. One scheduler query (a few hundred ms).
function Test-UpdateScheduleStale {
    $task = Get-OwnUpdateTask

    if (-not $task) {
        return $false
    }

    $state = Read-UpdateTaskState

    if (-not $state -or [int]$state.version -lt $UpdateTaskVersion) {
        return $true
    }

    return -not (Test-UpdateTaskDefinition $task ([int]$state.intervalMinutes))
}

function Test-UpdateTaskDefinition($Task, [int]$IntervalMinutes) {
    $triggers = @($Task.Triggers)
    $hasRepeating = @($triggers | Where-Object { Test-IndefiniteRepetition $_ $IntervalMinutes }).Count -gt 0
    $hasLogon = @($triggers | Where-Object { $_.CimClass.CimClassName -eq "MSFT_TaskLogonTrigger" }).Count -gt 0
    $hasTickLimit = (Get-TaskTimeSpan $Task.Settings.ExecutionTimeLimit) -eq $UpdateTickTimeLimit

    return $hasRepeating -and $hasLogon -and $hasTickLimit -and "$($Task.Settings.MultipleInstances)" -eq "IgnoreNew"
}

# An empty duration is "indefinitely".
function Test-IndefiniteRepetition($Trigger, [int]$IntervalMinutes) {
    $repetition = $Trigger.Repetition

    if (-not $repetition -or -not $repetition.Interval) {
        return $false
    }

    return (Get-TaskTimeSpan $repetition.Interval).TotalMinutes -eq $IntervalMinutes -and -not $repetition.Duration
}

# The scheduler's ISO 8601 durations (PT1M, PT5M); null for an empty or unreadable one.
function Get-TaskTimeSpan([string]$Value) {
    try {
        return [Xml.XmlConvert]::ToTimeSpan($Value)
    }
    catch {
        return $null
    }
}

# The parameters the task was registered with, for Register-UpdateTask.ps1. A task from before the state file gets the
# branch and signature check of its action, and the one-minute tick (user decision 2026-12-01).
function Get-UpdateTaskParameters {
    $state = Read-UpdateTaskState

    if (-not $state) {
        return Get-UpdateTaskActionParameters
    }

    return @{
        Branch = $state.branch
        MainBranch = $state.mainBranch
        IntervalMinutes = [int]$state.intervalMinutes
        VerifySignatures = [bool]$state.verifySignatures
    }
}

function Get-UpdateTaskActionParameters {
    $arguments = "$((Get-UpdateTask).Actions[0].Arguments)"
    $parameters = @{ IntervalMinutes = $UpdateTickMinutes; VerifySignatures = $arguments -match '(^|\s)-VerifySignatures(\s|$)' }

    if ($arguments -match '(^|\s)-Branch\s+(?<value>\S+)') {
        $parameters.Branch = $Matches["value"]
    }

    if ($arguments -match '(^|\s)-MainBranch\s+(?<value>\S+)') {
        $parameters.MainBranch = $Matches["value"]
    }

    return $parameters
}

# Registers this checkout's task again with the parameters it was registered with, by the Register-UpdateTask.ps1 on disk
# (after an update: the release's own). A failure leaves the old registration, and a later check tries again.
function Update-UpdateTaskRegistration {
    if (-not (Test-OwnUpdateTask)) {
        return
    }

    $parameters = Get-UpdateTaskParameters

    try {
        & $RegisterTaskScript @parameters
    }
    catch {
        Write-Warning "The PowerLoom Updater task wasn't registered again: $($_.Exception.Message)"
    }
}

# The worker's part before each check: only a stale task is registered again.
function Sync-UpdateSchedule {
    if (-not (Test-UpdateScheduleStale)) {
        return
    }

    Update-UpdateTaskRegistration
}

# Run by the release's deploy-web.ps1 at the end of an update, inside the updater process that runs it: the first time, an
# older updater whose own code never registers the task again (user requirement 2026-12-02: after the patch release the
# tasks run by themselves). A stale task is registered again by Repair-UpdateTask.ps1, as a process of its own that waits
# for this updater to exit first, so the registration never touches the task run that is still finishing the update. A
# failure is a warning: the updater's next ticks find the stale task as well.
function Start-UpdateTaskRepair {
    try {
        Start-RepairWhenStale
    }
    catch {
        Write-Warning "The PowerLoom Updater task's new registration wasn't started: $($_.Exception.Message)"
    }
}

function Start-RepairWhenStale {
    if (-not (Test-UpdateScheduleStale)) {
        return
    }

    $updater = Get-Process -Id $PID
    $started = $updater.StartTime.ToUniversalTime().Ticks
    $arguments = (Get-HeadlessArguments $updater.Path $RepairTaskScript) + " -AfterProcessId $PID -AfterProcessStarted $started"

    Start-Process -FilePath "conhost.exe" -ArgumentList $arguments -WorkingDirectory (Split-Path -Parent $PSScriptRoot) -WindowStyle Hidden | Out-Null
    Write-Host "The PowerLoom Updater task is registered again once this update has finished."
}
