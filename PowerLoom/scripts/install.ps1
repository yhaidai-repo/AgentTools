# First installation of PowerLoom on a Windows PC with Docker Desktop (user decision 2026-10-24). Safe to run again:
# every step keeps what is already there (.env, folders, the database volume, vaults).
# The agents and their prompts need no step: the agent-runner adds every built-in agent with the prompt files shipped in
# the code when it starts. Each vault added here gets the vault review schedule (daily, 06:00 UTC) from Add vault.
#
#   pwsh scripts/install.ps1 -Vaults <folder>/<vault>[,<folder>/<other vault>] [-ReposRoot <folder>] [-SkillsPath <folder>]
#       [-Apps management,flow,config,mcp,sandbox,browser,observability,devhub] [-DevSecretsStore <folder>]
#       [-AllowStoreInReposRoot] [-AllowDevHubRestart] [-ClaudeToken <token>] [-ConnectCodex]
#       [-ChatApp claude-desktop|codex-desktop] [-SkipProviders] [-SkipUpdateTask]
#
# No path is assumed: every one comes from a parameter or from where this repository was cloned.
# -Vaults: the vault folders, full paths. PowerLoom mounts one vaults root, so they must share one parent folder (not a drive root); it
#   becomes VAULTS_ROOT, and PowerLoom's own backlog vault is created next to them. A missing folder is created from
#   PowerLoom's templates (your notes aren't copied).
# -ReposRoot: the folder with the code repos agents may read; default: the folder this repository was cloned into.
# -SkillsPath: your skills folder: agents load its skills, uploads and edits from PowerLoom go there. Asked for when
#   neither this nor .env names it; Enter takes Claude Code's skills folder if there is one, else an empty
#   PowerLoom/local-skills.
# -Apps: what to install besides the always installed API, database and agent-runner (user decision 2026-11-08): the apps
#   management (web), flow, config (Configuration) and mcp, and the options sandbox, browser and observability; at least one
#   app. Without it a numbered checklist asks, with the current choice marked (an .env from before the choice means every
#   app). The choice is saved as COMPOSE_PROFILES in .env before the stack starts; run this script again to change it (the
#   containers of apps you drop are removed, the data stays). An option also gets its .env values (address, generated tokens).
#   devhub runs on this PC, not in Docker (user decision 2026-11-27): it is built, started and registered as a scheduled
#   task that starts it hidden at logon, and .env gets its address and token, PowerLoom's default DevHub. Leaving it out
#   on a later run stops it and removes the task; its dev-secrets store stays. A rerun leaves an unchanged, running
#   DevHub alone; when it must restart while stacks run, the script asks first (-AllowDevHubRestart: no question).
# -DevSecretsStore: DevHub's store (secrets and projects, outside git). Default: the store that exists, else the script
#   asks where to create an empty one, outside the repos folder the containers mount. A store inside that folder needs a
#   yes (-AllowStoreInReposRoot: no question), since agents can read it there.
# AI providers are optional here (user request 2026-10-24): once PowerLoom answers, Set-AiProviders.ps1 asks for the
#   Claude token (-ClaudeToken or $env:CLAUDE_CODE_OAUTH_TOKEN skip the question), offers to connect Codex with a device
#   code (-ConnectCodex) and the chat app (-ChatApp). Enter skips each; -SkipProviders skips the step. Settings -> AI
#   providers sets and changes the same later.
# The checkout: a fresh clone (the remote's default branch, no local changes) is switched to the release branch before
#   anything is built, since that is what the PowerLoom Updater follows. Any other branch is kept, with a warning.
# -SkipUpdateTask: no "PowerLoom Updater" scheduled task (Register-UpdateTask.ps1), which checks the release branch and
#   updates PowerLoom when Update is clicked in the web, and no switch to the release branch; run that script later.
param(
    [Parameter(Mandatory)][string[]]$Vaults,
    [string]$ReposRoot,
    [string]$SkillsPath,
    [string[]]$Apps,
    [string]$DevSecretsStore,
    [switch]$AllowStoreInReposRoot,
    [switch]$AllowDevHubRestart,
    [string]$ClaudeToken,
    [switch]$ConnectCodex,
    [ValidateSet("claude-desktop", "codex-desktop")][string]$ChatApp,
    [switch]$SkipProviders,
    [switch]$SkipUpdateTask
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "Deployment.Apps.ps1")
. (Join-Path $PSScriptRoot "Deployment.AppContainers.ps1")
. (Join-Path $PSScriptRoot "Deployment.DevHub.ps1")

