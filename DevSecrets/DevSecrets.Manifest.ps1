# Reads the project's manifest.json (dot-sourced by DevSecrets.Common.ps1).
#
# The manifest replaces services.json. The stack scripts of this folder (Start-/Get-/Stop-LocalStack.ps1) still think
# in the old catalog shape until the AppHost takes over, so Read-Services turns each resource into that shape.

$ManifestFile = "manifest.json"
$MapFile = "map.json"
$BusResource = "rabbitmq"
$CacheResource = "redis"
$DenoCacheHook = "deno-cache"
$NpmInstallHook = "npm-install"

# The folder of the project's manifest.json and map.json: DEV_SECRETS_STORE_DIR (a candidate copy), else
# <values>/projects/<DEV_SECRETS_PROJECT>, else the only project folder there.
function Get-StoreDir() {
    if ($env:DEV_SECRETS_STORE_DIR) {
        return $env:DEV_SECRETS_STORE_DIR
    }

    $projectsDir = Join-Path $ValuesDir "projects"

    if ($env:DEV_SECRETS_PROJECT) {
        return Join-Path $projectsDir $env:DEV_SECRETS_PROJECT
    }

    $folders = @(Get-ChildItem -LiteralPath $projectsDir -Directory -ErrorAction SilentlyContinue)

    if ($folders.Count -ne 1) {
        throw "Name the project: set DEV_SECRETS_PROJECT to a folder of $projectsDir ($($folders.Count) found)."
    }

    return $folders[0].FullName
}

function Read-Manifest() {
    return Read-JsonFile (Join-Path (Get-StoreDir) $ManifestFile)
}

function Read-Store() {
    return Read-JsonFile (Join-Path (Get-StoreDir) $MapFile)
}

function Read-Services() {
    $manifest = Read-Manifest
    $catalog = @{}

    foreach ($resource in $manifest.resources.GetEnumerator()) {
        $catalog[$resource.Key] = ConvertTo-CatalogEntry $resource.Key $resource.Value
    }

    return $catalog
}

# @($null) is a list of one item: a missing field is an empty list.
function ConvertTo-List($Value) {
    return , @($Value | Where-Object { $_ })
}

function Get-ResourceProjectKey([hashtable] $Resource) {
    return "$($Resource.repo)/$($Resource.path)"
}

function Get-HookPaths([hashtable] $Resource, [string] $HookName) {
    $hooks = @($Resource.hooks.beforeBuild) + @($Resource.hooks.beforeStart) + @($Resource.hooks.afterStart) + @($Resource.hooks.afterStop)

    return @($hooks | Where-Object { $_ -is [hashtable] -and $_.name -eq $HookName } | ForEach-Object { "$($Resource.repo)/$($_.path)" })
}

function ConvertTo-CatalogRun([string] $Name, [hashtable] $Resource) {
    if ($Resource.type -eq "container") {
        return ConvertTo-ContainerRun $Name $Resource
    }

    if ($Resource.type -ne "dotnet") {
        return $null
    }

    $run = @{ project = Get-ResourceProjectKey $Resource; launchProfile = $Resource.launchProfile }

    if ($Resource.health.log) { $run.readyLog = $Resource.health.log }
    if ($Resource.health.process) { $run.readyProcess = $Resource.health.process }
    if ($Resource.requiresEnv) { $run.requiresEnv = $Resource.requiresEnv }

    $denoScripts = @(Get-HookPaths $Resource $DenoCacheHook)
    $npmPackages = @(Get-HookPaths $Resource $NpmInstallHook)

    if ($denoScripts.Count -gt 0) { $run.denoScripts = $denoScripts[0] }
    if ($npmPackages.Count -gt 0) { $run.npmPackages = $npmPackages }

    return $run
}

# A container the old runner started with docker compose: its management and cache URLs, as that runner reads them.
function ConvertTo-ContainerRun([string] $Name, [hashtable] $Resource) {
    $run = @{ kind = "$Name-compose" }

    if ($Resource.extraPorts.management) { $run.managementUrl = "http://localhost:$($Resource.extraPorts.management.port)" }
    elseif ($Resource.port) { $run.url = "localhost:$($Resource.port)" }

    return $run
}

function ConvertTo-CatalogEntry([string] $Name, [hashtable] $Resource) {
    $dependsOn = ConvertTo-List $Resource.dependsOn
    $entry = @{ projects = ConvertTo-List $Resource.configProjects }

    if ($Resource.note) { $entry.note = $Resource.note }
    if ($Resource.consumesBus) { $entry.consumesBus = $true }
    if ($Resource.configurable) { $entry.configurable = ConvertTo-List $Resource.configurable }
    if ($dependsOn -contains $BusResource -and -not $Resource.consumesBus) { $entry.usesBus = $true }
    if ($dependsOn -contains $CacheResource) { $entry.usesCache = $true }

    $run = ConvertTo-CatalogRun $Name $Resource

    if ($run) { $entry.run = $run }

    return $entry
}
