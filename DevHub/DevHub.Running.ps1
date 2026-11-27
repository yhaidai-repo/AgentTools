# The DevHub that runs on this PC (dot-sourced by DevHub.Host.ps1): its scheduled task, its stacks and its processes.

$DevHubTaskName = "PowerLoom DevHub"

function Test-DevHubTask() {
    return [bool](Get-ScheduledTask -TaskName $DevHubTaskName -ErrorAction SilentlyContinue)
}

# The Start-DevHub.ps1 the scheduled task runs; $null without a task.
function Get-DevHubTaskStartScript() {
    $task = Get-ScheduledTask -TaskName $DevHubTaskName -ErrorAction SilentlyContinue

    if (-not $task) {
        return $null
    }

    $match = [regex]::Match("$($task.Actions[0].Arguments)", '-File "([^"]+)"')

    return $match.Success ? $match.Groups[1].Value : $null
}

# The tool folders whose DevHub may be running: this one, and the one the scheduled task starts from.
function Get-DevHubToolFolders() {
    $taskScript = Get-DevHubTaskStartScript
    $folders = @($PSScriptRoot)

    if ($taskScript) {
        $folders += Split-Path -Parent $taskScript
    }

    return @($folders | ForEach-Object { [IO.Path]::GetFullPath($_) } | Select-Object -Unique)
}

# The service itself, from those folders' builds. [IO.Path], not Join-Path: the task may name a drive that is gone.
function Get-DevHubProcesses() {
    $builds = @(Get-DevHubToolFolders | ForEach-Object { [IO.Path]::Combine($_, "DevHub", "bin") + [IO.Path]::DirectorySeparatorChar })

    return @(Get-Process -Name DevHub -ErrorAction SilentlyContinue | Where-Object { Test-PathStartsWithAny $_.Path $builds })
}

function Test-PathStartsWithAny([string] $Path, [string[]] $Folders) {
    return [bool]($Folders | Where-Object { $Path.StartsWith($_, [StringComparison]::OrdinalIgnoreCase) })
}

# The shells running Start-DevHub.ps1 from those folders: they start a DevHub that ends with a failure again.
function Get-DevHubStartShells() {
    $scripts = @(Get-DevHubToolFolders | ForEach-Object { [IO.Path]::Combine($_, "Start-DevHub.ps1") })
    $shells = Get-CimInstance Win32_Process -Filter "Name = 'pwsh.exe'" | Where-Object { $_.ProcessId -ne $PID }

    return @($shells | Where-Object { Test-TextContainsAny $_.CommandLine $scripts })
}

function Test-TextContainsAny([string] $Text, [string[]] $Parts) {
    return [bool]($Parts | Where-Object { $Text.Contains($_, [StringComparison]::OrdinalIgnoreCase) })
}

function Get-DevHubStacks([int] $Port, [string] $Token) {
    # Assigned first: Invoke-RestMethod writes a JSON array as one object, and returning the variable lists its items.
    $stacks = Invoke-RestMethod "http://127.0.0.1:$Port/stacks" -Headers @{ Authorization = "Bearer $Token" } -TimeoutSec 10

    return $stacks
}

# The projects whose stack a restart would stop. A running DevHub that doesn't answer counts: nothing rules a stack out.
function Get-DevHubRunningProjects([int] $Port, [string] $Token) {
    if (-not (Get-DevHubProcesses)) {
        return @()
    }

    try {
        return @(Get-DevHubStacks $Port $Token | Where-Object { $_.phase -ne "idle" } | ForEach-Object { $_.project })
    }
    catch {
        return @("unknown: DevHub did not answer")
    }
}

# A stack outlives a killed DevHub (its AppHost keeps running), so DevHub is asked to stop its stacks first.
function Stop-DevHubStacks([int] $Port, [string] $Token) {
    try {
        foreach ($stack in Get-DevHubStacks $Port $Token) {
            Stop-DevHubStack $Port $Token $stack.project
        }
    }
    catch {
        Write-Warning "DevHub's stacks could not be stopped ($($_.Exception.Message)); check for running apps."
    }
}

function Stop-DevHubStack([int] $Port, [string] $Token, [string] $Project) {
    $uri = "http://127.0.0.1:$Port/stack?project=$([uri]::EscapeDataString($Project))"

    Invoke-RestMethod -Method Delete -Uri $uri -Headers @{ Authorization = "Bearer $Token" } -TimeoutSec 180 | Out-Null
}

# The starting shells end first, so none of them starts DevHub again while it is being stopped.
function Stop-DevHubProcesses() {
    $ids = @(Get-DevHubStartShells | ForEach-Object { $_.ProcessId }) + @(Get-DevHubProcesses | ForEach-Object { $_.Id })

    foreach ($id in $ids) {
        Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
        Wait-Process -Id $id -Timeout 30 -ErrorAction SilentlyContinue
    }
}

# Stacks, then the task, then whatever it left running.
function Stop-RunningDevHub([string] $Token) {
    if ((Get-DevHubProcesses) -and $Token) {
        Stop-DevHubStacks $DevHubDefaultPort $Token
    }

    if (Test-DevHubTask) {
        Stop-ScheduledTask -TaskName $DevHubTaskName
    }

    # Ending the task doesn't reliably end the processes it started.
    Stop-DevHubProcesses
}
