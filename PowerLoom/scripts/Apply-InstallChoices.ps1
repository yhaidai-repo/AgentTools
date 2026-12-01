# Applies the apps and options a user ticked in the Update popup (user decision 2026-12-01). Update-PowerLoom.ps1 runs it from
# the release's checkout once the checkout moved there, so the choices are the release's own: the profiles and values go to
# .env before the images are built, and DevHub, which is not in Docker, is installed on this PC. It asks nothing (the updater
# has nobody to answer) and never fails the update over DevHub: a line that starts with NOTICE says what is left for the user.
#
# -Remove lists installed options the user unticked: their profiles go from .env (the deploy then removes their containers).
# A core app (management, flow, config, mcp) is never removed here, whatever -Remove says.
#
#   pwsh scripts/Apply-InstallChoices.ps1 -Names searxng,devhub [-Remove searxng] [-EnvFile <file>]
param(
    [string[]]$Names = @(),
    [string[]]$Remove = @(),
    [string]$EnvFile
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "Deployment.Apps.ps1")
. (Join-Path $PSScriptRoot "Deployment.AppContainers.ps1")
. (Join-Path $PSScriptRoot "Deployment.Host.ps1")
. (Join-Path $PSScriptRoot "Deployment.DevHub.ps1")
. (Join-Path $PSScriptRoot "Deployment.DevHubUpdate.ps1")

$PowerLoomRoot = Split-Path -Parent $PSScriptRoot

# The installed choices and the chosen ones, as the checklist's names. Unknown or missing apps are a failed update, not a guess.
function Get-AppliedNames([string]$Text, [string[]]$Chosen, [string[]]$Removed = @()) {
    $coreApps = Get-ChoiceNames 'app'
    $kept = @(Get-InstalledChoices $Text | Where-Object { $_ -in $coreApps -or $_ -notin $Removed })
    $selection = Resolve-AppNames ($kept + $Chosen)

    if ($selection.Problem) {
        throw "The chosen apps can't be applied: $($selection.Problem)"
    }

    return $selection.Names
}

function Save-AppliedChoices([string]$File, [string[]]$Chosen, [string[]]$Removed) {
    $text = Get-Content -Raw $File
    $names = Get-AppliedNames $text $Chosen $Removed

    Set-Content -Path $File -Value (Set-ChosenSettings $text $names) -NoNewline
    Write-Host "Chosen in the update: $($Chosen -join ', ')."

    if ($Removed.Count -gt 0) {
        Write-Host "Removed in the update: $($Removed -join ', ')."
    }
}

# Null when nothing was left over; the sentence for the user otherwise.
function Install-ChosenHostChoices([string]$File, [string[]]$Chosen) {
    if ('devhub' -notin $Chosen) {
        return $null
    }

    return Install-DevHubWhenChosen $File (Split-Path -Parent $PowerLoomRoot)
}

function Invoke-ApplyChoices([string]$File, [string[]]$Chosen, [string[]]$Removed = @()) {
    Save-AppliedChoices $File $Chosen $Removed
    $notice = Install-ChosenHostChoices $File $Chosen

    if ($notice) {
        Write-Host "NOTICE: $notice"
    }
}

if (-not $EnvFile) {
    $EnvFile = Join-Path $PowerLoomRoot ".env"
}

Invoke-ApplyChoices $EnvFile (Split-ChoiceTokens $Names) (Split-ChoiceTokens $Remove)
