<#
.SYNOPSIS
    One-off converter: writes a project's manifest.json from the old services.json and copies map.json beside it.

.DESCRIPTION
    DevHub's AppHost and the DevSecrets scripts read <values>/projects/<key>/manifest.json instead of services.json
    (map.json is only moved). This converts an existing project once. Nothing secret is read or printed: the local
    values file is only asked for the port of each app's local URL.

    Per service: type dotnet (a "run" project) with repo, path, launch profile, health (log line, or URL and process),
    configProjects (its "projects"), dependsOn the bus and cache containers, requiresEnv and the hooks its old run
    fields stood for. rabbitmq and redis become container resources.

.EXAMPLE
    ./Convert-ServicesToManifest.ps1 -ServicesPath ./services.json -MapPath ./map.json -Project pvs
    Writes <values>/projects/pvs/manifest.json and <values>/projects/pvs/map.json.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $ServicesPath,

    [Parameter(Mandatory)]
    [string] $MapPath,

    [Parameter(Mandatory)]
    [string] $Project,

    # The folder to write; default <values>/projects/<Project>.
    [string] $OutDir,

    # values.local.json: only the port of each "<app>-url" is read.
    [string] $LocalValuesPath,

    [string] $DefaultEnvironment = "dev"
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/DevSecrets.Common.ps1"

$BusResource = "rabbitmq"
$CacheResource = "redis"
$LocalEnvironment = "local"

function New-Hook([string] $Script, [string[]] $ScriptArguments, [switch] $OncePerRepo) {
    $hook = @{ command = "pwsh"; args = @("-NoProfile", "-File", $Script) + $ScriptArguments }

    if ($OncePerRepo) { $hook.oncePerRepo = $true }

    return $hook
}

function New-HookCatalog() {
    return [ordered]@{
        "deno-cache"            = New-Hook "{toolDir}/hooks/Initialize-DenoCache.ps1" @("-Path", "{path}")
        "npm-install"           = New-Hook "{toolDir}/hooks/Initialize-NpmPackages.ps1" @("-Path", "{path}")
        "rabbitmq-shovel"       = New-Hook "{toolDir}/hooks/Set-RabbitShovel.ps1" @("-ManagementUrl", "http://localhost:15673")
        "source-identity"       = New-Hook "{toolDir}/hooks/Write-SourceIdentity.ps1" @("-Repo", "{repoDir}", "-Resource", "{resource}", "-Phase", "Record")
        "source-identity-check" = New-Hook "{toolDir}/hooks/Write-SourceIdentity.ps1" @("-Repo", "{repoDir}", "-Resource", "{resource}", "-Phase", "Check")
        "use-local-patches"     = New-Hook "{toolDir}/Use-LocalPatches.ps1" @("-Repo", "{repoDir}") -OncePerRepo
        "worker-config"         = New-Hook "{toolDir}/hooks/Set-WorkerConfig.ps1" @("-Project", "{path}", "-LaunchProfile", "{launchProfile}", "-Resource", "{resource}")
        "worker-config-restore" = New-Hook "{toolDir}/hooks/Restore-WorkerConfig.ps1" @("-Resource", "{resource}")
    }
}

function Split-ProjectKey([string] $Key) {
    $repo, $path = $Key -split '/', 2

    return @{ repo = $repo; path = $path }
}

function Get-LocalPort([hashtable] $Local, [string] $Name) {
    $url = $Local["$Name-url"]

    if (-not $url) {
        return $null
    }

    return ([uri] $url).Port
}

function Get-Health([string] $Name, [hashtable] $Run, [hashtable] $Local) {
    if ($Run.readyLog) {
        return [ordered]@{ log = $Run.readyLog }
    }

    $health = [ordered]@{}

    if ($Local["$Name-url"]) {
        $health.url = "@values:local:$Name-url"
        $health.anyResponse = $true
    }

    if ($Run.readyProcess) {
        $health.process = $Run.readyProcess
    }

    return $(if ($health.Count -gt 0) { $health } else { $null })
}

function Get-DependsOn([hashtable] $Service) {
    $dependsOn = @()

    if ($Service.consumesBus -or $Service.usesBus) { $dependsOn += $BusResource }
    if ($Service.usesCache) { $dependsOn += $CacheResource }

    return $dependsOn
}

function Get-BeforeStartHooks([hashtable] $Service) {
    $run = $Service.run
    $hooks = @("source-identity-check")

    if ($run.denoScripts) {
        $hooks += @{ name = "deno-cache"; path = (Split-ProjectKey $run.denoScripts).path }
    }

    foreach ($package in @($run.npmPackages)) {
        if ($package) { $hooks += @{ name = "npm-install"; path = (Split-ProjectKey $package).path } }
    }

    if ($Service.configurable -contains "workers") {
        $hooks += "worker-config"
    }

    return $hooks
}

