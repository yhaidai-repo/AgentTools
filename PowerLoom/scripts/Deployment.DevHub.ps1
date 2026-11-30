# DevHub, the installer's host-side choice (user decision 2026-11-27): it runs on this PC, not in Docker, started without
# a window at logon by a scheduled task of the current user. PowerLoom's .env gets its address and token, the default of
# every vault that saved none of its own. Needs Deployment.Apps.ps1 and install.ps1's path and health functions.

. (Join-Path $PSScriptRoot '..' '..' 'DevHub' 'DevHub.Host.ps1')

function Set-DevHubInstallation([string[]]$Names, [string]$EnvFile, [string]$RequestedStore, [string]$RepoRoot, [bool]$StoreInReposRootAllowed, [bool]$RestartAllowed) {
    if ('devhub' -notin $Names) {
        Uninstall-DevHub $EnvFile

        return
    }

    $store = Select-DevSecretsStore $EnvFile $RequestedStore $RepoRoot $StoreInReposRootAllowed

    Install-DevHub $EnvFile $store $RestartAllowed
}

# A running DevHub that is already what this run would set up is left alone: a restart stops its stacks. $MayAsk false (an
# update, which has nobody to answer): a restart that would stop running stacks isn't done, instead of asked about.
function Install-DevHub([string]$EnvFile, [string]$Store, [bool]$RestartAllowed, [bool]$MayAsk = $true) {
    Assert-DotNet
    Initialize-DevSecretsStore $Store
    $reference = New-DevHubReference $Store (Get-HubToken $Store)
    $plan = New-DevHubTaskPlan $Store (Get-DevHubStartScript) ([Security.Principal.WindowsIdentity]::GetCurrent().Name)

    if (Test-DevHubUnchanged $EnvFile $reference $plan) {
        Set-StoreVariable $Store
        Write-Host "DevHub is unchanged and running: left as it is."

        return
    }

    # The running DevHub has the last run's token; one started by hand has the store's.
    $runningToken = (Get-SavedDevHubToken $EnvFile) ?? $reference.DEVHUB_TOKEN

    if (-not (Confirm-DevHubRestart $runningToken $RestartAllowed $MayAsk)) {
        Write-Warning "DevHub and its .env values are left as they were: run this script again once its stacks are done, or with -AllowDevHubRestart."

        return
    }

    Set-StoreVariable $Store
    Restart-DevHubFrom $plan $runningToken
    Save-DevHubReference $EnvFile $reference
    Write-Host "DevHub runs and starts at logon (scheduled task '$DevHubTaskName', store $Store)."
}

# A restart stops the running one first: it holds the files the build writes.
function Restart-DevHubFrom($Plan, [string]$RunningToken) {
    Show-OtherDevHubTaskWarning (Get-DevHubStartScript)
    Stop-RunningDevHub $RunningToken
    Assert-DevHubPortFree $DevHubDefaultPort
    Build-DevHub
    Start-DevHubAtLogon $Plan
}

# Only what was installed: a DevHub someone starts by hand on a PC that never chose it is left alone.
function Uninstall-DevHub([string]$EnvFile) {
    if (-not (Test-DevHubInstalled $EnvFile)) {
        return
    }

    Stop-RunningDevHub (Get-SavedDevHubToken $EnvFile)
    Remove-DevHubTask
    Clear-DevHubReference $EnvFile
    Write-Host "DevHub stopped and its logon task removed; the dev-secrets store stays."
}

function Assert-DotNet {
    if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
        throw "DevHub needs the .NET SDK: install it, or leave devhub out of -Apps."
    }
}

# $MayAsk false (an update, which has nobody to ask): a new store goes to the default folder and one inside the repos
# folder is refused instead of asked about.
function Select-DevSecretsStore([string]$EnvFile, [string]$RequestedStore, [string]$RepoRoot, [bool]$InReposRootAllowed, [bool]$MayAsk = $true) {
    $reposRoot = Get-ReposRootFolder $EnvFile
    $default = Get-DefaultDevSecretsStore $RepoRoot $reposRoot $HOME
    $store = Resolve-DevSecretsStore $RequestedStore (Get-KnownDevSecretsStores $EnvFile $RepoRoot $default) $default $MayAsk

    Assert-StoreOutsideReposRoot $store $reposRoot $InReposRootAllowed $MayAsk

    return $store
}

