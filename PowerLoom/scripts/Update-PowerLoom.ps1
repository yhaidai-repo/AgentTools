# PowerLoom's self-update (user decision 2026-11-27), run every minute by the "PowerLoom Updater" scheduled task
# (Register-UpdateTask.ps1). A tick only asks the API whether an update was requested (user decision 2026-12-01: a click
# starts within a minute) and starts the release check at most every 15 minutes, as a worker process of its own (-Worker,
# Deployment.UpdateWorker.ps1), so a long update never holds up the ticks. That check fetches the release branch and tells PowerLoom whether this checkout is behind it; once
# someone has clicked Update in the web's popup, it fast-forwards the checkout and redeploys every app container with
# deploy-web.ps1, which first lets the agent runs in progress finish (no new run starts meanwhile).
# A checkout on the release branch or on main is checked against the release branch (user decision 2026-11-29: a PC
# updated to main gets the release from there); any other checkout (a developer's) is left alone. An update from main
# switches the checkout to a local release branch at the release's commit, tracking origin/release, so main needn't be
# its ancestor; main stays where it was, for going back.
# Releases (user decision 2026-12-03): every published release is a branch "releases/<version>" and "release" is the pointer
# this script follows (Publish-Release.ps1). The pointer may move back to an earlier release; the update then switches the
# checkout to it, as long as every commit it leaves is on a published version branch (fetched with the release). A commit
# on no remote branch still stops the update.
# Trust: whoever can push the release branch runs code on every PowerLoom that follows it. -VerifySignatures accepts
# only commits signed with a key this PC's git trusts.
# New choices (user decision 2026-12-01): a check also reports the apps and options the release lists in
# scripts/install-choices.json that this install was never asked about (INSTALL_CHOICES_OFFERED in .env) and doesn't have; the
# popup asks, the API answers the check with the names ticked, Apply-InstallChoices.ps1 of the release applies them before the
# build, and once the update worked every choice it offered is recorded as offered, ticked or not.
#
#   pwsh scripts/Update-PowerLoom.ps1 [-Branch release] [-MainBranch main] [-WaitMinutes 240] [-VerifySignatures] [-Worker]
param(
    [string]$Branch = "release",
    [string]$MainBranch = "main",
    [int]$WaitMinutes = 240,
    [switch]$VerifySignatures,
    # The check (and the update) a tick starts; without it the run is a tick.
    [switch]$Worker
)

$ErrorActionPreference = "Stop"

$PowerLoomRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $PowerLoomRoot ".env"
$LogFolder = Join-Path $PowerLoomRoot "logs"
# Written before an update changes anything and removed when it is over: one still there at a check was cut off.
$PendingFile = Join-Path $LogFolder "update-pending.json"
# Longer than the worker's 6-hour limit (Deployment.UpdateWorker.ps1): an updater still alive after this is hung, not updating.
$MaxPendingAge = New-TimeSpan -Hours 7
$MigrationsFolder = "src/PowerLoom.Persistence/Migrations"
# The release's own script (the checkout is the release's once it has moved) that applies the choices ticked in the popup.
$ApplyChoicesScript = Join-Path $PSScriptRoot "Apply-InstallChoices.ps1"
$DefaultApiPort = "5180"
# When the last release check ran and when an unreachable API was last logged, so the ticks in between stay silent.
$CheckStateFile = Join-Path $LogFolder "update-check-state.json"
$RequestProbeSeconds = 10
# After a failed update the API may still be starting (or going back to its previous image): a report is tried for two
# minutes before the updater gives up, and the API then settles the update at the next check.
$ReportAttempts = 12
$ReportRetrySeconds = 10

. "$PSScriptRoot/Deployment.Apps.ps1"
. "$PSScriptRoot/Deployment.AppContainers.ps1"
. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.SkillEdits.ps1"
. "$PSScriptRoot/Deployment.Maintenance.ps1"
. "$PSScriptRoot/Deployment.OptionServices.ps1"
. "$PSScriptRoot/Deployment.ReleaseNotes.ps1"
. "$PSScriptRoot/Deployment.ReleaseVersion.ps1"
. "$PSScriptRoot/Deployment.UpdateChoices.ps1"
. "$PSScriptRoot/Deployment.UpdateSchedule.ps1"
. "$PSScriptRoot/Deployment.UpdateWorker.ps1"

