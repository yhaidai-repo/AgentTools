# Use the runner's event-loop acceptance barrier, persisted on its existing sessions volume across recreation.
function Invoke-RunnerMaintenance([string]$Method, [string]$Owner) {
    $program = @'
const [owner, method] = process.argv.slice(1);
const response = await fetch('http://127.0.0.1:3200/maintenance', {
  method, headers: {'Content-Type':'application/json'}, body: JSON.stringify({owner}), signal: AbortSignal.timeout(15000)
});
let body; try { body = await response.json(); } catch { body = {}; }
console.log(JSON.stringify({status:response.status,body}));
'@
    $result = docker compose exec -T agent-runner node --input-type=module -e $program $Owner $Method
    if ($LASTEXITCODE -ne 0) { throw 'Could not coordinate runner maintenance; no safe restart was established.' }
    return ($result -join "`n") | ConvertFrom-Json -AsHashtable
}

# The runner's job in progress by its own health answer; null when it has none or can't be asked (no container).
function Get-RunnerJob {
    $program = @'
const response = await fetch('http://127.0.0.1:3200/health', { signal: AbortSignal.timeout(15000) });
console.log(JSON.stringify(await response.json()));
'@
    $result = docker compose exec -T agent-runner node --input-type=module -e $program 2>$null

    if ($LASTEXITCODE -ne 0) {
        return $null
    }

    return (($result -join "`n") | ConvertFrom-Json -AsHashtable).running
}

function Invoke-Docker([string[]]$Arguments) {
    docker @Arguments | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "docker $($Arguments -join ' ') failed."
    }
}

# The chat sandboxes and browser sessions the guard counts: only when the option services are recreated (-WithRunner), and not
# read at all under -Force, which recreates them over any session (a service that can't answer must not stop a forced deploy).
function Get-SessionsToGuard {
    if (-not $WithRunner) {
        return @()
    }

    if ($Force) {
        Write-Host "Open chat sandboxes and browser sessions not checked: -Force recreates the sandbox and browser services anyway."

        return @()
    }

    return @(Get-OpenOptionSessions)
}

function Assert-DeploymentIdle([object]$RunningTask) {
    $runs = Get-RunningRuns
    Show-RunningRuns $runs
    $sessions = Get-SessionsToGuard
    Show-OpenOptionSessions $sessions
    if (-not $Force -and ($RunningTask -or $runs.Count -gt 0 -or $sessions.Count -gt 0)) {
        throw 'API/runner NOT recreated: work remains after builds (an agent run, or a chat sandbox or browser session that recreating the sandbox or browser service would close). Wait for it to finish, or explicitly pass -Force.'
    }
}

$IdlePollSeconds = 30

# The runner's own job (renewing the lease reports it), the runs the database still has in progress, and the open chat
# sandboxes and browser sessions that recreating those services would close.
function Test-DeploymentIdle([string]$Owner) {
    $lease = Invoke-RunnerMaintenance 'PUT' $Owner
    $runs = Get-RunningRuns
    Show-RunningRuns $runs
    $sessions = Get-SessionsToGuard
    Show-OpenOptionSessions $sessions

    return $lease.status -eq 200 -and -not $lease.body.running -and $runs.Count -eq 0 -and $sessions.Count -eq 0
}

# -WaitForRuns: the held lease starts no new job, so the runs in progress can only end; sessions end or expire.
function Wait-DeploymentIdle([string]$Owner) {
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $idle = Test-DeploymentIdle $Owner

    while (-not $idle -and (Get-Date) -lt $deadline) {
        Start-Sleep -Seconds $IdlePollSeconds
        $idle = Test-DeploymentIdle $Owner
    }

    if (-not $idle) {
        throw "Agent runs or chat sessions were still open after $WaitMinutes minutes; nothing was recreated. Try again later."
    }
}

function Assert-LeaseIdle([hashtable]$Lease, [string]$Owner) {
    if ($WaitForRuns -and -not $Force) {
        Wait-DeploymentIdle $Owner

        return
    }

    Assert-DeploymentIdle $Lease.body.running
}

# Written next to the target and moved over it, so a reader never sees half a file.
function Write-FileAtomically([string]$Path, [string]$Text) {
    $temporary = "$Path.$PID.tmp"

    New-Item -ItemType Directory -Force (Split-Path -Parent $Path) | Out-Null
    Set-Content -LiteralPath $temporary -Value $Text
    Move-Item -LiteralPath $temporary -Destination $Path -Force
}

$DeploymentLeaseFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'logs/deployment-lease.json'

