# Host paths and the wait for an answering service, shared by install.ps1 and deploy-web.ps1 (Deployment.DevHub.ps1 needs them).

$HealthAttempts = 60

function ConvertTo-HostPath([string]$path) {
    return [System.IO.Path]::GetFullPath($path).Replace('\', '/').TrimEnd('/')
}

function Test-DriveRoot([string]$hostPath) {
    return $hostPath -match '^[A-Za-z]:$'
}

# The API migrates the database at start; vaults can be added once it answers.
function Wait-Api([string]$api, [string]$failure = "PowerLoom's API didn't answer at $api/health; see docker compose logs powerloom.") {
    $attempt = 0

    do {
        $attempt++

        if (Test-Api $api) {
            return
        }

        Start-Sleep -Seconds 5
    } while ($attempt -lt $HealthAttempts)

    throw $failure
}

function Test-Api([string]$api) {
    try {
        Invoke-RestMethod "$api/health" | Out-Null

        return $true
    }
    catch {
        return $false
    }
}
