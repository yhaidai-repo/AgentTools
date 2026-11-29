# A first install and an existing one (user request 2026-11-29: updating must need no parameters). An existing install
# reuses its own vaults, keeps its branch and is asked nothing it answered before; a first install asks for its vaults
# when -Vaults isn't given. Loaded by install.ps1, whose variables ($PowerLoomRoot, $EnvFile, $DatabaseVolume,
# $BacklogVault, $ExistingInstall, $ClaudeToken, $ConnectCodex, $ChatApp) and Read-EnvValue these functions use.

# The compose file's project name (PowerLoom), as Docker labels the containers.
$ComposeProject = "powerloom"
$DefaultApiPort = "5180"
$DatabaseAttempts = 15

# .env, the stack's containers or the database volume: any of them means PowerLoom was installed on this PC before.
function Test-ExistingInstall {
    if (Test-Path -LiteralPath $EnvFile) {
        return $true
    }

    if (@(Get-StackContainers).Count -gt 0) {
        return $true
    }

    return Test-DatabaseVolume
}

function Test-DatabaseVolume {
    docker volume inspect $DatabaseVolume 2>$null | Out-Null

    return $LASTEXITCODE -eq 0
}

function Get-StackContainers([string]$Service) {
    $filters = @("--filter", "label=com.docker.compose.project=$ComposeProject")

    if ($Service) {
        $filters += @("--filter", "label=com.docker.compose.service=$Service")
    }

    return @(docker ps -a -q @filters | Where-Object { $_ })
}

# `pwsh scripts/install.ps1 -Vaults a,b` starts a new process, which gets "a,b" as one string: both that and an array
# give one value per path. Explorer's "Copy as path" adds quotes, which go too.
function Split-ListParameter([string[]]$Values) {
    $parts = @($Values | ForEach-Object { "$_" -split "," })

    return @($parts | ForEach-Object { $_.Trim().Trim('"', "'").Trim() } | Where-Object { $_ })
}

# The vault folders this run adds: -Vaults when given, else an existing install's own vaults, else the ones a first
# install is asked for.
function Resolve-VaultPaths([string[]]$Given) {
    return @(Get-VaultFolders $Given | ForEach-Object { ConvertTo-HostPath $_ })
}

function Get-VaultFolders([string[]]$Given) {
    $folders = Split-ListParameter $Given

    if ($folders.Count -gt 0) {
        return $folders
    }

    if ($ExistingInstall) {
        return Get-InstalledVaults
    }

    return Read-VaultFolders
}

function Read-VaultFolders {
    do {
        $folders = Split-ListParameter (Read-Host "Vault folders, full paths in one parent folder (e.g. E:/Vaults/work,E:/Vaults/personal)")
    } while ($folders.Count -eq 0)

    return $folders
}

# The first source that answers decides: the running PowerLoom, then its database, then the folders in VAULTS_ROOT.
# A source that answers with no vault isn't passed over: the folders would bring back vaults that were removed.
# Select-Object -First 1 stops the pipeline, so a later source isn't asked once one answered.
function Get-InstalledVaults {
    $root = Get-InstalledVaultsRoot
    $found = Get-VaultSources $root | ForEach-Object { Find-VaultNames $_ $root } | Select-Object -First 1

    if (-not $found) {
        throw "PowerLoom's vaults can't be found: pass -Vaults <folder>,<folder>."
    }

    if ($found.Names.Count -eq 0) {
        throw "No vault in $($found.Source): pass -Vaults <folder>,<folder>."
    }

    Write-Host "Vaults from $($found.Source): $($found.Names -join ', ') (-Vaults changes them)."

    return @($found.Names | ForEach-Object { "$root/$_" })
}

function Get-InstalledVaultsRoot {
    $root = if (Test-Path -LiteralPath $EnvFile) { Read-EnvValue "VAULTS_ROOT" } else { "" }

    if (-not $root) {
        throw "This PC has PowerLoom's containers or database but no VAULTS_ROOT in .env, so its vaults can't be found: pass -Vaults <folder>,<folder>."
    }

    return $root
}

# Each source's Read, given the vaults root, gives $null when it can't tell, else the names it holds (maybe none).
function Get-VaultSources([string]$Root) {
    return @(
        @{ Name = "the running PowerLoom"; Read = { Get-ApiVaultNames } },
        @{ Name = "PowerLoom's database"; Read = { Get-DatabaseVaultNames } },
        @{ Name = "the folders in $Root"; Read = { param($VaultsRoot) Get-FolderVaultNames $VaultsRoot } }
    )
}

# PowerLoom's own backlog vault is created by the install, never passed.
function Find-VaultNames([hashtable]$Source, [string]$Root) {
    $answer = & $Source.Read $Root

    if ($null -eq $answer) {
        return
    }

    return [pscustomobject]@{ Source = $Source.Name; Names = @($answer | Where-Object { $_ -and $_ -ne $BacklogVault }) }
}