function Get-ApiUrl {
    $port = Get-EnvLineValue (Get-Content -Raw $EnvFile) "POWERLOOM_PORT"

    return "http://127.0.0.1:$(if ($port) { $port } else { $DefaultApiPort })"
}

# Two keys: the API refuses any write without the service token every PowerLoom caller sends, and the update reports
# without the updater's own one, which only this script and the API have.
function Send-Report([string]$path, [hashtable]$body) {
    $json = ConvertTo-Json $body -Depth 4 -Compress
    $headers = (Get-ServiceTokenHeaders $EnvFile) + @{ "X-PowerLoom-Updater-Token" = $UpdaterToken }

    return Invoke-RestMethod -Method Put -Uri "$Api$path" -Headers $headers -ContentType "application/json" -Body $json -TimeoutSec 30
}

# True when PowerLoom took the report.
function Send-ReportReliably([string]$path, [hashtable]$body) {
    $attempt = 1
    $isSent = Test-ReportSent $path $body

    while (-not $isSent -and $attempt -lt $ReportAttempts) {
        Start-Sleep -Seconds $ReportRetrySeconds
        $attempt++
        $isSent = Test-ReportSent $path $body
    }

    if (-not $isSent) {
        Write-Warning "PowerLoom didn't take the report to $path after $ReportAttempts attempts; its next check settles the update."
    }

    return $isSent
}

function Test-ReportSent([string]$path, [hashtable]$body) {
    try {
        Send-Report $path $body | Out-Null

        return $true
    }
    catch {
        Write-Warning "Report to $path failed: $($_.Exception.Message)"

        return $false
    }
}

function Send-Progress([string]$phase, [string]$message) {
    Write-Host "Update ${phase}: $message"
    Send-ReportReliably "/api/update/progress" @{ phase = $phase; message = $message } | Out-Null
}

function Get-ReleaseCheck {
    Invoke-GitIn $PowerLoomRoot @("fetch", "--quiet", "origin", $Branch, "+refs/heads/$($VersionBranchPrefix)*:refs/remotes/origin/$($VersionBranchPrefix)*") | Out-Null

    $check = @{
        branch = $Branch
        currentCommit = Invoke-GitIn $PowerLoomRoot @("rev-parse", "HEAD") | Select-Object -First 1
        latestCommit = Invoke-GitIn $PowerLoomRoot @("rev-parse", "origin/$Branch") | Select-Object -First 1
        commitsBehind = Get-CommitsBehind
        releaseNotes = @(Get-NewReleaseNotes $PowerLoomRoot $Branch)
        latestVersion = Read-ReleaseVersion $PowerLoomRoot "origin/$Branch"
    }

    $check.newChoices = @(Get-NewChoiceOffers $check)

    return $check
}

# The commits origin/release has that HEAD lacks. A pointer moved back to an earlier published release has none, yet the
# checkout differs from it: that is one update (a move back), not "up to date".
function Get-CommitsBehind {
    $behind = [int](Invoke-GitIn $PowerLoomRoot @("rev-list", "--count", "HEAD..origin/$Branch") | Select-Object -First 1)

    if ($behind -gt 0 -or -not (Test-MovedBack)) {
        return $behind
    }

    return 1
}

# origin/release is not HEAD, and every commit HEAD has beyond it is on a published version branch.
function Test-MovedBack {
    $head = Invoke-GitIn $PowerLoomRoot @("rev-parse", "HEAD") | Select-Object -First 1
    $pointer = Invoke-GitIn $PowerLoomRoot @("rev-parse", "origin/$Branch") | Select-Object -First 1

    return $head -ne $pointer -and @(Get-UnpublishedCommits $PowerLoomRoot "HEAD" $Branch).Count -eq 0
}

# A check that fails (no network, a revoked sign-in) is reported too, so the popup can say that checks fail.
function Get-CheckReport {
    try {
        return Get-ReleaseCheck
    }
    catch {
        return @{ branch = $Branch; problem = $_.Exception.Message }
    }
}

function Get-ShortCommit([string]$commit) {
    return $commit.Substring(0, 7)
}

function Assert-NoLocalChanges {
    if (Test-TrackedChanges $PowerLoomRoot) {
        throw "The PowerLoom checkout has local changes; commit or discard them, then update again."
    }
}

# The Skills page's edits stay where they are (Deployment.SkillEdits.ps1); one the release would overwrite stops it.
function Assert-NoSkillCollisions([string]$target) {
    $collisions = Get-SkillCollisions $PowerLoomRoot $target

    if ($collisions.Count -gt 0) {
        throw (Format-SkillCollisions $collisions)
    }
}

