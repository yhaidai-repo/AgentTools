# What a background host says about itself, judged against the worker configuration DevHub wrote for it (dot-sourced).
#
# The host's own startup lines ("Hosting environment", "Content root path") show which workerConfigs files it read, and its
# job start lines show which workers run. The host's console is mirrored by the AppHost into the file DEVHUB_RESOURCE_LOG
# names. A host that reads other files than the ones written would run the environment's own workers on a shared database:
# the check fails closed on every mismatch.

$HostEnvironmentPattern = "Hosting environment: (?<value>.+?)\s*$"
$HostContentRootPattern = "Content root path: (?<value>.+?)\s*$"
$JobStartedPattern = "(?<job>[A-Za-z0-9_]+) job starting in thread"
$AnsiPattern = "\x1b\[[0-9;]*[A-Za-z]"

function Read-HostLog([string] $Path) {
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) {
        return @()
    }

    $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)

    try {
        $text = [IO.StreamReader]::new($stream).ReadToEnd()
    }
    finally {
        $stream.Dispose()
    }

    return @($text -split "\r?\n" | ForEach-Object { $_ -replace $AnsiPattern, "" })
}

# The values of the last startup lines and where the last start's lines begin; $null until both lines are there.
function Get-HostStartup([string[]] $Lines) {
    $rootIndex = Find-LastMatch $Lines $HostContentRootPattern
    $environmentIndex = Find-LastMatch $Lines $HostEnvironmentPattern

    if ($rootIndex -lt 0 -or $environmentIndex -lt 0) {
        return $null
    }

    return @{
        contentRoot = ([regex]::Match($Lines[$rootIndex], $HostContentRootPattern)).Groups["value"].Value
        environment = ([regex]::Match($Lines[$environmentIndex], $HostEnvironmentPattern)).Groups["value"].Value
        after = [Math]::Max($rootIndex, $environmentIndex)
    }
}

function Find-LastMatch([string[]] $Lines, [string] $Pattern) {
    for ($index = $Lines.Count - 1; $index -ge 0; $index--) {
        if ($Lines[$index] -match $Pattern) {
            return $index
        }
    }

    return -1
}

# The jobs that started after the host's startup lines.
function Get-JobStarts([string[]] $Lines, [int] $After) {
    $started = @($Lines | Select-Object -Skip ($After + 1) | ForEach-Object { [regex]::Match($_, $JobStartedPattern) } | Where-Object { $_.Success })

    return @($started | ForEach-Object { $_.Groups["job"].Value } | Sort-Object -Unique)
}

# A job ProcessFileHistoryJob runs for the worker ProcessFileHistoryWorker: the names meet without "Job" and "Worker".
function Get-JobKey([string] $Job) {
    return $Job -replace "Job", ""
}

function Get-WorkerKey([string] $Worker) {
    return $Worker -replace "Worker$", ""
}

function Get-UnrequestedJobs([string[]] $Jobs, [string[]] $RequestedWorkers) {
    $requested = @($RequestedWorkers | ForEach-Object { Get-WorkerKey $_ })

    return @($Jobs | Where-Object { (Get-JobKey $_) -notin $requested })
}

# The started jobs by the name of their requested worker; one that was not requested keeps the job's name.
function Get-WorkersSeen([string[]] $Jobs, [string[]] $RequestedWorkers) {
    return @($Jobs | ForEach-Object { Get-SeenName $_ $RequestedWorkers } | Sort-Object -Unique)
}

function Get-SeenName([string] $Job, [string[]] $RequestedWorkers) {
    $worker = $RequestedWorkers | Where-Object { (Get-WorkerKey $_) -eq (Get-JobKey $Job) } | Select-Object -First 1

    return $worker ?? $Job
}

# Why the host did not read the files written for it, or $null.
function Get-StartupProblem([hashtable] $Startup, [hashtable] $State) {
    if ((Format-FolderName $Startup.contentRoot) -ine (Format-FolderName $State.outputDir)) {
        return "The host's content root is $($Startup.contentRoot), not the build output $($State.outputDir) the worker file was written to: it would read the project's own workerConfigs files."
    }

    if ($Startup.environment -ine $State.environmentName) {
        return "The host runs in environment '$($Startup.environment)', but the worker file was written for '$($State.environmentName)': it would read another workerConfigs file."
    }

    return $null
}

function Get-FileProblem([hashtable] $State) {
    if (-not (Test-Path -LiteralPath $State.file)) {
        return "The worker file $($State.file) is gone."
    }

    if ((Get-Content -Raw -LiteralPath $State.file).Trim() -ne $State.content.Trim()) {
        return "The worker file $($State.file) no longer holds the configuration DevHub wrote: a build or another stack replaced it."
    }

    return $null
}

function Write-CheckRecord([string] $StackDirectory, [string] $Resource, [hashtable] $Record) {
    $path = Join-Path $StackDirectory "worker-check-$Resource.json"
    $temporary = "$path.tmp"
    $Record.updatedAt = (Get-Date).ToUniversalTime().ToString("o")

    New-Item -ItemType Directory -Force -Path $StackDirectory | Out-Null
    $Record | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $temporary -Encoding utf8NoBOM
    Move-Item -LiteralPath $temporary -Destination $path -Force
}
