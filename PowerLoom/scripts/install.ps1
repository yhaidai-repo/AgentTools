# Installs PowerLoom on a Windows PC with Docker Desktop (user decision 2026-10-24) and brings an existing install up to
# its checkout's code (user request 2026-11-29). Safe to run again: every step keeps what is already there (.env, folders,
# the database volume, vaults, the updater task).
# The agents and their prompts need no step: the agent-runner adds every built-in agent with the prompt files shipped in
# the code when it starts. Each vault added here gets the vault review schedule (daily, 06:00 UTC) from Add vault.
#
# First install, from the folder this repository was cloned into (asks for the vault folders when -Vaults isn't given):
#   pwsh scripts/install.ps1 [-Vaults <folder>/<vault>,<folder>/<other vault>] [-ReposRoot <folder>] [-SkillsPath <folder>]
#       [-Apps management,flow,config,mcp,sandbox,browser,observability,devhub] [-DevSecretsStore <folder>]
#       [-AllowStoreInReposRoot] [-AllowDevHubRestart] [-ClaudeToken <token>] [-ConnectCodex]
#       [-ChatApp claude-desktop|codex-desktop] [-SkipProviders] [-SkipUpdateTask]
# Updating an existing install (an .env, the stack's containers or the database volume are there), no parameters needed:
#   git pull
#   pwsh scripts/install.ps1
#   Later updates come from the Update button in the web.
#
# No path is assumed: every one comes from a parameter or from where this repository was cloned.
# -Vaults: the vault folders, full paths. PowerLoom mounts one vaults root, so they must share one parent folder (not a drive root); it
#   becomes VAULTS_ROOT, and PowerLoom's own backlog vault is created next to them. A missing folder is created from
#   PowerLoom's templates (your notes aren't copied). `-Vaults a,b` and `-Vaults "a,b"` both work, from pwsh and from a
#   PowerShell prompt (.\scripts\install.ps1); paths with spaces go in one quoted value:
#   -Vaults "E:/My Vaults/a,E:/My Vaults/b". An existing install without it reuses its vaults: those of the running
#   PowerLoom, else of its database, else the folders in VAULTS_ROOT that look like vaults (AGENTS.md or .obsidian
#   inside, minus VAULTS_EXCLUDE); the script says which. The first source that answers decides.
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
#   providers sets and changes the same later. An existing install runs it only while PowerLoom says no provider is
#   connected, or for a provider parameter.
# The checkout: a first install on a fresh clone (the remote's default branch, no local changes) is switched to the
#   release branch before anything is built, since that is what the PowerLoom Updater follows. An existing install keeps
#   its branch: the Update button moves it to the release. Any other branch is kept, with a warning.
# The "PowerLoom Updater" scheduled task (Register-UpdateTask.ps1) checks the release branch and updates PowerLoom when
#   Update is clicked in the web. .env gets its key before the stack is built, and the task is registered when missing (an
#   install from before the updater gets it); one that runs this checkout's Update-PowerLoom.ps1 keeps its settings,
#   one that runs another checkout's is replaced.
# -SkipUpdateTask: no updater task and no switch to the release branch; run Register-UpdateTask.ps1 later.
# No value binds by its position: a stray one (a second -Vaults path after a space) fails instead of becoming -ReposRoot.
[CmdletBinding(PositionalBinding = $false)]
param(
    [string[]]$Vaults,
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
$DatabaseVolume = "adoa_pgdata"
$ExternalVolumes = @($DatabaseVolume, "adoa_repo-cache")
$BacklogVault = "powerloom-backlog"
$HealthAttempts = 60
$ClaudeSkills = Join-Path $HOME ".claude/skills"
$ReleaseBranch = "release"

. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Install.Updater.ps1"
. "$PSScriptRoot/Install.Existing.ps1"
. "$PSScriptRoot/Install.NextSteps.ps1"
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

# Only a first install picks on the checklist. An existing install keeps its choice in .env, and one from before the
# choice gets every app (user decision 2026-11-08, as deploy-web.ps1 reads it); -Apps changes it.
function Get-ChosenApps {
    if ($AppsGiven) {
        return $RequestedApps
    }

    $installed = Get-InstalledChoices (Get-Content -Raw $EnvFile)

    if ($ExistingInstall) {
        return $installed
    }

    return Read-AppChecklist $installed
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
    Show-NextSteps $api
}

# Optional; a provider that can't be set up here (no token, Codex sign-in failed) is set in Settings later.
function Set-Providers([string]$api) {
    if ($SkipProviders -or -not (Test-ProvidersAsked $api)) {
        return
    }

    $options = @{ Api = $api; ClaudeToken = $ClaudeToken; ConnectCodex = $ConnectCodex }

    if ($ChatApp) {
        $options.ChatApp = $ChatApp
    }

    & (Join-Path $PSScriptRoot "Set-AiProviders.ps1") @options
}

$AppsGiven = $PSBoundParameters.ContainsKey("Apps")
$RequestedApps = Get-RequestedApps

Assert-Docker

$ExistingInstall = Test-ExistingInstall
$VaultPaths = Resolve-VaultPaths $Vaults
$VaultsRoot = Get-VaultsRoot $VaultPaths

if (-not $SkipUpdateTask -and -not (Test-UpdaterGitClone)) {
    $SkipUpdateTask = [switch]$true
}

# The release's own install script carries on: the files it installs may differ from the ones this run started with.
if (Switch-ToReleaseBranch) {
    $handOver = Get-HandOverParameters $PSBoundParameters $VaultPaths
    & $PSCommandPath @handOver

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