# Which deployment holds the runner's lease, kept on the host once the lease is acquired. The lease has no expiry, and a
# deployment that is killed (logoff, restart, the updater task's time limit) can't release it, so the runner would refuse
# every job: the next deployment, or the updater's next check, releases it once the process that took it is gone.
function Save-LeaseOwner([string]$Owner) {
    $record = @{ owner = $Owner; pid = $PID; started = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks }

    Write-FileAtomically $DeploymentLeaseFile ($record | ConvertTo-Json)
}

# Only the record of $Owner: another deployment's stays.
function Remove-LeaseOwner([string]$Owner) {
    $saved = Read-LeaseOwner

    if ($saved -and $saved.owner -eq $Owner) {
        Remove-Item -LiteralPath $DeploymentLeaseFile -Force -ErrorAction SilentlyContinue
    }
}

function Read-LeaseOwner {
    if (-not (Test-Path -LiteralPath $DeploymentLeaseFile)) {
        return $null
    }

    return Get-Content -Raw -LiteralPath $DeploymentLeaseFile | ConvertFrom-Json -AsHashtable
}

# A deployment still running keeps its lease: this one refuses rather than take the runner from it.
function Clear-StaleDeploymentLease {
    $saved = Read-LeaseOwner

    if (-not $saved) {
        return
    }

    if (Test-ProcessAlive $saved.pid $saved.started) {
        throw (Format-HeldLease $saved)
    }

    Release-StaleLease $saved.owner
    Remove-LeaseOwner $saved.owner
}

# A deploy-web.ps1 run in an interactive PowerShell window is that window's process: a lease it couldn't release stays held
# until the window is closed, and then the next deployment releases it.
function Format-HeldLease([hashtable]$Saved) {
    $started = [DateTime]::new([long]$Saved.started, [DateTimeKind]::Utc).ToLocalTime().ToString('yyyy-MM-dd HH:mm')

    return "Another deployment holds the runner's lease: process $($Saved.pid), started $started. Wait until it has finished. If it is a PowerShell window where deploy-web.ps1 ended without releasing the lease, close that window and deploy again: the next deployment releases it."
}

# 409: another owner holds the lease now, not this file's; 404 and 503: a runner without the barrier, which holds none.
function Release-StaleLease([string]$Owner) {
    $released = Invoke-RunnerMaintenance 'DELETE' $Owner

    if ($released.status -eq 200) {
        Write-Warning "Deployment $Owner ended without releasing the runner's lease; it is released now."

        return
    }

    if ($released.status -notin @(404, 409, 503)) {
        throw "Could not release the runner lease of deployment $Owner, which ended without releasing it."
    }
}

# The start time tells a reused process id apart. A process whose start time can't be read (access denied) belongs to
# another user, so it isn't the deployment, which ran as this one.
function Test-ProcessAlive([long]$ProcessId, [long]$Started) {
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue

    if (-not $process) {
        return $false
    }

    try {
        return $process.StartTime.ToUniversalTime().Ticks -eq $Started
    }
    catch {
        return $false
    }
}

# -RollbackOnFailure (the updater): before building, the images the API, the runner and the option services built from their
# own Dockerfile (the browser) run are tagged <image>:previous and listed with their ids in logs/previous-images.json; a
# failed update tags back exactly those and recreates what it had recreated. The runner's image is also the apps', the MCP
# server's and the egress proxies'.
$PreviousImagesFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'logs/previous-images.json'

function Get-RollbackServices {
    return @('powerloom', 'agent-runner') + @(Get-EnabledOptionValues 'Build')
}

# Every service a deployment may recreate, for going back after an update that was cut off.
function Get-DeploymentServices {
    return @('powerloom') + @(Get-InstalledAppServices) + @(Get-InstalledOptionServices) + @('agent-runner')
}

# The services an agent run depends on, which deploy-web.ps1 recreates only with no run in progress.
function Get-RunServices {
    return @('powerloom') + @(Get-InstalledOptionServices) + @('agent-runner')
}

function Get-RunningImage([string]$Service) {
    $container = @(docker compose ps -q $Service) | Select-Object -First 1

    if (-not $container) {
        return $null
    }

    $name, $id = (docker inspect --format '{{.Config.Image}}|{{.Image}}' $container) -split '\|', 2

    return @{ Service = $Service; Name = $name; Id = $id }
}

function Get-PreviousTag([string]$Image) {
    return "$($Image -replace ':[^:/]+$', ''):previous"
}