function ConvertTo-AppResource([string] $Name, [hashtable] $Service, [hashtable] $Local) {
    $run = $Service.run
    $location = Split-ProjectKey $run.project
    $resource = [ordered]@{ type = "dotnet" }

    if ($Service.note) { $resource.note = $Service.note }

    $resource.repo = $location.repo
    $resource.path = $location.path
    $resource.launchProfile = $run.launchProfile

    $port = Get-LocalPort $Local $Name
    $health = Get-Health $Name $run $Local
    $dependsOn = @(Get-DependsOn $Service)

    if ($port) { $resource.port = $port }
    if ($health) { $resource.health = $health }
    if ($run.requiresEnv) { $resource.requiresEnv = $run.requiresEnv }

    $resource.configProjects = @($Service.projects)

    if ($dependsOn.Count -gt 0) { $resource.dependsOn = $dependsOn }
    if ($Service.consumesBus) { $resource.consumesBus = $true }
    if ($Service.configurable) { $resource.configurable = @($Service.configurable) }

    # The old runner patched, then built, then started: patches and the identity record come before the build.
    $hooks = [ordered]@{ beforeBuild = @("use-local-patches", "source-identity"); beforeStart = @(Get-BeforeStartHooks $Service) }

    if ($Service.configurable -contains "workers") { $hooks.afterStop = @("worker-config-restore") }

    $resource.hooks = $hooks

    return $resource
}

function ConvertTo-RabbitMqResource([hashtable] $Service) {
    return [ordered]@{
        type       = "container"
        note       = $Service.note
        path       = "rabbitmq:4-management"
        port       = 5673
        targetPort = 5672
        extraPorts = [ordered]@{ management = [ordered]@{ port = 15673; targetPort = 15672 } }
        mounts     = @(
            [ordered]@{ source = "{toolDir}/rabbitmq/rabbitmq.conf"; target = "/etc/rabbitmq/rabbitmq.conf" }
            [ordered]@{ source = "{toolDir}/rabbitmq/enabled_plugins"; target = "/etc/rabbitmq/enabled_plugins" }
            [ordered]@{ source = "{toolDir}/rabbitmq/definitions.json"; target = "/etc/rabbitmq/definitions.json" }
        )
        health     = [ordered]@{ tcp = 5673; url = "http://localhost:15673/"; anyResponse = $true }
        hooks      = [ordered]@{ afterStart = @("rabbitmq-shovel") }
    }
}

function ConvertTo-RedisResource([hashtable] $Service) {
    return [ordered]@{
        type       = "container"
        note       = $Service.note
        path       = "redis:7-alpine"
        port       = 6380
        targetPort = 6379
        health     = [ordered]@{ tcp = 6380 }
    }
}

function ConvertTo-Resource([string] $Name, [hashtable] $Service, [hashtable] $Local) {
    if ($Service.run.kind -eq "rabbitmq-compose") { return ConvertTo-RabbitMqResource $Service }
    if ($Service.run.kind -eq "redis-compose") { return ConvertTo-RedisResource $Service }

    if (-not $Service.run.project) {
        throw "Service '$Name' has no run project and no known container kind: add it to the manifest by hand."
    }

    return ConvertTo-AppResource $Name $Service $Local
}

function ConvertTo-Manifest([hashtable] $Services, [hashtable] $Local) {
    $resources = [ordered]@{}

    foreach ($name in ($Services.Keys | Sort-Object)) {
        $resources[$name] = ConvertTo-Resource $name $Services[$name] $Local
    }

    return [ordered]@{
        project            = $Project
        defaultEnvironment = $DefaultEnvironment
        hooks              = New-HookCatalog
        resources          = $resources
    }
}

# map.json moves unchanged; running the converter again on the folder it wrote leaves it alone.
function Copy-MapFile([string] $Folder) {
    $destination = Join-Path $Folder "map.json"

    if ((Resolve-Path -LiteralPath $MapPath).Path -ne (Resolve-Path -LiteralPath $destination -ErrorAction SilentlyContinue)?.Path) {
        Copy-Item -LiteralPath $MapPath -Destination $destination -Force
    }
}

function Write-ProjectFolder([System.Collections.IDictionary] $Manifest) {
    $folder = if ($OutDir) { $OutDir } else { Join-Path $ValuesDir "projects/$Project" }

    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    $Manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $folder "manifest.json") -Encoding utf8NoBOM
    Copy-MapFile $folder

    Write-Host "Wrote $($Manifest.resources.Count) resources and map.json to $folder"
}

$local = if ($LocalValuesPath) { Read-JsonFile $LocalValuesPath } else { @{} }

Write-ProjectFolder (ConvertTo-Manifest (Read-JsonFile $ServicesPath) $local)
