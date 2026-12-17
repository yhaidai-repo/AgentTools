# DevHub on an update or a redeploy (deploy-web.ps1; user decision 2026-11-30: "i expect its installation automatically during
# release"). An install that uses DevHub gets it installed and running with the installer's own step (Install-DevHub in
# Deployment.DevHub.ps1), so a release that moved DevHub out of its old folder doesn't leave the PC without it. It never fails the
# deployment: a problem is one warning with the command to run by hand, and nothing is deleted. Needs Deployment.Apps.ps1,
# Deployment.AppContainers.ps1 (Invoke-DatabaseQuery), Deployment.Host.ps1 and Deployment.DevHub.ps1.
#
# "This install uses DevHub" is the first of:
#  - the installer installed it: DEVHUB_INSTALLED=true in .env, or its logon task exists (a stopped one is started again, a
#    running one is rebuilt and restarted when its build differs from this checkout's);
#  - a vault switched DevHub on in Configuration and its address is this PC's DevHub (the way DevHub was used before it
#    became an install option, started by hand). The vault's own token is never read.
# A bare DEVHUB_URL and DEVHUB_TOKEN in .env, an agent's DevHub grant or the dev-secrets folder alone are not enough: they can
# be a remote DevHub, a default nothing switched on, or a store the stack scripts use without PowerLoom.

$DevHubLocalHosts = @('host.docker.internal', 'localhost', '127.0.0.1')
$VaultDevHubSql = "select 'url=' || coalesce(value->>'url', '') from config where key like 'vault:%:localStack' and value->>'enabled' = 'true' order by key"

function Update-DevHubInstallation([string]$EnvFile, [string]$RepoRoot) {
    try {
        Install-DevHubWhenUsed $EnvFile $RepoRoot
    }
    catch {
        Write-Warning (Get-DevHubFailureMessage $_.Exception.Message $EnvFile $RepoRoot)
    }
}

function Install-DevHubWhenUsed([string]$EnvFile, [string]$RepoRoot) {
    if (-not (Test-DevHubUsed $EnvFile)) {
        return
    }

    if (Test-DevHubRunning) {
        Update-RunningDevHub $EnvFile $RepoRoot

        return
    }

    Write-Host "DevHub is used here but not running: installing and starting it."

    # An installed DevHub passed the store check when it was installed, so the update doesn't ask or refuse again.
    $store = Select-DevSecretsStore $EnvFile '' $RepoRoot (Test-DevHubInstalled $EnvFile) $false

    Install-DevHub $EnvFile $store $false
}

# An installed DevHub keeps running the build it was started with until something restarts it (user report 2026-12-17: the
# DevHub redesign never showed after its release). Install-DevHub restarts it only when this checkout's DevHub or its logon
# task differs, and never while stacks run, since an update has nobody to ask. One started by hand is left alone.
function Update-RunningDevHub([string]$EnvFile, [string]$RepoRoot) {
    if (-not (Test-DevHubInstalled $EnvFile)) {
        return
    }

    $store = Select-DevSecretsStore $EnvFile '' $RepoRoot $true $false

    Install-DevHub $EnvFile $store $false $false
}

# DevHub ticked in an update's popup (user decision 2026-12-01). An update has nobody to answer, so it never asks: it uses the
# store that exists, else creates the default one (outside the repos folder: Select-DevSecretsStore refuses one inside it), and
# a restart that would stop running stacks isn't done. Returns the sentence that tells the user what is left, or $null when
# DevHub is installed.
function Install-DevHubWhenChosen([string]$EnvFile, [string]$RepoRoot) {
    try {
        Install-DevHub $EnvFile (Select-DevSecretsStore $EnvFile '' $RepoRoot $false $false) $false $false
    }
    catch {
        return Get-DevHubFailureMessage $_.Exception.Message $EnvFile $RepoRoot
    }

    return (Test-DevHubInstalledInEnv $EnvFile) ? $null : "DevHub wasn't installed: it has running stacks that a restart would stop. Run pwsh scripts/install.ps1 -ChooseApps once their work is done and tick devhub."
}

# The marker the installer writes, not the logon task: a task that exists says nothing about this install.
function Test-DevHubInstalledInEnv([string]$EnvFile) {
    return 'devhub' -in (Get-InstalledHostChoices (Get-Content -Raw $EnvFile))
}

function Test-DevHubUsed([string]$EnvFile) {
    return (Test-DevHubInstalled $EnvFile) -or (Test-VaultUsesLocalDevHub)
}

function Test-VaultUsesLocalDevHub {
    return @(Get-VaultDevHubUrls | Where-Object { Test-LocalDevHubUrl $_ }).Count -gt 0
}

# The address of every vault that switched DevHub on, "" for one that kept the default. None while the database can't be read.
function Get-VaultDevHubUrls {
    try {
        return @(Invoke-DatabaseQuery $VaultDevHubSql | ForEach-Object { $_ -replace '^url=', '' })
    }
    catch {
        return @()
    }
}

function Test-LocalDevHubUrl([string]$Url) {
    if (-not $Url) {
        return $true
    }

    $uri = $null

    if (-not [uri]::TryCreate($Url, [UriKind]::Absolute, [ref]$uri)) {
        return $false
    }

    return $uri.Host -in $DevHubLocalHosts -and $uri.Port -eq $DevHubDefaultPort
}

# A DevHub that is starting, or one started from another folder, counts: this step starts one only where nothing is there.
function Test-DevHubRunning {
    return [bool](Get-DevHubProcesses) -or (Test-Api "http://127.0.0.1:$DevHubDefaultPort")
}

function Get-DevHubFailureMessage([string]$Reason, [string]$EnvFile, [string]$RepoRoot) {
    $reason = ($Reason -replace '\s+', ' ').Trim().TrimEnd('.')
    $message = "DevHub couldn't be installed: $reason; run $(Get-DevHubInstallCommand $EnvFile)"
    $oldFolder = Get-OldDevSecretsFolder $RepoRoot

    if (-not $oldFolder) {
        return $message
    }

    return "$message. The old folder $oldFolder is still there and is not used (a DevHub started from it can hold port $DevHubDefaultPort): stop that one and remove the folder by hand."
}

# install.ps1 needs the apps beside devhub: the ones .env installs now.
function Get-DevHubInstallCommand([string]$EnvFile) {
    $names = (Resolve-AppNames (@(Get-InstalledChoices (Get-Content -Raw $EnvFile)) + 'devhub')).Names

    return "pwsh scripts/install.ps1 -Apps $($names -join ',')"
}

# DevHub's folder before it became its own tool; $null when this checkout has none.
function Get-OldDevSecretsFolder([string]$RepoRoot) {
    $folder = Join-Path $RepoRoot 'DevSecrets'

    if (-not (Test-Path -LiteralPath (Join-Path $folder 'Start-DevHub.ps1'))) {
        return $null
    }

    return ConvertTo-HostPath $folder
}