$PowerLoomRoot = Split-Path -Parent $PSScriptRoot
$AgentToolsRoot = Split-Path -Parent $PowerLoomRoot
$EnvFile = Join-Path $PowerLoomRoot ".env"
$ExternalVolumes = @("adoa_pgdata", "adoa_repo-cache")
$BacklogVault = "powerloom-backlog"
$HealthAttempts = 60
$ClaudeSkills = Join-Path $HOME ".claude/skills"
$ReleaseBranch = "release"

. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Install.Updater.ps1"
. "$PSScriptRoot/Deployment.ShippedSkills.ps1"

function ConvertTo-HostPath([string]$path) {
    return [System.IO.Path]::GetFullPath($path).Replace('\', '/').TrimEnd('/')
}

# A folder compose mounts into the containers. A whole drive is refused: PowerLoom would get read-write access to all of
# it, and "E:" (the drive root without its slash) is read by compose as a relative folder (`E::/vaults`, "too many colons").
function ConvertTo-MountPath([string]$path, [string]$refusal) {
    $hostPath = ConvertTo-HostPath $path

    if (Test-DriveRoot $hostPath) {
        throw $refusal
    }

    return $hostPath
}

function Test-DriveRoot([string]$hostPath) {
    return $hostPath -match '^[A-Za-z]:$'
}

function Get-VaultsRoot([string[]]$paths) {
    $refusal = "The vaults are directly on a drive. PowerLoom mounts their parent folder into its containers, and a whole drive is too much: move them into a folder (e.g. E:/Vaults/<vault>) and pass those paths."
    $parents = @($paths | ForEach-Object { ConvertTo-MountPath (Split-Path -Parent $_) $refusal } | Sort-Object -Unique)

    if ($parents.Count -ne 1) {
        throw "The vaults must be folders of one parent folder (PowerLoom mounts one vaults root); got: $($parents -join ', ')."
    }

    return $parents[0]
}

# An .env from an earlier run keeps its vaults root; a vault outside it couldn't be mounted.
function Assert-VaultsRoot {
    $configured = Read-EnvValue "VAULTS_ROOT"

    if ($configured -ne $VaultsRoot) {
        throw "The vaults are in $VaultsRoot, but .env has VAULTS_ROOT=$configured. Change .env or pass vaults from $configured."
    }
}

function Assert-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker isn't installed: install Docker Desktop first."
    }

    docker info --format "{{.ServerVersion}}" | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Docker isn't running: start Docker Desktop and run this script again."
    }
}

function New-Secret {
    return -join ((1..24) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) })
}

function Get-ReposRoot {
    $refusal = "The repos folder can't be a whole drive (PowerLoom mounts it into its containers): pass -ReposRoot <folder with your repos>."

    if ($ReposRoot) {
        return ConvertTo-MountPath $ReposRoot $refusal
    }

    return ConvertTo-MountPath (Split-Path -Parent $AgentToolsRoot) $refusal
}

function Get-SkillsPath {
    $path = $SkillsPath ? $SkillsPath : (Read-SkillsPath)

    return ConvertTo-MountPath $path "The skills folder can't be a whole drive (PowerLoom mounts it into its containers): pass -SkillsPath <folder>."
}

function Read-SkillsPath {
    $default = Get-DefaultSkillsPath
    # Explorer's "Copy as path" puts the path in quotes.
    $answer = "$(Read-Host "Skills folder (agents load its skills; uploads and edits go there) [$default]")".Trim().Trim('"')

    return $answer ? $answer : $default
}

function Get-DefaultSkillsPath {
    if (Test-Path $ClaudeSkills) {
        return ConvertTo-HostPath $ClaudeSkills
    }

    return ConvertTo-HostPath (Join-Path $PowerLoomRoot "local-skills")
}

# The PC's values for a new .env; everything else keeps the example's defaults.
function Get-InstallValues {
    return [ordered]@{
        POSTGRES_PASSWORD       = New-Secret
        VAULT_PATH              = "$VaultsRoot/$BacklogVault"
        VAULTS_ROOT             = $VaultsRoot
        SKILLS_PATH             = Get-SkillsPath
        REPOS_ROOT              = Get-ReposRoot
        AGENTTOOLS_PATH         = ConvertTo-HostPath $AgentToolsRoot
        MCP_TOKEN               = New-Secret
    }
}