# The :previous tag keeps an image docker would otherwise prune once a build has taken its name.
function Save-RunningImages {
    $saved = @(Get-RollbackServices | ForEach-Object { Save-RunningImage $_ } | Where-Object { $_ })

    Write-FileAtomically $PreviousImagesFile (ConvertTo-Json -InputObject $saved -Depth 3)
}

function Save-RunningImage([string]$Service) {
    $running = Get-RunningImage $Service

    if (-not $running) {
        Write-Warning "$Service has no container: a failed update has no image of it to go back to."

        return $null
    }

    Invoke-Docker @('image', 'tag', $running.Id, (Get-PreviousTag $running.Name))

    return $running
}

function Get-SavedImages {
    if (-not (Test-Path -LiteralPath $PreviousImagesFile)) {
        return @()
    }

    return @(Get-Content -Raw -LiteralPath $PreviousImagesFile | ConvertFrom-Json -AsHashtable)
}

# Only the images this update saved; true when a name pointed at a newer image and was moved back.
function Restore-SavedImages {
    $moved = @(Get-SavedImages | Where-Object { Restore-SavedImage $_ })

    return $moved.Count -gt 0
}

function Restore-SavedImage([hashtable]$Saved) {
    if ((Get-ImageId $Saved.Name) -eq $Saved.Id) {
        return $false
    }

    Invoke-Docker @('image', 'tag', $Saved.Id, $Saved.Name)

    return $true
}

# Null when no image has the name.
function Get-ImageId([string]$Name) {
    return docker image inspect --format '{{.Id}}' $Name 2>$null
}

function Remove-SavedImages {
    Remove-Item -LiteralPath $PreviousImagesFile -Force -ErrorAction SilentlyContinue
}

# $Steps: what the deployment had started recreating (powerloom, apps, options, agent-runner); the installed apps and
# option services are looked up only now, so a deployment that succeeds asks compose nothing more.
function Undo-Recreation([string[]]$Steps) {
    Write-Warning "The update failed; going back to the previous images."

    try {
        Restore-SavedImages | Out-Null
        Invoke-RecreatedServices @($Steps | ForEach-Object { Get-StepServices $_ })
    }
    catch {
        Write-Warning "Going back to the previous images failed: $($_.Exception.Message)"
    }
}

# The updater, after a failure or an update that was cut off, once the checkout is back on the old commit: compose
# recreates only the containers whose image or configuration differs from the restored names and the old compose file,
# so a build that never reached the containers recreates nothing. $Busy: services left as they are (a runner with a
# job); the list of saved images then stays for the next try. Returns $Busy.
# -RemoveOrphans (going back to another branch): the containers of services only the release's compose file had are
# removed, unless a busy runner keeps the rollback waiting.
function Restore-PreviousDeployment([string[]]$Busy = @(), [switch]$RemoveOrphans) {
    $Busy = @($Busy | Where-Object { $_ })
    $services = Select-ComposeServices @(Get-DeploymentServices | Where-Object { $_ -notin $Busy })
    $options = if ($RemoveOrphans -and $Busy.Count -eq 0) { @('--remove-orphans') } else { @() }

    Restore-SavedImages | Out-Null
    Invoke-RecreatedServices $services $options | Out-Host

    if ($Busy.Count -eq 0) {
        Remove-SavedImages
    }

    return $Busy
}

# The rollback under a runner lease, so no job starts while containers are recreated. A runner with a job whose container
# runs a newer image than the one saved must finish it first (recreating it would cut the run, WWW-010): it and every
# service the runs depend on are left as they are, and the lease is kept, so the runner takes no new job and the next
# check finishes going back. A runner whose image didn't change is recreated by nothing, so it never holds the rollback.
# -StopWaiting (the wait ran out): the runner is still left as it is, but the lease is released, so it takes jobs again.
function Restore-PreviousDeploymentSafely([switch]$StopWaiting, [switch]$RemoveOrphans) {
    $lease = Request-RollbackLease
    $waiting = $lease.Running -and (Test-RunnerImageChanged)

    try {
        return Restore-PreviousDeployment $(if ($waiting) { Get-RunServices } else { @() }) -RemoveOrphans:$RemoveOrphans
    }
    finally {
        Exit-RollbackLease $lease ($waiting -and -not $StopWaiting)
    }
}

# The lease is recorded in the lease file as soon as it is held. A runner that doesn't grant it (another owner holds it,
# or it can't be asked) is asked for its job by its health answer instead.
function Request-RollbackLease {
    $owner = Get-RollbackLeaseOwner
    $answer = Invoke-RollbackLeaseRequest $owner
    $held = $answer.status -eq 200 -and $answer.body.owner -eq $owner

    if ($held) {
        Save-LeaseOwner $owner
    }

    $running = if ($held) { $answer.body.running } else { Get-RunnerJob }

    return @{ Owner = $owner; Held = $held; Running = $running }
}