# Going back runs the previous API on a database the new one migrated. EF ignores migrations it doesn't know, which
# holds while a release's migrations only add; the names of the ones that drop, rename or alter go into a failure's
# message, since the previous version may not run on them.
function Get-UnsafeMigrations([string]$target) {
    try {
        $added = Get-GitPaths $PowerLoomRoot @("diff", "--name-only", "--relative", "--diff-filter=A", "HEAD", $target, "--", $MigrationsFolder)
        $migrations = @($added | Where-Object { $_ -like "*.cs" -and $_ -notlike "*.Designer.cs" -and $_ -notlike "*ModelSnapshot.cs" })

        return @($migrations | Where-Object { Test-UnsafeMigration $target $_ } | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) })
    }
    catch {
        Write-Warning "Could not read the release's migrations: $($_.Exception.Message)"

        return @()
    }
}

# Only Up(): a migration's Down() drops what its Up() adds.
function Test-UnsafeMigration([string]$target, [string]$path) {
    $text = (Invoke-GitIn $PowerLoomRoot @("show", "$($target):./$path")) -join "`n"
    $up = [regex]::Match($text, '(?s)void Up\(.*?(?=void Down\(|\z)').Value

    return $up -match 'migrationBuilder\.(Drop|Rename|AlterColumn)'
}

function Format-MigrationWarning([string[]]$names) {
    if ($names.Count -eq 0) {
        return ""
    }

    return " This release's database migrations remove, rename or change existing data ($($names -join ', ')): if the previous version doesn't start on the migrated database, restore the backup taken before the update (README, Backups)."
}

# Taken before the update changes anything (user decision 2026-12-01: an update needs no manual step): a release's
# migrations may leave the database in a state the previous version can't run on. It is the backup service's own dump
# (scripts/backup.sh, same folder, same name pattern), so the pruning that keeps 14 days handles it too.
function Invoke-DatabaseBackup {
    return Resolve-BackupFile @(Invoke-OnLiveStack { Invoke-BackupContainer })
}

# The file on this PC that backup.sh's output names.
function Resolve-BackupFile([string[]]$lines) {
    $name = Get-BackupFileName $lines

    if (-not $name) {
        throw "the database backup did not report a file ($($lines -join ' '))"
    }

    return Join-Path (Get-BackupFolder) $name
}

# Runs scripts/backup.sh in a one-off container of the backup service (its image, credentials and BACKUP_PATH mount); the
# database service is started first when it isn't running.
function Invoke-BackupContainer {
    $lines = docker compose run --rm -T --entrypoint sh backup /scripts/backup.sh 2>&1

    if ($LASTEXITCODE -ne 0) {
        throw "docker compose run backup failed: $((@($lines) | Select-Object -Last 3) -join ' ')"
    }

    return $lines
}

# backup.sh's last line: "backup written: /backups/powerloom-YYYYMMDD-HHMM.dump".
function Get-BackupFileName([string[]]$lines) {
    $written = @($lines | ForEach-Object { "$_" } | Where-Object { $_ -match '^backup written: /backups/(?<name>[^/\s]+\.dump)\s*$' })

    if ($written.Count -eq 0) {
        return $null
    }

    return ([regex]::Match($written[-1], '/backups/(?<name>[^/\s]+\.dump)')).Groups["name"].Value
}

# BACKUP_PATH of .env as the backup service mounts it: relative to the PowerLoom folder, ./backups unless set.
function Get-BackupFolder {
    $path = Get-EnvLineValue (Get-Content -Raw $EnvFile) "BACKUP_PATH"

    if (-not $path) {
        $path = "./backups"
    }

    return [IO.Path]::GetFullPath($path, $PowerLoomRoot)
}

# A failed backup stops the update before the marker is written or anything moves: the reason is the update's status.
function Save-UpdateBackup {
    try {
        $file = Invoke-DatabaseBackup
    }
    catch {
        throw "The update stopped before changing anything: the database backup it takes first failed ($($_.Exception.Message)). Fix that, then update again."
    }

    Write-Host "Database backup before the update: $file"

    return $file
}

# What a failed update tells about the backup: the images are put back by itself, the database only by hand.
function Format-BackupHint([string]$file) {
    if (-not $file) {
        return ""
    }

    return " The database backup taken before the update is $file (for a manual restore, README, Backups)."
}

