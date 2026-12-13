<#
.SYNOPSIS
    Hook (after the start): checks that a background host runs only the workers asked for.

.DESCRIPTION
    Reads what Set-WorkerConfig.ps1 wrote (the state file of the stack folder) and the host's console, which the AppHost
    mirrors into DEVHUB_RESOURCE_LOG. Within StartupSeconds the host must say that its content root is the build output the
    worker file is in and that its environment is the file's; the file must still hold what was written. Then, for
    WatchSeconds, every job the host starts must belong to a requested worker. Any mismatch fails the hook, and the AppHost
    stops the resource. The verdict is kept in worker-check-<Resource>.json of the stack folder: DevHub waits for the
    first verdict ("verified" or "failed") before it reports the stack ready, and shows the record in the stack status.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Resource,

    [int] $StartupSeconds = 60,

    [int] $WatchSeconds = 120,

    [int] $PollMilliseconds = 1000
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/../DevSecrets.Common.ps1"
. "$PSScriptRoot/../LocalStack.WorkerConfig.ps1"
. "$PSScriptRoot/../LocalStack.WorkerCheck.ps1"

function Save-Record([string] $Status, [string] $Reason, [hashtable] $State, [string[]] $Seen) {
    Write-CheckRecord (Get-StackDir) $Resource @{
        status = $Status; reason = $Reason; requested = $State.workers; workersSeen = $Seen
        environment = $State.environmentName; contentRoot = $State.outputDir
    }
}

function Wait-HostStartup([int] $Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)

    do {
        $startup = Get-HostStartup (Read-HostLog $env:DEVHUB_RESOURCE_LOG)

        if (-not $startup) {
            Start-Sleep -Milliseconds $PollMilliseconds
        }
    }
    while (-not $startup -and (Get-Date) -lt $deadline)

    return $startup
}

function Find-StartupProblem([hashtable] $State) {
    $startup = Wait-HostStartup $StartupSeconds

    if (-not $startup) {
        return "The host did not report its environment and content root within $StartupSeconds seconds, so the worker file it read is unknown."
    }

    return (Get-StartupProblem $startup $State) ?? (Get-FileProblem $State)
}

function Watch-Jobs([hashtable] $State) {
    $deadline = (Get-Date).AddSeconds($WatchSeconds)
    $seen = @()
    $recorded = @()

    do {
        $lines = Read-HostLog $env:DEVHUB_RESOURCE_LOG
        $jobs = Get-JobStarts $lines (Get-HostStartup $lines).after
        $seen = Get-WorkersSeen $jobs $State.workers
        $unrequested = Get-UnrequestedJobs $jobs $State.workers

        if ($unrequested.Count -gt 0) {
            return @{ problem = "The host runs a worker that was not asked for: $($unrequested -join ', ')."; seen = $seen }
        }

        if (($seen -join ",") -ne ($recorded -join ",")) {
            Save-Record "verified" $null $State $seen
            $recorded = $seen
        }

        Start-Sleep -Milliseconds $PollMilliseconds
    }
    while ((Get-Date) -lt $deadline)

    return @{ problem = $null; seen = $seen }
}

function Complete-Check([hashtable] $State) {
    $problem = Find-StartupProblem $State

    if ($problem) {
        return @{ problem = $problem; seen = @() }
    }

    Save-Record "verified" $null $State @()
    Write-Host "Worker check: the host read $($State.file); watching its jobs for $WatchSeconds seconds."

    return Watch-Jobs $State
}

function Invoke-Check() {
    $state = Read-JsonFile (Get-StateFilePath (Get-StackDir) $Resource)
    $verdict = Complete-Check $state

    if ($verdict.problem) {
        Save-Record "failed" $verdict.problem $state $verdict.seen

        return $verdict.problem
    }

    Save-Record "ok" $null $state $verdict.seen
    Write-Host "Worker check passed: $(if ($verdict.seen.Count -gt 0) { $verdict.seen -join ", " } else { "no job" }) started."

    return $null
}

function Save-Failure([string] $Problem) {
    Write-CheckRecord (Get-StackDir) $Resource @{ status = "failed"; reason = $Problem; requested = @(); workersSeen = @() }
}

try {
    $problem = Invoke-Check
}
catch {
    $problem = $_.Exception.Message
    Save-Failure $problem
}

if ($problem) {
    Write-Host "Worker check failed: $problem"
    exit 1
}