# The folders a store may already be in: the configured one, the last run's, beside the repository, the new default.
function Get-KnownDevSecretsStores([string]$EnvFile, [string]$RepoRoot, [string]$Default) {
    $text = Get-Content -Raw $EnvFile

    return @($env:DEV_SECRETS_VALUES_DIR, (Get-UserStoreVariable), (Get-EnvLineValue $text 'DEVHUB_STORE'), (Get-StoreBesideRepo $RepoRoot), $Default)
}

# The store that exists already, or $null: the answer an update can use without asking where to create one.
function Find-KnownDevSecretsStore([string]$EnvFile, [string]$RepoRoot) {
    $default = Get-DefaultDevSecretsStore $RepoRoot (Get-ReposRootFolder $EnvFile) $HOME
    $existing = Get-KnownDevSecretsStores $EnvFile $RepoRoot $default | Where-Object { $_ -and (Test-DevSecretsStore $_) } | Select-Object -First 1

    return $existing ? (ConvertTo-HostPath $existing) : $null
}

# As compose reads it: a relative REPOS_ROOT starts at the folder of .env. "" while .env has none.
function Get-ReposRootFolder([string]$EnvFile) {
    $root = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'REPOS_ROOT'

    if (-not $root) {
        return ""
    }

    return ConvertTo-HostPath ([IO.Path]::GetFullPath($root, (Split-Path -Parent ([IO.Path]::GetFullPath($EnvFile)))))
}

# Outside the folder the containers mount as /repos, so agents can't read the secrets: beside the repository's parent
# folder, else (that would be on a drive root, or still inside the repos folder) in the user's profile.
function Get-DefaultDevSecretsStore([string]$RepoRoot, [string]$ReposRoot, [string]$UserHome) {
    $grandparent = Get-GrandparentFolder $RepoRoot
    $beside = "$grandparent/dev-secrets"

    if ($grandparent -and -not (Test-DriveRoot $grandparent) -and -not (Test-PathInside $beside $ReposRoot)) {
        return $beside
    }

    return "$(ConvertTo-HostPath $UserHome)/.powerloom/dev-secrets"
}

# "" when the folder has none.
function Get-GrandparentFolder([string]$path) {
    $parent = Split-Path -Parent $path

    if (-not $parent -or -not (Split-Path -Parent $parent)) {
        return ""
    }

    return ConvertTo-HostPath (Split-Path -Parent $parent)
}

# Both sides in one form first: slashes, a trailing slash and the case must not hide that one folder holds the other.
function Test-PathInside([string]$path, [string]$folder) {
    if (-not $folder) {
        return $false
    }

    return "$(ConvertTo-HostPath $path)/".StartsWith("$(ConvertTo-HostPath $folder)/", [StringComparison]::OrdinalIgnoreCase)
}

# Where a store set up before it had to be configured usually is; only looked at, never assumed by DevHub itself.
function Get-StoreBesideRepo([string]$RepoRoot) {
    return "$(ConvertTo-HostPath (Split-Path -Parent $RepoRoot))/dev-secrets"
}

# DevHub and its scripts have no default store: they read this variable. New terminals see it; this one gets it at once.
function Set-StoreVariable([string]$Store) {
    Set-UserStoreVariable $Store
    $env:DEV_SECRETS_VALUES_DIR = $Store
    Write-Host "DEV_SECRETS_VALUES_DIR set to $Store for your account (open a new terminal to use it there)."
}

function Get-UserStoreVariable {
    return [Environment]::GetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', 'User')
}

function Set-UserStoreVariable([string]$Store) {
    [Environment]::SetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', $Store, 'User')
}

# -DevSecretsStore, else the first of the known folders that holds a store (the configured one, the last run's, beside the
# repository, the new default), else a new one at the folder the user names.
function Resolve-DevSecretsStore([string]$Requested, [string[]]$Known, [string]$Default, [bool]$MayAsk = $true) {
    if ($Requested) {
        return ConvertTo-HostPath $Requested
    }

    $existing = $Known | Where-Object { $_ -and (Test-DevSecretsStore $_) } | Select-Object -First 1

    if ($existing) {
        return ConvertTo-HostPath $existing
    }

    return $MayAsk ? (Read-DevSecretsStore $Default) : $Default
}

