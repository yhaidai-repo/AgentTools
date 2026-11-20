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

function Invoke-Deployment {
    Update-AppContainers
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

function Update-AppContainers {
    Assert-RunnerCanKeepWorking
    # Builds are nondisruptive and may take minutes. Never rely on a pre-build run snapshot.
    if ($WithApi) { Invoke-Compose @('build', 'powerloom') }
    Invoke-Compose @('build', 'agent-runner')
    if ($WithRunner) { Build-OptionImages }
    if (-not $WithApi -and -not $WithRunner) {
        Start-InstalledApps
        return
    }
    $owner = [guid]::NewGuid().ToString()
    $attempted = $false
    $unsupported = $false
    $failure = $null
    try {
        $attempted = $true
        $lease = Invoke-RunnerMaintenance 'PUT' $owner
        $unsupported = $lease.status -in @(404, 503)
        if ($unsupported -and $Force) {
            Write-Warning 'Runner lacks the maintenance barrier. Explicit -Force permits this bootstrap and may interrupt work.'
        }
        elseif ($lease.status -ne 200 -or $lease.body.owner -ne $owner) {
            throw 'Runner maintenance was not acquired. An old runner requires a separately quiesced bootstrap or explicit -Force; another deployment lease must be preserved.'
        }
        Assert-DeploymentIdle $lease.body.running
        if ($WithApi) {
            Invoke-Compose @('up', '-d', '--no-deps', '--wait', 'powerloom')
        }
        Start-InstalledApps
        if ($WithRunner) {
            Assert-DeploymentIdle $null
            Restart-OptionServices
            Invoke-Compose @('up', '-d', '--no-deps', '--wait', 'agent-runner')
        }
    }
    catch { $failure = $_; throw }
    finally {
        if ($attempted -and -not $unsupported) {
            try {
                $released = Invoke-RunnerMaintenance 'DELETE' $owner
                if ($released.status -ne 200) { throw 'Lease release was refused.' }
            }
            catch {
                $message = "Maintenance may remain closed for deployment $owner. Reconcile that owner before resuming: $($_.Exception.Message)"
                if ($failure) { Write-Warning $message }
                else { throw $message }
            }
        }
    }
}