# A lease left by a deployment or rollback whose process has ended is taken over, so the runner stays closed to jobs
# under one owner; a running deployment's lease isn't touched.
function Get-RollbackLeaseOwner {
    $saved = Read-LeaseOwner

    if ($saved -and -not (Test-ProcessAlive $saved.pid $saved.started)) {
        return $saved.owner
    }

    return [guid]::NewGuid().ToString()
}

function Invoke-RollbackLeaseRequest([string]$Owner) {
    try {
        return Invoke-RunnerMaintenance 'PUT' $Owner
    }
    catch {
        Write-Warning "The runner can't be asked for its lease ($($_.Exception.Message)); going back without it."

        return @{ status = 0; body = @{} }
    }
}

# Only when the update saved the runner's image and the running container no longer has it.
function Test-RunnerImageChanged {
    $saved = @(Get-SavedImages | Where-Object { $_.Service -eq 'agent-runner' }) | Select-Object -First 1
    $running = Get-RunningImage 'agent-runner'

    return $null -ne $saved -and $null -ne $running -and $running.Id -ne $saved.Id
}

# A failed release only warns: the lease stays recorded for the next deployment, and the rollback's own result stands.
function Exit-RollbackLease([hashtable]$Lease, [bool]$Keep) {
    if ($Keep -or -not $Lease.Held) {
        return
    }

    try {
        Release-OwnLease $Lease.Owner
    }
    catch {
        Write-Warning "The rollback's runner lease $($Lease.Owner) was not released ($($_.Exception.Message)); the next deployment releases it."
    }
}

function Get-StepServices([string]$Step) {
    switch ($Step) {
        'apps' { return Get-InstalledAppServices }
        'options' { return Get-InstalledOptionServices }
        default { return $Step }
    }
}

# Only the services the checkout's compose file defines: going back to main, the release's apps and options are gone.
function Select-ComposeServices([string[]]$Services) {
    $defined = Get-ComposeServices @('config', '--services')

    return @($Services | Where-Object { $_ -in $defined })
}

function Invoke-RecreatedServices([string[]]$Services, [string[]]$Options = @()) {
    if ($Services.Count -eq 0) {
        return
    }

    Invoke-Compose (@('up', '-d', '--no-deps', '--wait') + @($Options | Where-Object { $_ }) + $Services)
}

function Invoke-Deployment {
    Update-AppContainers

    if ($BuildOnly) {
        return
    }

    Remove-UninstalledAppContainers
    Start-ServicesWithoutContainer
}

# Brings up services a profile or a compose change added since the stack was last started (Grafana, SearXNG). Only
# services with no container at all are named, and --no-deps --no-recreate keep compose from touching any other one,
# so a guarded container (db, powerloom, agent-runner, sandbox) is never recreated here, whatever changed in its config.
function Start-ServicesWithoutContainer {
    $missing = Get-ServicesWithoutContainer
    if ($missing.Count -eq 0) { return }
    Write-Host "Starting services without a container: $($missing -join ', ')"
    Invoke-Compose (@('up', '-d', '--no-deps', '--no-recreate') + $missing)
}

# The apps COMPOSE_PROFILES installs; none (no app installed) leaves nothing to recreate.
function Start-InstalledApps {
    $services = Get-InstalledAppServices
    if ($services.Count -eq 0) { return }
    Invoke-Compose (@('up', '-d', '--no-deps') + $services)
}

# True when no runner container is running, or the running one has POWERLOOM_SERVICE_TOKEN (its value is only tested, never shown).
function Test-RunnerHasServiceToken {
    $running = docker compose ps -q --status running agent-runner

    if ($LASTEXITCODE -ne 0) {
        throw 'Could not list the running agent-runner (docker compose ps failed); the token check needs it.'
    }

    if (-not $running) {
        return $true
    }

    docker compose exec -T agent-runner sh -c 'test -n "$POWERLOOM_SERVICE_TOKEN"' 2>$null | Out-Null

    return $LASTEXITCODE -eq 0
}

# A new API refuses the writes of a runner that was started before the token existed (every callback and outputs commit would
# get a 401), so the API is not recreated alone while the running runner lacks the token: -WithRunner recreates both, -Force accepts it.
function Assert-RunnerCanKeepWorking {
    if (-not $WithApi -or $WithRunner -or $Force -or (Test-RunnerHasServiceToken)) {
        return
    }

    throw 'API NOT recreated: the running agent-runner has no POWERLOOM_SERVICE_TOKEN yet, and the new API would refuse its writes. Deploy with -WithRunner (the API and the runner together), or pass -Force to accept it.'
}