function Read-DevSecretsStore([string]$Default) {
    $answer = Read-Host "Folder for a new dev-secrets store (Enter: $Default)"

    if ([string]::IsNullOrWhiteSpace($answer)) {
        return $Default
    }

    return ConvertTo-HostPath $answer.Trim()
}

# The containers mount REPOS_ROOT, so agents can read a store inside it, the token every vault now uses by default too.
function Assert-StoreOutsideReposRoot([string]$Store, [string]$ReposRoot, [bool]$Allowed, [bool]$MayAsk = $true) {
    if (-not (Test-PathInside $Store $ReposRoot)) {
        return
    }

    Write-Warning "The dev-secrets store $Store is inside REPOS_ROOT ($ReposRoot), which PowerLoom's containers mount read-only: agents can read its secrets and DevHub's token. Moving the store outside the repos folder is recommended."

    if ($Allowed -or ($MayAsk -and (Read-Confirmation "Use this store anyway?"))) {
        return
    }

    throw "DevHub wasn't installed: move the store $Store outside $ReposRoot (recommended) and pass -DevSecretsStore, or pass -AllowStoreInReposRoot."
}

# Only a typed "yes" counts; a shell that can't ask (-NonInteractive) answers no.
function Read-Confirmation([string]$Question) {
    try {
        return "$(Read-Host "$Question Type yes to go on")".Trim() -eq 'yes'
    }
    catch {
        return $false
    }
}

# A restart stops every running stack: asked first, unless -AllowDevHubRestart.
function Confirm-DevHubRestart([string]$Token, [bool]$Allowed, [bool]$MayAsk = $true) {
    $running = @(Get-DevHubRunningProjects $DevHubDefaultPort $Token)

    if ($Allowed -or $running.Count -eq 0) {
        return $true
    }

    if (-not $MayAsk) {
        return $false
    }

    return Read-Confirmation "DevHub has to restart, which stops its running stacks ($($running -join ', ')). Restart it now?"
}