# /api/status lists the vaults that weren't removed; a vault's name is its folder in VAULTS_ROOT.
function Get-ApiVaultNames {
    try {
        $status = Invoke-RestMethod -Uri "$(Get-InstalledApi)/api/status" -Headers (Get-InstallerHeaders) -TimeoutSec 10
    }
    catch {
        return $null
    }

    return , @($status.vaults | ForEach-Object { $_.name })
}

function Get-InstalledApi {
    $port = Read-EnvValue "POWERLOOM_PORT"

    return "http://127.0.0.1:$($port ? $port : $DefaultApiPort)"
}

function Get-InstallerHeaders {
    $token = Read-EnvValue "POWERLOOM_SERVICE_TOKEN"

    return $token ? @{ Authorization = "Bearer $token" } : @{}
}

# The database container is asked straight away, without compose, whose file may be another branch's; a stopped one is
# started (the install starts the stack next anyway) and asked again until Postgres answers. Without the database user in
# .env it can't be asked at all.
function Get-DatabaseVaultNames {
    $container = Get-StackContainers "db" | Select-Object -First 1

    if (-not $container -or -not (Read-EnvValue "POSTGRES_USER")) {
        return $null
    }

    Start-StackContainer $container

    return Read-DatabaseVaultNames $container
}

function Start-StackContainer([string]$Container) {
    docker start $Container 2>$null | Out-Null
}

function Read-DatabaseVaultNames([string]$Container) {
    $attempt = 0

    do {
        $attempt++
        $names = Invoke-VaultQuery $Container
        Wait-ForDatabase ($null -ne $names)
    } while ($null -eq $names -and $attempt -lt $DatabaseAttempts)

    if ($null -eq $names) {
        return $null
    }

    return , $names
}

# $null while Postgres doesn't answer; the names (maybe none) once it does.
function Invoke-VaultQuery([string]$Container) {
    $query = "select name from vault where removed_at is null order by name"
    $lines = @(docker exec $Container psql -U (Read-EnvValue "POSTGRES_USER") -d (Read-EnvValue "POSTGRES_DB") -At -c $query 2>$null)

    if ($LASTEXITCODE -ne 0) {
        return $null
    }

    return , @($lines | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}

function Wait-ForDatabase([bool]$Answered) {
    if (-not $Answered) {
        Start-Sleep -Seconds 2
    }
}

# Only folders that look like vaults (AGENTS.md or .obsidian inside), minus what PowerLoom itself skips there:
# VAULTS_EXCLUDE, the backlog vault and hidden folders.
function Get-FolderVaultNames([string]$Root) {
    $excluded = @(Split-ListParameter (Read-EnvValue "VAULTS_EXCLUDE")) + $BacklogVault
    $folders = @(Get-ChildItem -LiteralPath $Root -Directory -ErrorAction SilentlyContinue)
    $vaults = @($folders | Where-Object { $_.Name -notin $excluded -and -not $_.Name.StartsWith(".") -and (Test-VaultFolder $_.FullName) })

    return , @($vaults | ForEach-Object { $_.Name })
}

function Test-VaultFolder([string]$Path) {
    return (Test-Path -LiteralPath (Join-Path $Path "AGENTS.md")) -or (Test-Path -LiteralPath (Join-Path $Path ".obsidian"))
}

# A first install on a fresh clone hands over to the release's install.ps1 in this process, with the vaults this run
# settled on, so nothing is asked twice.
function Get-HandOverParameters([System.Collections.IDictionary]$Bound, [string[]]$VaultPaths) {
    $parameters = @{}

    foreach ($key in $Bound.Keys) {
        $parameters[$key] = $Bound[$key]
    }

    $parameters["Vaults"] = [string[]]$VaultPaths

    return $parameters
}

# A first install asks for the AI providers; an existing one when a provider parameter is given or PowerLoom says no
# provider is connected. When PowerLoom can't tell, the step is left out and the next steps say what is missing.
function Test-ProvidersAsked([string]$Api) {
    if (-not $ExistingInstall -or $ClaudeToken -or $ConnectCodex -or $ChatApp) {
        return $true
    }

    return (Get-ProviderConnection $Api) -eq "none"
}

# "connected" when an AI provider is, "none" when PowerLoom says none is, "unknown" when it doesn't answer.
function Get-ProviderConnection([string]$Api) {
    try {
        $providers = @(Invoke-RestMethod -Uri "$Api/api/ai-providers" -Headers (Get-InstallerHeaders) -TimeoutSec 10 | Write-Output)
    }
    catch {
        return "unknown"
    }

    return @($providers | Where-Object { $_.connected }).Count -gt 0 ? "connected" : "none"
}