function New-EnvFile {
    if (Test-Path $EnvFile) {
        Write-Host ".env exists: kept as it is."

        return
    }

    $example = Get-Content -Raw (Join-Path $PowerLoomRoot ".env.example")

    Set-Content -Path $EnvFile -Value (Set-EnvValues -Text $example -Values (Get-InstallValues)) -NoNewline
    Write-Host ".env written (database password and MCP token generated)."
}

function Read-EnvValue([string]$key) {
    return Get-EnvLineValue (Get-Content -Raw $EnvFile) $key
}

# Compose requires SKILLS_PATH: an .env without it gets it added, its other lines stay.
function Add-MissingSkillsPath {
    if (Read-EnvValue "SKILLS_PATH") {
        return
    }

    $text = Get-Content -Raw $EnvFile

    if ($text -notmatch "(?m)^SKILLS_PATH=") {
        $newline = $text.Contains("`r`n") ? "`r`n" : "`n"
        $text = "$($text.TrimEnd())${newline}SKILLS_PATH=$newline"
    }

    Set-Content -Path $EnvFile -Value (Set-EnvValues -Text $text -Values @{ SKILLS_PATH = Get-SkillsPath }) -NoNewline
}

# -Apps checked before anything runs; $null when it wasn't given (the checklist asks later).
function Get-RequestedApps {
    if (-not $AppsGiven) {
        return $null
    }

    $selection = Resolve-AppNames $Apps

    if ($selection.Problem) {
        throw "-Apps: $($selection.Problem)"
    }

    return $selection.Names
}

function Show-AppChecklist([string[]]$Current) {
    $number = 0

    Write-Host "Choose what to install. The API, the database and the agent-runner are always installed."

    foreach ($choice in Get-InstallChoices) {
        $number++
        $mark = if ($choice.Name -in $Current) { "x" } else { " " }

        Write-Host ("  [{0}] {1}  {2,-13} {3}" -f $mark, $number, $choice.Name, $choice.Title)
    }
}

# The answer is the numbers to install ("1,2,4"); Enter keeps the marked ones.
function Resolve-ChecklistAnswer([string]$Answer, [string[]]$Current) {
    if ([string]::IsNullOrWhiteSpace($Answer)) {
        return Resolve-AppNames $Current
    }

    $names = Get-ChoiceNames
    $numbers = @($Answer -split "[,;\s]+" | Where-Object { $_ })
    $invalid = @($numbers | Where-Object { $_ -notmatch "^\d{1,2}$" -or [int]$_ -lt 1 -or [int]$_ -gt $names.Count })

    if ($invalid.Count -gt 0) {
        return New-AppSelection @() "Not on the list: $($invalid -join ', ')."
    }

    return Resolve-AppNames @($numbers | ForEach-Object { $names[[int]$_ - 1] })
}

function Read-AppChecklist([string[]]$Current) {
    Show-AppChecklist $Current

    do {
        $selection = Resolve-ChecklistAnswer (Read-Host "Numbers to install, e.g. 1,2,3 (Enter keeps the marked ones)") $Current

        if ($selection.Problem) {
            Write-Host $selection.Problem
        }
    } while ($selection.Problem)

    return $selection.Names
}

function Get-ChosenApps {
    if ($AppsGiven) {
        return $RequestedApps
    }

    return Read-AppChecklist (Get-InstalledChoices (Get-Content -Raw $EnvFile))
}

# An option's address is filled in when it is on and nothing is set; its tokens are generated then too. Off clears only the
# address this script sets: a value someone else put there stays.
function Set-OptionSettings([string]$Text, [string[]]$Names) {
    foreach ($option in @(Get-InstallChoices | Where-Object { $_.Kind -eq "option" })) {
        $Text = if ($option.Name -in $Names) { Set-OptionOn $Text $option } else { Set-OptionOff $Text $option }
    }

    return $Text
}

function Set-OptionOn([string]$Text, $Option) {
    $Text = Set-EnvDefault $Text $Option.AddressVariable $Option.Address

    foreach ($secret in $Option.Secrets) {
        $Text = Set-EnvDefault $Text $secret (New-Secret)
    }

    return $Text
}

function Set-OptionOff([string]$Text, $Option) {
    if ((Get-EnvLineValue $Text $Option.AddressVariable) -ne $Option.Address) {
        return $Text
    }

    return Set-EnvLine $Text $Option.AddressVariable ""
}