function Get-DevHubStartScript {
    return [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..' '..' 'DevHub' 'Start-DevHub.ps1'))
}

# What registering the task does, as data: the tests check it without touching the Task Scheduler.
function New-DevHubTaskPlan([string]$Store, [string]$StartScript, [string]$User) {
    $stackFolder = $env:LOCAL_STACK_DIR ? $env:LOCAL_STACK_DIR : (Join-Path $Store 'stack')

    return [pscustomobject]@{
        TaskName    = $DevHubTaskName
        Description = "Starts PowerLoom's DevHub at logon ($StartScript)."
        User        = $User
        Log         = Get-DevHubLogPath $stackFolder
        # conhost --headless opens no window; pwsh -WindowStyle Hidden still flashes one, and Windows Terminal ignores it.
        # pwsh by name: the path of an installed PowerShell can carry its version, which an update changes.
        Execute     = "conhost.exe"
        Argument    = "--headless pwsh.exe -NoProfile -NonInteractive -File `"$StartScript`" -Store `"$Store`" -Log"
    }
}

function Register-DevHubTask($Plan) {
    $action = New-ScheduledTaskAction -Execute $Plan.Execute -Argument $Plan.Argument
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $Plan.User
    $principal = New-ScheduledTaskPrincipal -UserId $Plan.User -LogonType Interactive -RunLevel Limited
    # No time limit: by default the Task Scheduler ends a task after three days.
    $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

    Register-ScheduledTask -TaskName $Plan.TaskName -Description $Plan.Description -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
}

# Started through the task, the same way as at the next logon.
function Start-DevHubAtLogon($Plan) {
    Register-DevHubTask $Plan
    Start-ScheduledTask -TaskName $Plan.TaskName
    Wait-Api "http://127.0.0.1:$DevHubDefaultPort" "DevHub didn't answer on port $DevHubDefaultPort; see $($Plan.Log)."
}

# Another checkout's task is taken over: said, since that checkout's DevHub stops being the one that runs.
function Show-OtherDevHubTaskWarning([string]$StartScript) {
    $existing = Get-DevHubTaskStartScript

    if ($existing -and [IO.Path]::GetFullPath($existing) -ne $StartScript) {
        Write-Warning "The scheduled task '$DevHubTaskName' started DevHub from $existing; it starts $StartScript from now on."
    }
}

function Remove-DevHubTask {
    if (Test-DevHubTask) {
        Unregister-ScheduledTask -TaskName $DevHubTaskName -Confirm:$false
    }
}

function Test-DevHubTaskMatches($Plan) {
    $task = Get-ScheduledTask -TaskName $Plan.TaskName -ErrorAction SilentlyContinue

    return [bool]$task -and $task.Actions[0].Execute -eq $Plan.Execute -and $task.Actions[0].Arguments -eq $Plan.Argument
}

function Test-DevHubUnchanged([string]$EnvFile, [System.Collections.IDictionary]$Reference, $Plan) {
    return (Test-EnvHolds (Get-Content -Raw $EnvFile) $Reference) -and (Test-DevHubTaskMatches $Plan) -and
        [bool](Get-DevHubProcesses) -and (Test-Api "http://127.0.0.1:$DevHubDefaultPort")
}

function Test-EnvHolds([string]$Text, [System.Collections.IDictionary]$Values) {
    return @($Values.Keys | Where-Object { (Get-EnvLineValue $Text $_) -cne $Values[$_] }).Count -eq 0
}

function Test-DevHubInstalled([string]$EnvFile) {
    return (Test-DevHubTask) -or ('devhub' -in (Get-InstalledHostChoices (Get-Content -Raw $EnvFile)))
}

# $null while .env has none.
function Get-SavedDevHubToken([string]$EnvFile) {
    $token = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'DEVHUB_TOKEN'

    return $token ? $token : $null
}

# What the running DevHub is started from: its sources, the scripts that start it, and this script, which sets up the task.
function Get-DevHubBuildStamp([string]$ToolFolder) {
    $lines = Get-DevHubBuildFiles $ToolFolder | ForEach-Object { "$([IO.Path]::GetRelativePath($ToolFolder, $_)):$((Get-FileHash -LiteralPath $_).Hash)" }
    $bytes = [Text.Encoding]::UTF8.GetBytes(($lines | Sort-Object) -join "`n")

    return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
}

function Get-DevHubBuildFiles([string]$ToolFolder) {
    $service = Join-Path $ToolFolder 'DevHub'
    $sources = Get-ChildItem -LiteralPath $service -Recurse -File | Where-Object { [IO.Path]::GetRelativePath($service, $_.FullName) -notmatch '^(bin|obj)[\\/]' }
    $shared = Get-ChildItem -Path (Join-Path $ToolFolder '*') -File -Include *.ps1, Directory.*.props, nuget.config

    return @($sources | ForEach-Object FullName) + @($shared | ForEach-Object FullName) + @($PSCommandPath)
}

function Assert-DevHubPortFree([int]$Port) {
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
        throw "Something else listens on port $Port (a DevHub started from another folder?): stop it and run this script again."
    }
}

# The address as the containers reach this PC.
function Get-DevHubUrl([int]$Port) {
    return "http://host.docker.internal:$Port"
}

# What .env holds for the installed DevHub: the containers get its address and token, the rest is for this script.
function New-DevHubReference([string]$Store, [string]$Token) {
    return [ordered]@{
        DEVHUB_URL       = Get-DevHubUrl $DevHubDefaultPort
        DEVHUB_TOKEN     = $Token
        DEVHUB_STORE     = $Store
        DEVHUB_BUILD     = Get-DevHubBuildStamp (Split-Path -Parent (Get-DevHubStartScript))
        DEVHUB_INSTALLED = "true"
    }
}

function Save-DevHubReference([string]$EnvFile, [System.Collections.IDictionary]$Reference) {
    Set-Content -Path $EnvFile -Value (Set-EnvValues -Text (Get-Content -Raw $EnvFile) -Values $Reference) -NoNewline
}

# Clears only the installer's own default: an address and token someone else put there stay. The store stays named.
function Clear-DevHubReference([string]$EnvFile) {
    $text = Get-Content -Raw $EnvFile

    if ('devhub' -notin (Get-InstalledHostChoices $text)) {
        return
    }

    $empty = [ordered]@{ DEVHUB_URL = ""; DEVHUB_TOKEN = ""; DEVHUB_BUILD = ""; DEVHUB_INSTALLED = "" }

    Set-Content -Path $EnvFile -Value (Set-EnvValues -Text $text -Values $empty) -NoNewline
}
