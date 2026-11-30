# This PC's time zone for .env (user decision 2026-12-01: a zone nobody chose is the user's own, not UTC). POWERLOOM_TIME_ZONE holds its
# IANA id, e.g. Asia/Bangkok; compose passes it to the API and the apps, which use it wherever a zone is missing (a vault's Work hours,
# the daily cleanup and vault review, a schedule saved without a zone). install.ps1 and deploy-web.ps1 (so the updater too) write it
# while it is missing or empty, and never replace a value someone set. Needs Get-EnvLineValue and Set-EnvLine (Deployment.Apps.ps1).

$HostTimeZoneVariable = "POWERLOOM_TIME_ZONE"

# Windows names its zones its own way ("SE Asia Standard Time"); .NET maps them to IANA ids. A host that already has IANA ids is taken as it is.
# $null when the zone has no IANA id.
function Get-HostIanaTimeZone([string]$ZoneId = (Get-TimeZone).Id) {
    if ($ZoneId -match '^[A-Za-z]+(/[A-Za-z0-9_+-]+)+$' -or $ZoneId -eq "UTC") {
        return $ZoneId
    }

    $iana = $null

    if ([TimeZoneInfo]::TryConvertWindowsIdToIanaId($ZoneId, [ref]$iana)) {
        return $iana
    }

    return $null
}

# Writes the .env value when it is missing or empty; true when it did. A zone it can't name leaves the file as it is: PowerLoom then reads UTC.
function Initialize-HostTimeZone([string]$EnvFile, [string]$Detected = "") {
    if (-not (Test-Path $EnvFile)) {
        return $false
    }

    $text = Get-Content -Raw $EnvFile

    if (Get-EnvLineValue $text $HostTimeZoneVariable) {
        return $false
    }

    $zone = $Detected ? $Detected : (Get-HostIanaTimeZone)

    if (-not $zone) {
        Write-Warning "This PC's time zone has no IANA name: $HostTimeZoneVariable stays empty in $EnvFile, so PowerLoom reads UTC where a zone is missing. Set it by hand, e.g. Europe/Kyiv."

        return $false
    }

    Set-Content -Path $EnvFile -Value (Set-EnvLine $text $HostTimeZoneVariable $zone) -NoNewline
    Write-Host "$HostTimeZoneVariable=$zone written to $EnvFile (this PC's time zone)."

    return $true
}
