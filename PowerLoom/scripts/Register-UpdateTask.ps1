# Registers the "PowerLoom Updater" Windows scheduled task (user decision 2026-11-27): every -IntervalMinutes (1: an Update click
# starts within a minute) it runs Update-PowerLoom.ps1 as the signed-in user (Docker Desktop and git's credentials are
# that user's), which updates PowerLoom after Update was clicked in the web and checks the release branch every 15 minutes. Safe to run again: the task is replaced.
# It starts at every sign-in as well and repeats indefinitely (user requirement 2026-12-02: the updater task autostarts);
# what it was registered with is kept in logs/update-task.json, so the updater registers it again with the same values after
# an update and whenever the task differs from this definition (Deployment.UpdateSchedule.ps1, Repair-UpdateTask.ps1).
# It also gives .env an UPDATER_TOKEN when it has none: the updater's key, which the API reads when it is recreated.
# -RotateToken replaces it (a leaked key); the API refuses the updater's reports until it is recreated with the new one.
#
#   pwsh scripts/Register-UpdateTask.ps1 [-Branch release] [-MainBranch main] [-IntervalMinutes 1] [-VerifySignatures] [-RotateToken]
#   pwsh scripts/Register-UpdateTask.ps1 -Remove
param(
    [string]$Branch = "release",
    [string]$MainBranch = "main",
    [ValidateRange(1, 1440)][int]$IntervalMinutes = 1,
    [switch]$VerifySignatures,
    [switch]$RotateToken,
    [switch]$Remove
)

$ErrorActionPreference = "Stop"

$PowerLoomRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $PowerLoomRoot ".env"

. "$PSScriptRoot/Deployment.Apps.ps1"
. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.AppContainers.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"
. "$PSScriptRoot/Deployment.UpdateSchedule.ps1"

function Remove-UpdateTask {
    if (Get-ScheduledTask -TaskName $UpdateTaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $UpdateTaskName -Confirm:$false
    }

    Remove-UpdateTaskState
    Clear-RecordedLease
    Write-Host "$UpdateTaskName removed."
}

# A rollback that waits for the runner keeps its lease until the updater's next check; with the task gone, no check
# comes, so the lease is released here.
function Clear-RecordedLease {
    if (-not (Test-Path -LiteralPath $DeploymentLeaseFile)) {
        return
    }

    Push-Location $PowerLoomRoot

    try {
        Invoke-WithComposeEnvironment @() 'live' { Clear-StaleDeploymentLease }
    }
    catch {
        Write-Warning $_.Exception.Message
    }
    finally {
        Pop-Location
    }
}

function Get-UpdateAction {
    $arguments = Get-UpdaterArguments (Get-Command pwsh).Source $Branch $MainBranch $VerifySignatures

    return New-ScheduledTaskAction -Execute "conhost.exe" -Argument $arguments -WorkingDirectory $PowerLoomRoot
}

# At sign-in, and from a minute after registering every -IntervalMinutes for good. The task runs only while its user is
# signed in (Docker Desktop and git's credentials are that user's), so the sign-in starts it again after a restart.
function Get-UpdateTriggers {
    return @((Get-RepeatingTrigger), (New-ScheduledTaskTrigger -AtLogOn -User (Get-TaskUser)))
}

# An empty duration repeats indefinitely; [TimeSpan]::MaxValue, the other way to say it, is refused by Windows 10 and later.
function Get-RepeatingTrigger {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)

    $trigger.Repetition.Duration = ""
    $trigger.Repetition.StopAtDurationEnd = $false

    return $trigger
}

# One tick at a time (the lock of Deployment.UpdateWorker.ps1 keeps the checks and updates one at a time); a tick missed
# while the PC slept runs when it wakes.
function Get-UpdateSettings {
    return New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit $UpdateTickTimeLimit -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
}

function Get-TaskUser {
    return [Security.Principal.WindowsIdentity]::GetCurrent().Name
}

function Register-UpdateTask {
    $principal = New-ScheduledTaskPrincipal -UserId (Get-TaskUser) -LogonType Interactive
    $description = "At sign-in and every $IntervalMinutes minutes: checks PowerLoom's $Branch branch (at most every 15 minutes) and updates PowerLoom when Update is clicked in its web UI."

    Register-ScheduledTask -TaskName $UpdateTaskName -Description $description -Action (Get-UpdateAction) -Trigger (Get-UpdateTriggers) -Settings (Get-UpdateSettings) -Principal $principal -Force | Out-Null
    Save-UpdateTaskState $Branch $MainBranch $IntervalMinutes $VerifySignatures
    Write-Host "$UpdateTaskName registered: starts at sign-in, ticks every $IntervalMinutes minutes, checks $Branch every 15."
}

function Set-UpdaterToken {
    if (-not (Test-Path -LiteralPath $EnvFile)) {
        throw "PowerLoom has no .env yet: run scripts/install.ps1 first."
    }

    if ($RotateToken) {
        Write-EnvToken $EnvFile "UPDATER_TOKEN"
        Write-Warning "UPDATER_TOKEN replaced in .env. The API refuses the updater's reports until it is recreated: pwsh scripts/deploy-web.ps1 -WithApi -WithRunner"

        return
    }

    if (Initialize-UpdaterToken $EnvFile) {
        Write-Warning "UPDATER_TOKEN added to .env. PowerLoom reads it once the API is recreated: pwsh scripts/deploy-web.ps1 -WithApi -WithRunner"
    }
}

# The updater checks a checkout on the release branch or on main and skips any other, so a popup would never appear.
function Show-CheckoutWarning {
    $current = Get-CheckoutBranch $PSScriptRoot

    if ($current -in @($Branch, $MainBranch)) {
        return
    }

    $where = if ($current) { "on $current" } else { "on a detached commit" }
    Write-Warning "This checkout is $where, so the updater skips it. To get updates: 'git switch $Branch', deploy once with 'pwsh scripts/deploy-web.ps1 -WithApi -WithRunner', and later updates come from the popup."
}

if ($Remove) {
    Remove-UpdateTask
}
else {
    Set-UpdaterToken
    Register-UpdateTask
    Show-CheckoutWarning
}
