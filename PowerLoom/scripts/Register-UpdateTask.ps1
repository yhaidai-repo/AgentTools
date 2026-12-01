# Registers the "PowerLoom Updater" Windows scheduled task (user decision 2026-11-27): every -IntervalMinutes (1: an Update click
# starts within a minute) it runs Update-PowerLoom.ps1 as the signed-in user (Docker Desktop and git's credentials are
# that user's), which updates PowerLoom after Update was clicked in the web and checks the release branch every 15 minutes. Safe to run again: the task is replaced.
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

$TaskName = "PowerLoom Updater"
$UpdateScript = Join-Path $PSScriptRoot "Update-PowerLoom.ps1"
$PowerLoomRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $PowerLoomRoot ".env"
# An update waits up to four hours for agent runs, then builds and recreates the containers.
$ExecutionLimit = New-TimeSpan -Hours 6

. "$PSScriptRoot/Deployment.Apps.ps1"
. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.AppContainers.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"

function Remove-UpdateTask {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    }

    Clear-RecordedLease
    Write-Host "$TaskName removed."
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

# conhost --headless runs pwsh without a console window, which -WindowStyle Hidden still flashes at every run.
function Get-UpdateAction {
    $pwsh = (Get-Command pwsh).Source
    $arguments = "--headless `"$pwsh`" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$UpdateScript`" -Branch $Branch -MainBranch $MainBranch"

    if ($VerifySignatures) {
        $arguments += " -VerifySignatures"
    }

    return New-ScheduledTaskAction -Execute "conhost.exe" -Argument $arguments -WorkingDirectory $PowerLoomRoot
}

function Get-UpdateTrigger {
    $start = (Get-Date).AddMinutes(1)

    return New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)
}

# One instance at a time: a check while an update runs is skipped, which the API relies on (UpdateCoordinator).
function Get-UpdateSettings {
    return New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit $ExecutionLimit -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
}

function Register-UpdateTask {
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
    $description = "Every $IntervalMinutes minutes: checks PowerLoom's $Branch branch (at most every 15 minutes) and updates PowerLoom when Update is clicked in its web UI."

    Register-ScheduledTask -TaskName $TaskName -Description $description -Action (Get-UpdateAction) -Trigger (Get-UpdateTrigger) -Settings (Get-UpdateSettings) -Principal $principal -Force | Out-Null
    Write-Host "$TaskName registered: ticks every $IntervalMinutes minutes, checks $Branch every 15."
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