function Merge-Release([string]$commit) {
    $arguments = @("merge", "--ff-only", "--quiet")

    if ($VerifySignatures) {
        $arguments += "--verify-signatures"
    }

    Invoke-GitIn $PowerLoomRoot ($arguments + $commit) | Out-Null
}

# On the release branch the checkout fast-forwards, or, when the pointer moved back to an earlier release, switches to it;
# on main it switches to a local release branch at the release's commit, which needn't contain main's.
function Move-ToRelease([string]$commit) {
    if ((Get-CheckoutBranch $PowerLoomRoot) -eq $Branch -and (Test-IsAncestor "HEAD" $commit)) {
        Merge-Release $commit

        return
    }

    Switch-ToRelease $commit
}

function Test-IsAncestor([string]$ancestor, [string]$commit) {
    git -C $PowerLoomRoot merge-base --is-ancestor $ancestor $commit

    return $LASTEXITCODE -eq 0
}

# The switch would drop commits a local release branch has of its own, and a move back drops the ones beyond the earlier
# release, so both stop first unless every such commit is on a published version branch (an earlier release).
function Assert-LocalReleaseFollowsOrigin {
    $own = @(Get-UnpublishedCommits $PowerLoomRoot (Get-LocalReleaseRevision) $Branch)

    if ($own.Count -gt 0) {
        throw "The local $Branch branch has $($own.Count) commit(s) origin/$Branch doesn't ($(Get-ShortCommit $own[0])...): push or remove them, then update again."
    }
}

# What the update would leave behind: the checkout on the release branch, else the local release branch (none: HEAD, which
# main's own commits don't count for since an update from main leaves main where it was).
function Get-LocalReleaseRevision {
    git -C $PowerLoomRoot show-ref --verify --quiet "refs/heads/$Branch"

    return $(if ($LASTEXITCODE -eq 0) { "refs/heads/$Branch" } else { "origin/$Branch" })
}

# git switch keeps local edits of files the two commits share; the collision check refused any it would overwrite, and it
# refuses an untracked file the release tracks, changing nothing.
function Switch-ToRelease([string]$commit) {
    if ($VerifySignatures) {
        Invoke-GitIn $PowerLoomRoot @("verify-commit", $commit) | Out-Null
    }

    Invoke-GitIn $PowerLoomRoot @("switch", "--quiet", "-C", $Branch, $commit) | Out-Null
    Invoke-GitIn $PowerLoomRoot @("branch", "--quiet", "--set-upstream-to=origin/$Branch", $Branch) | Out-Null
}

function Invoke-Build {
    $options = Get-DeployOptions

    & (Join-Path $PSScriptRoot "deploy-web.ps1") @options -BuildOnly
}

function Invoke-Recreate {
    $options = Get-DeployOptions

    & (Join-Path $PSScriptRoot "deploy-web.ps1") @options -SkipBuild -WaitForRuns -WaitMinutes $WaitMinutes
}

# After a switch from main it still passes -BranchSwitch, which an older deploy-web.ps1 needs to accept the release's other
# binds; the current one accepts the bind changes of its own compose file whenever it deploys from the same checkout.
function Get-DeployOptions {
    $options = @{ WithApi = $true; WithRunner = $true; RollbackOnFailure = $true }
    $previousBranch = (Read-PendingUpdate).previousBranch

    if ($previousBranch -and $previousBranch -ne $Branch) {
        $options.BranchSwitch = $true
    }

    return $options
}

# Before anything changes: a list of saved images left by an earlier update must not be restored by this one.
function Save-PendingUpdate([hashtable]$check) {
    $record = @{
        previous = $check.currentCommit
        previousBranch = Get-CheckoutBranch $PowerLoomRoot
        target = $check.latestCommit
        pid = $PID
        started = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks
        written = [DateTime]::UtcNow.Ticks
    }

    Remove-SavedImages
    Write-FileAtomically $PendingFile ($record | ConvertTo-Json)
}

function Read-PendingUpdate {
    if (-not (Test-Path -LiteralPath $PendingFile)) {
        return $null
    }

    return Get-Content -Raw -LiteralPath $PendingFile | ConvertFrom-Json -AsHashtable
}

# A value the marker keeps for a later check (why the update failed, since when the runner is waited for). -KeepExisting
# leaves a value already there.
function Set-PendingField([string]$name, [object]$value, [switch]$KeepExisting) {
    $pending = Read-PendingUpdate

    if ($KeepExisting -and $pending.ContainsKey($name)) {
        return
    }

    $pending[$name] = $value
    Write-FileAtomically $PendingFile ($pending | ConvertTo-Json)
}

