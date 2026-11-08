# The docker side of the choice of apps, shared by install.ps1 and deploy-web.ps1. Run from the PowerLoom folder.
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

# The app services the current profiles enable, in the order of the checklist.
function Get-InstalledAppServices {
    $enabled = Get-ComposeServices @('config', '--services')

    return @(Get-AppServices | Where-Object { $_ -in $enabled })
}

# An app that was installed and no longer is keeps its container until something removes it. `--profile *` makes compose
# see the services whose profile is off.
function Get-UninstalledAppServicesWithContainer {
    $installed = Get-InstalledAppServices
    $created = Get-ComposeServices @('--profile', '*', 'ps', '-a', '--services')

    return @(Get-AppServices | Where-Object { $_ -notin $installed -and $_ -in $created })
}

# Apps hold no data of their own (one database), so removing the container loses nothing.
function Remove-UninstalledAppContainers {
    $services = Get-UninstalledAppServicesWithContainer

    if ($services.Count -eq 0) {
        return
    }

    Write-Host "Removing apps that are not installed: $($services -join ', ')"
    Invoke-Compose (@('--profile', '*', 'rm', '--stop', '--force') + $services)
}