# -BuildOnly and -SkipBuild split a deployment in two (the updater reports in between).
function Update-AppContainers {
    Assert-RunnerCanKeepWorking
    Build-AppImages

    if ($BuildOnly) {
        return
    }

    if (-not $WithApi -and -not $WithRunner) {
        Start-InstalledApps

        return
    }

    Update-GuardedContainers
}

# Builds are nondisruptive and may take minutes. Never rely on a pre-build run snapshot.
function Build-AppImages {
    if ($SkipBuild) {
        return
    }

    if ($RollbackOnFailure) {
        Save-RunningImages
    }

    try {
        Build-Images
    }
    catch {
        Undo-Build
        throw
    }
}

function Build-Images {
    if ($WithApi) {
        Invoke-WithShippedSkills { Invoke-Compose @('build', 'powerloom') }
    }

    Invoke-Compose @('build', 'agent-runner')

    if ($WithRunner) {
        Build-OptionImages
    }
}

function Undo-Build {
    if ($RollbackOnFailure) {
        Restore-SavedImages | Out-Null
    }
}

function Update-GuardedContainers {
    $owner = [guid]::NewGuid().ToString()
    $recreated = [Collections.Generic.List[string]]::new()
    $unsupported = $false
    $failure = $null

    # Refusing changes nothing, so it comes before the lease this deployment would have to release.
    Clear-StaleDeploymentLease

    try {
        $lease = Invoke-RunnerMaintenance 'PUT' $owner
        $unsupported = $lease.status -in @(404, 503)
        Assert-LeaseAcquired $lease $owner $unsupported
        Assert-LeaseIdle $lease $owner
        Update-Containers $recreated
    }
    catch {
        $failure = $_
        Undo-FailedRecreation $recreated
        throw
    }
    finally {
        Exit-RunnerMaintenance $owner $failure $unsupported
    }
}

# $Recreated collects each step before compose recreates its services, so a failure knows what to put back.
function Update-Containers([Collections.Generic.List[string]]$Recreated) {
    if ($WithApi) {
        $Recreated.Add('powerloom')
        Invoke-Compose @('up', '-d', '--no-deps', '--wait', 'powerloom')
    }

    $Recreated.Add('apps')
    Start-InstalledApps

    if ($WithRunner) {
        Assert-DeploymentIdle $null
        $Recreated.Add('options')
        Restart-OptionServices
        $Recreated.Add('agent-runner')
        Invoke-Compose @('up', '-d', '--no-deps', '--wait', 'agent-runner')
    }
}

function Undo-FailedRecreation([Collections.Generic.List[string]]$Recreated) {
    if ($RollbackOnFailure) {
        Undo-Recreation $Recreated.ToArray()
    }
}

# An old runner without the barrier holds no lease; -Force allows going on without one. The lease file is written only
# once the lease is held.
function Assert-LeaseAcquired([hashtable]$Lease, [string]$Owner, [bool]$Unsupported) {
    if ($Unsupported -and $Force) {
        Write-Warning 'Runner lacks the maintenance barrier. Explicit -Force permits this bootstrap and may interrupt work.'

        return
    }

    if ($Lease.status -ne 200 -or $Lease.body.owner -ne $Owner) {
        throw 'Runner maintenance was not acquired. An old runner requires a separately quiesced bootstrap or explicit -Force; another deployment lease must be preserved.'
    }

    Save-LeaseOwner $Owner
}

# A lease that can't be released stays recorded in the lease file, for the next deployment to release.
function Exit-RunnerMaintenance([string]$Owner, [object]$Failure, [bool]$Unsupported) {
    if ($Unsupported) {
        return
    }

    try {
        Release-OwnLease $Owner
    }
    catch {
        Report-UnreleasedLease $Owner $Failure $_.Exception.Message
    }
}

function Release-OwnLease([string]$Owner) {
    $released = Invoke-RunnerMaintenance 'DELETE' $Owner

    if ($released.status -ne 200) {
        throw 'Lease release was refused.'
    }

    Remove-LeaseOwner $Owner
}

function Report-UnreleasedLease([string]$Owner, [object]$Failure, [string]$Reason) {
    $message = "Maintenance may remain closed for deployment $Owner. Reconcile that owner before resuming: $Reason"

    if ($Failure) {
        Write-Warning $message

        return
    }

    throw $message
}