function Remove-PendingUpdate {
    Remove-Item -LiteralPath $PendingFile -Force -ErrorAction SilentlyContinue
}

# The checkout back on the commit the containers ran, then their images back (Restore-PreviousDeploymentSafely, which
# reads the old compose file). Null when it is done; otherwise what went wrong and what to do: the marker then stays and
# the next check tries again.
function Undo-Update([string]$previous, [string]$previousBranch) {
    $problem = Get-CheckoutRestoreProblem $previous $previousBranch

    if ($problem) {
        return $problem
    }

    $problem = Get-ImageRestoreProblem $previous $previousBranch

    if ($problem) {
        return $problem
    }

    Remove-PendingUpdate

    return $null
}

# A runner that must finish a job first is waited for as long as a deployment waits for runs (-WaitMinutes, counted from
# the check that first found it busy); then the rollback stops waiting and leaves the rest to a person.
function Get-ImageRestoreProblem([string]$previous, [string]$previousBranch) {
    $overdue = Test-RunnerWaitOverdue
    $crossing = $previousBranch -and $previousBranch -ne $Branch

    try {
        $busy = @(Invoke-OnLiveStack { Restore-PreviousDeploymentSafely -StopWaiting:$overdue -RemoveOrphans:$crossing })
    }
    catch {
        return Format-ImageRestoreProblem $previous $_.Exception.Message
    }

    if ($busy.Count -eq 0) {
        return $null
    }

    if ($overdue) {
        return Format-OverdueRunnerProblem $busy
    }

    Set-PendingField "runnerWaitSince" ([DateTime]::UtcNow.Ticks) -KeepExisting

    return "PowerLoom moved its checkout back to $(Get-ShortCommit $previous) and went back to the previous images, except $($busy -join ', '), which wait while the agent-runner finishes its job (it takes no new one meanwhile): the next check finishes going back."
}

function Test-RunnerWaitOverdue {
    $since = (Read-PendingUpdate).runnerWaitSince

    return $null -ne $since -and [DateTime]::UtcNow.Ticks - [long]$since -ge [TimeSpan]::FromMinutes($WaitMinutes).Ticks
}

# The runner is never recreated over a job it still runs; its lease is released, so it takes jobs again.
function Format-OverdueRunnerProblem([string[]]$busy) {
    return "Going back needs a hand: the agent-runner has been running a job for over $WaitMinutes minutes, so $($busy -join ', ') still run the new images and the runner takes jobs again. " +
        "Once the job has ended (or after stopping it), in ${PowerLoomRoot}: docker compose up -d --no-deps --wait $($busy -join ' '); the next check then finishes going back."
}

function Format-ImageRestoreProblem([string]$previous, [string]$reason) {
    return "PowerLoom moved its checkout back to $(Get-ShortCommit $previous) but could not put the previous images back: $($reason.TrimEnd('.')). " +
        "By hand, in ${PowerLoomRoot}: docker compose up -d --no-deps --wait; the next check also tries again."
}

function Get-CheckoutRestoreProblem([string]$previous, [string]$previousBranch) {
    try {
        Restore-Checkout $previous $previousBranch
        Assert-CheckoutAt $previous $previousBranch

        return $null
    }
    catch {
        return Format-CheckoutProblem $previous $previousBranch $_.Exception.Message
    }
}

# reset --keep refuses to overwrite a local change in a file the two commits differ in (a skill edited during the wait).
# Back on the branch the update started from (main, when it switched to the release branch), then on its commit there.
function Restore-Checkout([string]$commit, [string]$branch) {
    if ($branch -and (Get-CheckoutBranch $PowerLoomRoot) -ne $branch) {
        Invoke-GitIn $PowerLoomRoot @("switch", "--quiet", $branch) | Out-Null
    }

    $head = Invoke-GitIn $PowerLoomRoot @("rev-parse", "HEAD") | Select-Object -First 1

    if ($head -ne $commit) {
        Invoke-GitIn $PowerLoomRoot @("reset", "--quiet", "--keep", $commit) | Out-Null
    }
}

