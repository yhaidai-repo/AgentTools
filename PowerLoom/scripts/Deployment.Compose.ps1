# The compose calls the deployment and the updater share (deploy-web.ps1, Update-PowerLoom.ps1). Run from the PowerLoom
# folder.

function Invoke-Compose([string[]]$arguments) {
    docker compose @arguments

    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($arguments -join ' ') failed."
    }
}

function Get-ComposeServices([string[]]$arguments) {
    $services = docker compose @arguments

    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($arguments -join ' ') failed."
    }

    return @($services | Where-Object { $_ })
}
