# The optional services that run the app image or an image of their own: the sandbox and its egress proxy, the browser and its
# egress proxy. A deploy rebuilds and recreates them with the runner, under the same guard (no agent run in progress):
# recreating the sandbox service removes the runs' sandboxes, and a proxy restarting under a package restore or a browser case
# fails it. Which services an option has is in Get-InstallChoices (Services, in the order they are recreated; Build: the
# service whose image is built from its own Dockerfile).

# The services the current profiles enable, by the given property of the installed options, in the checklist's order.
function Get-EnabledOptionValues([string]$Property) {
    $enabled = Get-ComposeServices @('config', '--services')
    $options = Get-InstallChoices | Where-Object { $_.Kind -eq 'option' -and $_.$Property }

    return @($options | ForEach-Object { $_.$Property } | Where-Object { $_ -in $enabled })
}

function Get-InstalledOptionServices {
    return Get-EnabledOptionValues 'Services'
}

# The run sandboxes' image, which compose doesn't build: <project>-sandbox:<tag>, as sandbox-images.json names it.
function Get-SandboxImageName {
    $config = Read-DeploymentJson @('compose', 'config', '--format', 'json')

    return "$($config.name)-sandbox:$($config.services['sandbox'].environment['IMAGE_TAG'])"
}

# Built once when the image is missing (a stack's first deploy, or the tag changed); the Docker layer cache makes it quick
# when Dockerfile.sandbox is unchanged. An existing image is never rebuilt here: the toolchains change on purpose.
function Build-MissingSandboxImage {
    $image = Get-SandboxImageName

    docker image inspect $image 2>$null | Out-Null

    if ($LASTEXITCODE -eq 0) {
        return
    }

    Write-Host "Building the sandbox image $image (it does not exist yet)."
    $dockerfile = Join-Path $PSScriptRoot '..' 'Dockerfile.sandbox'
    cmd /c "docker build -t $image - < `"$dockerfile`""

    if ($LASTEXITCODE -ne 0) {
        throw "Building the sandbox image $image failed."
    }
}

# Builds are nondisruptive: the sandbox image if missing, and the browser's own image.
function Build-OptionImages {
    if ((Get-InstalledOptionServices) -contains 'sandbox') {
        Build-MissingSandboxImage
    }

    foreach ($service in (Get-EnabledOptionValues 'Build')) {
        Invoke-Compose @('build', $service)
    }
}

# Compose recreates only a service whose image or configuration changed, so an unchanged sandbox keeps its runs.
function Restart-OptionServices {
    $services = Get-InstalledOptionServices

    if ($services.Count -eq 0) {
        return
    }

    Invoke-Compose (@('up', '-d', '--no-deps', '--wait') + $services)
}

# The chat sandboxes and browser cases that are open now, which the guard of the runs in progress doesn't see (a chat reports
# its end later): recreating the sandbox or the browser service closes them. Read from the services' own registries.
function Get-OpenOptionSessions {
    $installed = Get-InstalledOptionServices
    $sessions = @()

    if ('sandbox' -in $installed) {
        $sessions += Get-ServiceSessions 'sandbox' '/sandboxes' 'SANDBOX_TOKEN' 3300 'sandbox'
    }

    if ('browser' -in $installed) {
        $sessions += Get-ServiceSessions 'browser' '/cases' 'BROWSER_TOKEN' 3400 'browser case'
    }

    return $sessions
}

function Show-OpenOptionSessions([string[]]$sessions) {
    if ($sessions.Count -eq 0) {
        return
    }

    Write-Host "Open chat sandboxes and browser sessions (recreating the sandbox or browser service closes them):"
    $sessions | ForEach-Object { Write-Host "  $_" }
}

function Test-ServiceRunning([string]$service) {
    $ids = docker compose ps --status running --quiet $service

    return [bool]($ids | Where-Object { $_ })
}

# The service's list, asked from inside its container (the token stays there). A service that isn't running has no sessions;
# one that runs but cannot answer stops the deployment: it must not guess that nothing is open.
function Get-ServiceSessions([string]$service, [string]$path, [string]$tokenVariable, [int]$port, [string]$label) {
    if (-not (Test-ServiceRunning $service)) {
        return @()
    }

    $program = @'
const [url, tokenVariable] = process.argv.slice(1);
const response = await fetch(url, { headers: { Authorization: 'Bearer ' + process.env[tokenVariable] }, signal: AbortSignal.timeout(15000) });
if (!response.ok) { console.error('status ' + response.status); process.exit(1); }
console.log(JSON.stringify(await response.json()));
'@
    $json = docker compose exec -T $service node --input-type=module -e $program "http://127.0.0.1:$port$path" $tokenVariable

    if ($LASTEXITCODE -ne 0) {
        throw "Could not list the open sessions of the $service service; no safe restart was established. Pass -Force to recreate it anyway."
    }

    $open = @(($json -join "`n") | ConvertFrom-Json | Where-Object { -not (Test-Expired $_.expiresAt) })

    return @($open | ForEach-Object { "$label $($_.owner), until $($_.expiresAt)" })
}

function Test-Expired([string]$expiresAt) {
    return $expiresAt -and [DateTimeOffset]::Parse($expiresAt) -lt [DateTimeOffset]::UtcNow
}