# A git command cut off mid-merge or mid-reset leaves its index lock behind, and every later git command fails on it.
function Assert-CheckoutAt([string]$commit, [string]$branch) {
    $head = Invoke-GitIn $PowerLoomRoot @("rev-parse", "HEAD") | Select-Object -First 1
    $current = Get-CheckoutBranch $PowerLoomRoot
    $lock = Get-GitLockPath

    if ($branch -and $current -ne $branch) {
        throw "the checkout is still on branch $current"
    }

    if ($head -ne $commit) {
        throw "the checkout is still on $(Get-ShortCommit $head)"
    }

    if (Test-Path -LiteralPath $lock) {
        throw "a git command left its lock behind ($lock)"
    }
}

# --git-path answers relative to the checkout or absolute (a worktree, a separate git folder); both work on any git.
function Get-GitLockPath {
    $path = Invoke-GitIn $PowerLoomRoot @("rev-parse", "--git-path", "index.lock") | Select-Object -First 1

    return [IO.Path]::GetFullPath($path, $PowerLoomRoot)
}

function Format-CheckoutProblem([string]$previous, [string]$branch, [string]$reason) {
    $short = Get-ShortCommit $previous
    $switch = if ($branch) { "'git switch $branch', then " } else { "" }

    return "PowerLoom could not move its checkout back to ${short}: $reason. $(Get-CheckoutState) " +
        "By hand, in ${PowerLoomRoot}: when no git command is running, delete a leftover .git index.lock; copy any skill " +
        "edit git won't keep, then run $switch'git reset --keep $previous'. The next check then finishes going back."
}

function Get-CheckoutState {
    try {
        $head = Invoke-GitIn $PowerLoomRoot @("rev-parse", "--short", "HEAD") | Select-Object -First 1
        $changed = @(Get-GitPaths $PowerLoomRoot @("diff", "--name-only", "--relative", "HEAD"))
        $listed = if ($changed.Count -gt 0) { ": " + (($changed | Select-Object -First 5) -join ", ") } else { "" }

        return "It is on $head with $($changed.Count) changed tracked file(s)$listed."
    }
    catch {
        return "git can't read it: $($_.Exception.Message)."
    }
}

function Start-Update([hashtable]$check) {
    Assert-NoLocalChanges
    Assert-NoSkillCollisions $check.latestCommit
    Assert-LocalReleaseFollowsOrigin
    $backup = Save-UpdateBackup
    Save-PendingUpdate $check
    Set-PendingField "backup" $backup
    Move-ToRelease $check.latestCommit
    Install-ChosenChoices $check
    Invoke-Build
    Invoke-Recreate
}

# Nothing to undo when a check refused the update before it changed anything.
function Stop-Update([hashtable]$check, [string]$reason, [string]$migrationWarning) {
    $pending = Read-PendingUpdate

    if (-not $pending) {
        Send-Progress "failed" $reason

        return
    }

    $problem = Undo-Update $pending.previous $pending.previousBranch
    $backupHint = Format-BackupHint $pending.backup

    if ($problem) {
        Set-PendingField "failure" $reason
        Send-Progress "failed" "$reason $problem$backupHint"

        return
    }

    Send-Progress "failed" "$reason$migrationWarning$backupHint"
}

function Invoke-Update([hashtable]$check) {
    $target = Get-ShortCommit $check.latestCommit
    $migrationWarning = Format-MigrationWarning (Get-UnsafeMigrations $check.latestCommit)

    Write-Host "Updating to $target."
    Send-Report "/api/update/progress" @{ phase = "updating"; message = "Updating to $target." } | Out-Null

    try {
        Start-Update $check
    }
    catch {
        Stop-Update $check $_.Exception.Message $migrationWarning

        return
    }

    Remove-PendingUpdate
    Remove-SavedImages
    Save-OfferedNewChoices $check
    Send-Progress "idle" (Format-UpdatedMessage $target $check)
    Send-FinalCheck
    Write-ReplacedEdits
    Update-UpdateTaskRegistration
}

# The check after an update, so the popup stops offering what was just installed; the log says what it found and whether
# PowerLoom took it, since nothing else shows a check that never arrived.
function Send-FinalCheck {
    Write-Host "Checking the release once more."
    $check = Get-CheckReport

    if (-not (Send-ReportReliably "/api/update/check" $check)) {
        return
    }

    Write-Host "Final check reported: $(Format-FinalCheck $check)"
}

# What the deploy replaced of the user's own edits (the status the popup reads), one line each, so the log says it too.
function Write-ReplacedEdits {
    foreach ($edit in Get-ReplacedEdits) {
        Write-Host "Replaced your edit of $($edit.label) ($($edit.kept)): $($edit.href)"
    }
}

