# Sets the address problem reports go to (the author's report address) and restarts PowerLoom's API to use it. The address is
# never in git: the author sends this one line to users (user decision R7, 2026-11-28).
#
#   pwsh scripts/Set-ReportAddress.ps1 -Address <address>
#
# Reports are sent from the user's own mailbox, so a mailbox with SMTP must be connected (Configuration, Integrations).
param(
    [Parameter(Mandatory)][string]$Address,
    [switch]$SkipRestart
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "Deployment.Apps.ps1")

$ReportAddressKey = "PROBLEM_REPORT_ADDRESS"

function Test-MailAddress([string]$Value) {
    return $Value -match '^[^@\s]+@[^@\s]+\.[^@\s]+$'
}

function Set-ReportAddressInEnv([string]$EnvFile, [string]$Value) {
    $text = if (Test-Path $EnvFile) { [System.IO.File]::ReadAllText($EnvFile) } else { "" }
    $updated = Set-EnvLine $text $ReportAddressKey $Value

    [System.IO.File]::WriteAllText($EnvFile, $updated)
}

function Restart-PowerLoomApi([string]$PowerLoomRoot) {
    & pwsh -NoProfile -File (Join-Path $PowerLoomRoot "scripts/deploy-web.ps1") -WithApi -SkipBuild -RollbackOnFailure

    if ($LASTEXITCODE -ne 0) {
        throw "PowerLoom's API didn't restart (deploy-web exit $LASTEXITCODE); run pwsh scripts/deploy-web.ps1 -WithApi."
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    $address = $Address.Trim()

    if (-not (Test-MailAddress $address)) {
        throw "'$address' isn't a mail address."
    }

    $powerLoomRoot = Split-Path -Parent $PSScriptRoot

    Set-ReportAddressInEnv (Join-Path $powerLoomRoot ".env") $address
    Write-Host "Problem reports now go to $address."

    if (-not $SkipRestart) {
        Restart-PowerLoomApi $powerLoomRoot
    }
}
