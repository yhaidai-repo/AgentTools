# The docker side of the choice of apps, shared by install.ps1 and deploy-web.ps1. Run from the PowerLoom folder.

# Runs the action with the compose options and the image tag of the stack in the process environment and puts the caller's
# variables back afterwards: a script started from an interactive shell must not leave them there. The live stack's tag is
# live (compose's own default is dev), set by the deploy and the install only.
function Invoke-WithComposeEnvironment([string[]]$arguments, [string]$imageTag, [scriptblock]$action) {
    $saved = Get-ComposeEnvironment

    try {
        Clear-ComposeOptions
        Set-ComposeEnvironment $arguments
        $env:IMAGE_TAG = $imageTag

        & $action
    }
    finally {
        Restore-ComposeEnvironment $saved
    }
}

# A project, file list or env file left in the caller's shell must never reach the deployment: without -ComposeArgs every
# compose command, the exec into the database included, targets the project and files of this folder.
function Clear-ComposeOptions {
    foreach ($name in 'COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES') {
        Set-ProcessVariable $name $null
    }
}

# PowerShell passes $null to a [string] parameter as "", so SetEnvironmentVariable would leave an empty variable, and compose
# reads an empty COMPOSE_FILE or COMPOSE_ENV_FILES as this folder. A variable without a value is removed instead.
function Set-ProcessVariable([string]$name, $value) {
    if ([string]::IsNullOrEmpty($value)) {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue

        return
    }

    Set-Item "Env:$name" $value
}

# Compose resolves the project the deployment will act on: -p (as COMPOSE_PROJECT_NAME) when given, else the live `powerloom`.
# Checked before anything is written, built or recreated.
function Assert-ComposeProject([string]$liveProject = 'powerloom') {
    $expected = if ($env:COMPOSE_PROJECT_NAME) { $env:COMPOSE_PROJECT_NAME } else { $liveProject }
    $actual = (Read-DeploymentJson @('compose', 'config', '--format', 'json')).name

    if ($actual -cne $expected) {
        throw "The compose project is $actual, expected ${expected}: nothing was built or recreated. Pass the stack's options with -ComposeArgs, or run from the live checkout."
    }
}

function Get-ComposeEnvironment {
    $saved = @{}

    foreach ($name in 'COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES', 'IMAGE_TAG') {
        $saved[$name] = [Environment]::GetEnvironmentVariable($name)
    }

    return $saved
}

function Restore-ComposeEnvironment([hashtable]$saved) {
    foreach ($name in $saved.Keys) {
        Set-ProcessVariable $name $saved[$name]
    }
}

# The global options another stack needs on every compose command (the flow dev stack: -p, -f, --env-file) become the variables
# compose reads itself, so every `docker compose` of the deployment, the exec that reads the runs in progress included, gets them.
function Set-ComposeEnvironment([string[]]$arguments) {
    if ($arguments.Count % 2 -ne 0) {
        throw "The compose options come in pairs (-p <project>, -f <file>, --env-file <file>): $($arguments -join ' ')"
    }

    $files = [Collections.Generic.List[string]]::new()
    $envFiles = [Collections.Generic.List[string]]::new()

    for ($index = 0; $index -lt $arguments.Count; $index += 2) {
        Add-ComposeOption $arguments[$index] $arguments[$index + 1] $files $envFiles
    }

    if ($files.Count -gt 0) {
        $env:COMPOSE_FILE = $files -join [IO.Path]::PathSeparator
    }

    if ($envFiles.Count -gt 0) {
        $env:COMPOSE_ENV_FILES = $envFiles -join ','
    }
}

function Add-ComposeOption([string]$option, [string]$value, $files, $envFiles) {
    switch ($option) {
        { $_ -in '-p', '--project-name' } { $env:COMPOSE_PROJECT_NAME = $value }
        { $_ -in '-f', '--file' } { $files.Add($value) }
        '--env-file' { $envFiles.Add($value) }
        default { throw "Unsupported compose option ${option}: only -p, -f and --env-file are passed on." }
    }
}

function Invoke-Compose([string[]]$arguments) {
    docker compose @arguments

    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($arguments -join ' ') failed."
    }
}

# The rows one query returns, read in the db service through compose (the project and files of the deployment).
function Invoke-DatabaseQuery([string]$sql, [string]$failure = "Could not read the database.") {
    $rows = $sql | docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At'

    if ($LASTEXITCODE -ne 0) {
        throw $failure
    }

    return @($rows | Where-Object { $_ })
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

# An app or a single-container option (SearXNG) that was installed and no longer is keeps its container until something removes
# it. `--profile *` makes compose see the services whose profile is off.
function Get-UninstalledAppServicesWithContainer {
    $enabled = Get-ComposeServices @('config', '--services')
    $created = Get-ComposeServices @('--profile', '*', 'ps', '-a', '--services')

    return @(Get-RemovableServices | Where-Object { $_ -notin $enabled -and $_ -in $created })
}

# Apps hold no data of their own (one database), nor does SearXNG, so removing the container loses nothing.
function Remove-UninstalledAppContainers {
    $services = Get-UninstalledAppServicesWithContainer

    if ($services.Count -eq 0) {
        return
    }

    Write-Host "Removing apps that are not installed: $($services -join ', ')"
    Invoke-Compose (@('--profile', '*', 'rm', '--stop', '--force') + $services)
}