# The API's list, empty when it can't be read: the update is over, and the popup shows the list as well.
function Get-ReplacedEdits {
    try {
        $status = Invoke-RestMethod -Method Get -Uri "$Api/api/update" -Headers (Get-ServiceTokenHeaders $EnvFile) -TimeoutSec 30

        return @($status.replacedEdits)
    }
    catch {
        Write-Host "The edits this update replaced could not be read: $($_.Exception.Message)"

        return @()
    }
}

function Format-FinalCheck([hashtable]$check) {
    if ($check.problem) {
        return "the check failed ($($check.problem))."
    }

    return "$(Get-ShortCommit $check.currentCommit) -> $(Get-ShortCommit $check.latestCommit), $($check.commitsBehind) behind."
}

# Each update gets its own log in logs/ (git-ignored); a check alone writes none. An update someone asked for opens a window
# on this PC's desktop that follows its log (user decision 2026-11-29); the checks every few minutes stay windowless.
function Invoke-LoggedUpdate([hashtable]$check) {
    $log = Join-Path $LogFolder "update-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"

    New-Item -ItemType Directory -Force $LogFolder | Out-Null
    Start-Transcript -Path $log | Out-Null

    try {
        Open-UpdateLogWindow $log
        Invoke-Update $check
    }
    finally {
        Stop-Transcript | Out-Null
    }
}

# The window runs on its own (Show-UpdateLog.ps1): closing it leaves the update running, and a PC with nobody signed in,
# where no window can open, still updates.
function Open-UpdateLogWindow([string]$log) {
    try {
        $viewer = Join-Path $PSScriptRoot "Show-UpdateLog.ps1"
        $arguments = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$viewer`"", "-LogPath", "`"$log`"", "-UpdaterId", $PID)

        Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList $arguments | Out-Null
    }
    catch {
        Write-Host "No window shows this update's log: $($_.Exception.Message)"
    }
}

function Test-UpdaterReady {
    $current = Get-CheckoutBranch $PowerLoomRoot
    $where = if ($current) { $current } else { "a detached commit" }

    if ($current -notin @($Branch, $MainBranch)) {
        Write-Host "This checkout is on $where, not $Branch or $MainBranch; nothing to check."

        return $false
    }

    if (-not $UpdaterToken) {
        Write-Warning "UPDATER_TOKEN is missing in .env: run scripts/Register-UpdateTask.ps1, then redeploy the API."

        return $false
    }

    return $true
}

# An update cut off (a restart, a logoff, the worker's time limit) is undone before anything else, while the dead
# deployment's runner lease still keeps new jobs away. False while the updater that wrote the marker still runs, and
# while going back needs a hand.
function Resume-CutOffUpdate {
    $pending = Read-PendingUpdate

    if (-not $pending) {
        return $true
    }

    if (Test-UpdateRunning $pending) {
        Write-Host "An update is running (process $($pending.pid)); nothing to check."

        return $false
    }

    $problem = Undo-Update $pending.previous $pending.previousBranch

    if ($problem) {
        Send-Progress "failed" "$(Format-PendingUpdate $pending) $problem"

        return $false
    }

    $back = "$(Get-ShortCommit $pending.previous)$(if ($pending.previousBranch) { " on $($pending.previousBranch)" })"

    Send-Progress "failed" "$(Format-PendingUpdate $pending) PowerLoom went back to $back. Try again."

    return $true
}

# An update that failed earlier and whose going back a check finishes, or one that was cut off.
function Format-PendingUpdate([hashtable]$pending) {
    $target = Get-ShortCommit $pending.target

    if ($pending.failure) {
        return "The update to $target failed earlier ($($pending.failure))."
    }

    return "The update to $target was cut off before it finished (the PC restarted or the updater was stopped)."
}

# An updater still alive after the longest an update may take is hung (or its process id was reused): its update counts
# as cut off.
function Test-UpdateRunning([hashtable]$pending) {
    $age = [TimeSpan]::FromTicks([DateTime]::UtcNow.Ticks - [long]$pending.written)

    return $age -lt $MaxPendingAge -and (Test-ProcessAlive $pending.pid $pending.started)
}

# The live project, as deploy-web.ps1 targets it: compose calls see its project, files and image tag.
function Invoke-OnLiveStack([scriptblock]$action) {
    Invoke-WithComposeEnvironment @() "live" $action
}