function Save-AppChoice([string[]]$Names) {
    $text = Get-Content -Raw $EnvFile
    $text = Set-ChosenProfiles $text $Names
    $text = Set-AppUrls $text $Names
    $text = Set-OptionSettings $text $Names

    Set-Content -Path $EnvFile -Value $text -NoNewline
}

# The choice is saved before the stack starts.
function Select-Apps {
    $names = Get-ChosenApps

    Save-AppChoice $names
    Write-Host "Installing: $($names -join ', ')."

    return $names
}

function Stop-UninstalledApps {
    Push-Location $PowerLoomRoot

    try {
        Remove-UninstalledAppContainers
    }
    finally {
        Pop-Location
    }
}

# The compose file mounts these host folders; Docker would create missing ones owned by root. DevHub isn't
# part of this repository, so its skills folder stays empty.
function New-HostFolders {
    $folders = @(
        (Read-EnvValue "VAULTS_ROOT"),
        (Read-EnvValue "VAULT_PATH"),
        (Read-EnvValue "SKILLS_PATH"),
        (Read-EnvValue "REPOS_ROOT"),
        (Join-Path $AgentToolsRoot "DevHub/skills"),
        (Join-Path $PowerLoomRoot "backups"),
        (Join-Path $PowerLoomRoot "import-inbox"),
        (Join-Path $PowerLoomRoot "agent-homes/codex")
    )

    foreach ($folder in $folders) {
        New-Item -ItemType Directory -Force -Path $folder | Out-Null
    }
}

# The database and the repository cache are external volumes: compose never creates them and `down -v` cannot delete them.
function New-ExternalVolumes {
    foreach ($volume in $ExternalVolumes) {
        New-ExternalVolume $volume
    }
}

function New-ExternalVolume([string]$volume) {
    docker volume inspect $volume 2>$null | Out-Null

    if ($LASTEXITCODE -eq 0) {
        Write-Host "Volume $volume exists: kept."

        return
    }

    docker volume create $volume | Out-Null
}

# The API image ships the commit's skills from git; a copy of PowerLoom without git or .git ships its skills folder as it is.
function Invoke-StackBuild {
    if (-not (Test-GitCheckout $PowerLoomRoot)) {
        Write-Warning "No git checkout here: the API image ships the skills folder as it is."
        docker compose up -d --build

        return
    }

    Invoke-WithShippedSkills { docker compose up -d --build }
}

