# Compare the intended compose bind sources with every existing application service before any image build.
function ConvertTo-DeploymentPath([string]$Path) {
    $value = $Path.Replace('\', '/').TrimEnd('/')
    # Docker Desktop may report a Windows bind through its Linux host-mount prefix.
    if ($value -match '^/(?:run/desktop/mnt/host|host_mnt)/([a-zA-Z])/(.*)$') {
        $value = "$($Matches[1]):/$($Matches[2])"
    }
    if ($value -match '^[a-zA-Z]:/') { return (Resolve-DeploymentLinks $value).ToLowerInvariant() }
    return $value
}

# Docker Desktop sometimes records a bind through a junction or symlink as its target (C:/Users/me/.claude, a junction to
# D:/AppData/claude) and sometimes as given, so both sides are compared with every link on the way resolved.
function Resolve-DeploymentLinks([string]$Path) {
    $parts = $Path.Split('/')
    $resolved = $parts[0]

    foreach ($part in ($parts | Select-Object -Skip 1)) {
        $resolved = Get-DeploymentLinkTarget "$resolved/$part"
    }

    return $resolved
}

function Get-DeploymentLinkTarget([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue

    if (-not $item -or -not $item.LinkType) { return $Path }

    $target = @($item.Target)[0]
    $absolute = [IO.Path]::GetFullPath($target, (Split-Path -Parent $Path))

    return $absolute.Replace('\', '/').TrimEnd('/')
}

function Read-DeploymentJson([string[]]$Arguments) {
    $json = docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Could not inspect deployment configuration ($($Arguments[0]))." }
    return ($json -join "`n") | ConvertFrom-Json -AsHashtable
}

function Get-DeploymentContainers([string]$Service) {
    $ids = docker compose ps --all --quiet $Service
    if ($LASTEXITCODE -ne 0) { throw "Could not inspect deployment service $Service." }
    foreach ($id in @($ids | Where-Object { $_ })) {
        Read-DeploymentJson @('inspect', $id)
    }
}

# Only the checkout is checked: a container of this checkout was made from its compose file, so what that file mounts now is
# the intended state and a deploy brings every container to it. A container of another checkout, or one without the
# compose label (made by hand), is refused before anything is built or recreated.
function Assert-DeploymentCheckout([string]$Root) {
    $config = Read-DeploymentJson @('compose', 'config', '--format', 'json')
    $expectedRoot = ConvertTo-DeploymentPath ([IO.Path]::GetFullPath($Root))
    # An app that is not installed is not in the configuration; its leftover container is removed by the deployment itself.
    foreach ($name in (@('powerloom', 'agent-runner', 'web', 'flow', 'config', 'mcp') | Where-Object { $config.services.ContainsKey($_) })) {
        foreach ($container in @(Get-DeploymentContainers $name)) {
            Assert-ContainerCheckout $name $container $expectedRoot
            Write-ContainerBindChanges $name $container $config
        }
    }
}

function Assert-ContainerCheckout([string]$Name, $Container, [string]$ExpectedRoot) {
    $deployedRoot = $Container.Config.Labels['com.docker.compose.project.working_dir']
    if (-not $deployedRoot -or (ConvertTo-DeploymentPath $deployedRoot) -cne $ExpectedRoot) {
        throw "Deployment checkout differs for $Name. Use the currently deployed checkout ($deployedRoot), or explicitly migrate all service mounts and persistent homes before deploying."
    }
}

function Write-ContainerBindChanges([string]$Name, $Container, $Config) {
    foreach ($change in @(Get-ContainerBindChanges $Name $Container $Config)) {
        Write-Host $change
    }
}

function Get-ContainerBindChanges([string]$Name, $Container, $Config) {
    $expectedBinds = @($Config.services[$Name].volumes | Where-Object type -eq 'bind')
    $actualBinds = @($Container.Mounts | Where-Object Type -eq 'bind')
    $declaredTargets = @($expectedBinds | ForEach-Object { $_.target })
    $declaredChanges = @($expectedBinds | ForEach-Object { Get-DeclaredBindChange $Name $_ $actualBinds })
    $removedChanges = @($actualBinds | Where-Object { $_.Destination -notin $declaredTargets } | ForEach-Object { "${Name}: bind $($_.Destination) removed (was $($_.Source))" })

    return @($declaredChanges + $removedChanges | Where-Object { $_ })
}

function Get-DeclaredBindChange([string]$Name, $Volume, $ActualBinds) {
    $mounted = @($ActualBinds | Where-Object Destination -eq $Volume.target)

    if ($mounted.Count -eq 0) { return "${Name}: new bind $($Volume.target) <- $($Volume.source)" }

    if ((ConvertTo-DeploymentPath $mounted[0].Source) -ceq (ConvertTo-DeploymentPath $Volume.source)) { return $null }

    return "${Name}: bind $($Volume.target) moves from $($mounted[0].Source) to $($Volume.source)"
}