# A deployment killed while it held the runner's lease (logoff, restart) would keep every job refused until the next one.
function Clear-StaleLease {
    try {
        Invoke-OnLiveStack { Clear-StaleDeploymentLease }
    }
    catch {
        Write-Warning $_.Exception.Message
    }
}

# A rollback's runner lease must not outlive the checks that would finish it: when the updater can't go on (the checkout
# left the release branch, the key is missing) it is released. The checkout itself is never moved back off the release
# branch: that would reset someone else's branch.
function Invoke-UpdateCheck {
    if (-not (Test-UpdaterReady)) {
        Clear-StaleLease

        return
    }

    if (-not (Resume-CutOffUpdate)) {
        return
    }

    Clear-StaleLease
    $check = Get-CheckReport
    $instruction = Send-Report "/api/update/check" $check

    if ($instruction.update -and -not $check.problem) {
        $check.install = @(Get-ChosenOffers $check $instruction)
        Invoke-LoggedUpdate $check
    }
}

# What the tick's cheap question to the API found: "requested", "idle", or "unreachable".
function Get-RequestState {
    try {
        $headers = Get-ServiceTokenHeaders $EnvFile
        $status = Invoke-RestMethod -Method Get -Uri "$Api/api/update" -Headers $headers -TimeoutSec $RequestProbeSeconds

        return $status.phase -eq "requested" ? "requested" : "idle"
    }
    catch {
        return "unreachable"
    }
}

function Get-CheckState {
    if (-not (Test-Path -LiteralPath $CheckStateFile)) {
        return @{}
    }

    try {
        return Get-Content -Raw $CheckStateFile | ConvertFrom-Json -AsHashtable
    }
    catch {
        return @{}
    }
}

function Save-CheckState([hashtable]$state) {
    New-Item -ItemType Directory -Force $LogFolder | Out-Null
    Set-Content -LiteralPath $CheckStateFile -Value (ConvertTo-Json $state -Compress)
}

function Test-StampDue([hashtable]$state, [string]$name) {
    if (-not $state.ContainsKey($name)) {
        return $true
    }

    $age = [TimeSpan]::FromTicks([DateTime]::UtcNow.Ticks - [long]$state[$name])

    return $age -ge (New-TimeSpan -Minutes $ReleaseCheckMinutes) -or $age -lt [TimeSpan]::Zero
}

function Write-UnreachableOnce([hashtable]$state) {
    if (-not (Test-StampDue $state "unreachableLogged")) {
        return
    }

    Write-Warning "PowerLoom's API at $Api isn't answering; the release check goes on every $ReleaseCheckMinutes minutes."
    $state["unreachableLogged"] = [DateTime]::UtcNow.Ticks
    Save-CheckState $state
}

# One tick: a requested update starts now; otherwise nothing runs (no git, no Docker, no log) until 15 minutes have passed
# since the last release check. The stamp is written before the check, so a check that fails isn't retried every minute.
# A task that differs from Register-UpdateTask.ps1's definition starts the worker too, which registers it again: the tick
# never registers the task it runs under itself.
function Invoke-UpdateTick {
    if (Test-WorkerRunning) {
        return
    }

    $state = Get-CheckState
    $request = Get-RequestState

    if ($request -eq "unreachable") {
        Write-UnreachableOnce $state
    }

    $repair = Test-TaskRepairDue $state

    if ($request -ne "requested" -and -not $repair -and -not (Test-StampDue $state "lastCheck")) {
        return
    }

    Save-WorkerStamps $state $repair
    Start-UpdateWorker
}

# The scheduler is asked every tick, except within 15 minutes of a repair the worker was started for: a registration that
# fails isn't retried every minute.
function Test-TaskRepairDue([hashtable]$state) {
    return (Test-StampDue $state "taskRepair") -and (Test-UpdateScheduleStale)
}

function Save-WorkerStamps([hashtable]$state, [bool]$repair) {
    $now = [DateTime]::UtcNow.Ticks

    $state["lastCheck"] = $now

    if ($repair) {
        $state["taskRepair"] = $now
    }

    Save-CheckState $state
}

Set-Location $PowerLoomRoot
$Api = Get-ApiUrl
$UpdaterToken = Get-EnvLineValue (Get-Content -Raw $EnvFile) "UPDATER_TOKEN"

if ($Worker) {
    Invoke-UpdateWorker
}
else {
    Invoke-UpdateTick
}