function Start-Stack {
    Push-Location $PowerLoomRoot

    try {
        Invoke-WithComposeEnvironment @() 'live' { Invoke-StackBuild }

        if ($LASTEXITCODE -ne 0) {
            throw "docker compose up failed."
        }
    }
    finally {
        Pop-Location
    }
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

# Add vault prepares the folder from PowerLoom's templates and creates its vault review schedule; one added before is
# a conflict, which is fine here.
function Add-Vault([string]$api, [string]$path) {
    $body = @{ folder = $path } | ConvertTo-Json

    try {
        Invoke-RestMethod -Method Post -Uri "$api/api/vaults" -Headers (Get-ServiceTokenHeaders $EnvFile) -ContentType "application/json" -Body $body | Out-Null
        Write-Host "Vault $path added."
    }
    catch {
        if ($_.Exception.Response.StatusCode -eq 409) {
            Write-Host "Vault $path already exists: kept."
            return
        }

        throw "Vault ${path}: $($_.ErrorDetails.Message ?? $_.Exception.Message)"
    }
}

function Complete-Installation([string]$api, [string[]]$paths) {
    $failures = [Collections.Generic.List[string]]::new()
    foreach ($path in $paths) {
        try { Add-Vault $api $path }
        catch { $failures.Add($_.Exception.Message) }
    }

    if ($failures.Count) {
        throw "Required vault setup failed: $($failures -join '; '). Created resources were kept; correct the failures and rerun install.ps1."
    }

    Set-Providers $api
    Register-Updater
    Show-NextSteps
}

# Optional; a provider that can't be set up here (no token, Codex sign-in failed) is set in Settings later.
function Set-Providers([string]$api) {
    if ($SkipProviders) {
        return
    }

    $options = @{ Api = $api; ClaudeToken = $ClaudeToken; ConnectCodex = $ConnectCodex }

    if ($ChatApp) {
        $options.ChatApp = $ChatApp
    }

    & (Join-Path $PSScriptRoot "Set-AiProviders.ps1") @options
}

# Names only what was installed.
function Show-NextSteps {
    $installed = Get-InstalledChoices (Get-Content -Raw $EnvFile)

    Write-Host ""
    Write-Host "PowerLoom runs:"
    Show-AppAddresses $installed
    Show-OptionSteps $installed

    if ("config" -in $installed) {
        Show-ConfigurationSteps $installed
        return
    }

    Show-StepsWithoutConfiguration $installed
}

function Show-AppAddresses([string[]]$installed) {
    foreach ($choice in @(Get-InstallChoices | Where-Object { $_.Kind -eq "app" -and $_.Name -in $installed })) {
        Write-Host "  $($choice.Title.Split(':')[0]): $(Get-AppAddress $choice)"
    }
}

function Get-AppAddress($Choice) {
    $port = Read-EnvValue $Choice.PortVariable

    if (-not $port) {
        $port = $Choice.DefaultPort
    }

    return "http://127.0.0.1:$port$($Choice.Path)"
}

function Show-OptionSteps([string[]]$installed) {
    if ("sandbox" -in $installed) {
        Write-Host "  Sandbox: build its image once: docker build -t powerloom-sandbox:live - < Dockerfile.sandbox (README: Sandbox for coding runs)."
    }

    if ("browser" -in $installed) {
        Write-Host "  Browser: switch it on per vault (README: Browser for agents)."
    }

    if ("devhub" -in $installed) {
        Show-DevHubSteps
    }
}

function Show-DevHubSteps {
    $port = ([uri](Read-EnvValue "DEVHUB_URL")).Port

    Write-Host "  DevHub: http://127.0.0.1:$port. Add a project: $(Read-EnvValue 'DEVHUB_STORE')/projects/<key>/manifest.json, then restart DevHub."
    Write-Host "          Agents still need their DevHub switch (Configuration -> per agent)."
}

function Show-ConfigurationSteps([string[]]$installed) {
    Write-Host "Next: Configuration -> AI providers: what you skipped above (agents run once their provider is connected)."
    Write-Host "      Configuration -> per vault: Azure DevOps (org, project, team, user, token) and the features to switch on."

    if ("management" -in $installed) {
        Write-Host "      'Configure with Claude' or 'Configure with Codex' on each vault in Management (rules, hooks, the MCP server)."
    }
}

function Show-StepsWithoutConfiguration([string[]]$installed) {
    Write-Host "Configuration isn't installed, so the settings are changed elsewhere:"
    Write-Host "      AI providers: pwsh scripts/Set-AiProviders.ps1 (what you skipped above; agents run once their provider is connected)."

    if ("mcp" -in $installed) {
        Write-Host "      The other settings (Azure DevOps, integrations, data access): the MCP tools, settings_get lists them."
    }

    Write-Host "      Or run scripts/install.ps1 again with config in -Apps."
}

$VaultPaths = @($Vaults | ForEach-Object { ConvertTo-HostPath $_ })
$VaultsRoot = Get-VaultsRoot $VaultPaths
$AppsGiven = $PSBoundParameters.ContainsKey("Apps")
$RequestedApps = Get-RequestedApps

Assert-Docker

if (-not $SkipUpdateTask -and -not (Test-UpdaterGitClone)) {
    $SkipUpdateTask = [switch]$true
}

# The release's own install script carries on: the files it installs may differ from the ones this run started with.
if (Switch-ToReleaseBranch) {
    & $PSCommandPath @PSBoundParameters

    return
}

New-EnvFile
Initialize-ServiceToken $EnvFile
Add-UpdaterToken
& (Join-Path $PSScriptRoot 'Set-DesktopChatHistory.ps1')
Assert-VaultsRoot
$ChosenApps = Select-Apps
Add-MissingSkillsPath
Set-DevHubInstallation -Names $ChosenApps -EnvFile $EnvFile -RequestedStore $DevSecretsStore -RepoRoot $AgentToolsRoot -StoreInReposRootAllowed $AllowStoreInReposRoot -RestartAllowed $AllowDevHubRestart
New-HostFolders
New-ExternalVolumes
Stop-UninstalledApps
Start-Stack

$api = "http://127.0.0.1:$(Read-EnvValue 'POWERLOOM_PORT')"

Wait-Api $api

Complete-Installation $api $VaultPaths
