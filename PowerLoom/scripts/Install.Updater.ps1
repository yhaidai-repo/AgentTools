# The install's part in the self-update (README "Updates"): a fresh clone moves to the release branch before anything is
# built, an .env from an earlier install gets the updater's key, and the "PowerLoom Updater" task is registered. Loaded by
# install.ps1, whose variables ($PowerLoomRoot, $ReleaseBranch, $SkipUpdateTask, $ExistingInstall, $EnvFile) these
# functions read; needs Deployment.Release.ps1.

# True when it switched. Only a first install is switched: an existing install keeps its branch, and the Update button
# moves it to the release (user decision 2026-11-29). A developer's checkout (another branch, or local changes) is never
# switched: Register-UpdateTask.ps1 warns instead.
function Switch-ToReleaseBranch {
    if ($SkipUpdateTask -or $ExistingInstall -or -not (Test-FreshClone)) {
        return $false
    }

    git -C $PowerLoomRoot fetch --quiet origin $ReleaseBranch 2>$null

    if ($LASTEXITCODE -ne 0) {
        Write-Warning "The remote has no $ReleaseBranch branch yet: this install stays on $(Get-CheckoutBranch $PowerLoomRoot) and gets no updates until it exists and you run 'git switch $ReleaseBranch'."

        return $false
    }

    if (@(Get-UnpushedCommits $PowerLoomRoot $ReleaseBranch).Count -gt 0) {
        Write-Warning "The local $ReleaseBranch branch has commits origin/$ReleaseBranch doesn't: this install stays on $(Get-CheckoutBranch $PowerLoomRoot). Push or remove them, then run 'git switch $ReleaseBranch'."

        return $false
    }

    # At origin's release even when a stale local release branch exists.
    git -C $PowerLoomRoot switch --quiet --track -C $ReleaseBranch "origin/$ReleaseBranch"

    if ($LASTEXITCODE -ne 0) {
        throw "Could not switch the checkout to $ReleaseBranch."
    }

    Write-Host "Checkout switched to $ReleaseBranch, the branch PowerLoom updates from."

    return $true
}

# An .env from an earlier install has no updater key yet; the stack the install starts next reads it.
function Add-UpdaterToken {
    if (-not $SkipUpdateTask) {
        Initialize-UpdaterToken $EnvFile | Out-Null
    }
}

function Test-FreshClone {
    $current = Get-CheckoutBranch $PowerLoomRoot

    return $current -and $current -ne $ReleaseBranch -and $current -eq (Get-RemoteDefaultBranch $PowerLoomRoot) -and -not (Test-TrackedChanges $PowerLoomRoot)
}

# The updater fetches and fast-forwards a git clone: a copy without git or .git installs without the release switch and
# the task, with the skills folder as it is.
function Test-UpdaterGitClone {
    if (Test-GitCheckout $PowerLoomRoot) {
        return $true
    }

    Write-Warning "The updater needs a git clone: this copy has no git or no .git, so it isn't switched to $ReleaseBranch and gets no PowerLoom Updater task. The stack installs with the skills folder as it is."

    return $false
}

# A task that runs this checkout's Update-PowerLoom.ps1 keeps its settings (signature check), except a tick interval from
# before the one-minute schedule, which is re-registered; a missing task is registered, and one that runs another
# checkout's script is replaced. needs Deployment.UpdateSchedule.ps1.
function Register-Updater {
    if ($SkipUpdateTask) {
        return
    }

    $script = Get-UpdaterTaskScript

    if ($script -and (Test-SamePath $script (Join-Path $PSScriptRoot "Update-PowerLoom.ps1")) -and -not (Test-UpdateScheduleStale)) {
        Write-Host "PowerLoom Updater task exists: kept."

        return
    }

    if ($script -and -not (Test-SamePath $script (Join-Path $PSScriptRoot "Update-PowerLoom.ps1"))) {
        Write-Host "PowerLoom Updater task ran ${script}: replaced with this checkout's."
    }

    Add-UpdaterTask
}

function Add-UpdaterTask {
    & (Join-Path $PSScriptRoot "Register-UpdateTask.ps1") -Branch $ReleaseBranch
}

# The script the task runs ("" without a task): its action is conhost --headless pwsh ... -File "<script>" ...
function Get-UpdaterTaskScript {
    $task = Get-ScheduledTask -TaskName "PowerLoom Updater" -ErrorAction SilentlyContinue

    if (-not $task) {
        return ""
    }

    $arguments = "$($task.Actions[0].Arguments)"

    return $arguments -match '-File "([^"]+)"' ? $Matches[1] : $arguments
}

function Test-SamePath([string]$Path, [string]$Other) {
    return [IO.Path]::GetFullPath($Path) -ieq [IO.Path]::GetFullPath($Other)
}
