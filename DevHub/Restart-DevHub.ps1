<#
.SYNOPSIS
    Restarts the DevHub that runs as the scheduled task of PowerLoom's installer, for example after adding the first
    project.

.DESCRIPTION
    DevHub's stacks stop first, then DevHub, and the task starts it again. Needs DEV_SECRETS_VALUES_DIR (the installer
    sets it; open a new terminal after the install).

.EXAMPLE
    ./Restart-DevHub.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/DevHub.Host.ps1"

if (-not (Test-DevHubTask)) {
    throw "No scheduled task '$DevHubTaskName' on this PC: stop your Start-DevHub.ps1 with Ctrl+C (it stops its stack) and run it again."
}

Stop-RunningDevHub (Get-HubToken (Get-ValuesDir))
Start-ScheduledTask -TaskName $DevHubTaskName
Write-Host "DevHub's stacks are stopped and it starts again (scheduled task '$DevHubTaskName')."
