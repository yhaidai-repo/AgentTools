# Runs PowerLoom's test suites one after another, so a run can be followed while it goes: one line when a suite starts and
# one when it ends, progress in logs/suites-status.json and each suite's full output in logs/suites/<suite>.log.
#
#   pwsh scripts/Run-Suites.ps1                                  # every suite
#   pwsh scripts/Run-Suites.ps1 -Only pester,typecheck           # some of them
#   pwsh scripts/Run-Suites.ps1 -Only npm                        # every npm package; one is npm:@powerloom/core
#
# The suites need npm ci at the repository root, and the .NET suite needs Docker (Testcontainers).
param(
    [string[]]$Only
)

$ErrorActionPreference = "Stop"

$NpmSuitePrefix = "npm:"
$ShownFailedTestsLimit = 10

# Pester runs in its own process, so a suite can't leave modules or variables behind in this one. The marked lines are
# what Read-PesterResult reads.
$PesterCommand = @'
$result = Invoke-Pester -Path 'scripts/Tests' -Output Detailed -PassThru
$result.Failed | ForEach-Object { "##failed $($_.ExpandedPath)" }
$result.FailedContainers | ForEach-Object { "##failed $($_.Item)" }
"##counts passed=$($result.PassedCount) failed=$($result.FailedCount)"
if ($result.Result -ne 'Passed') { exit 1 }
'@

function New-Suite([string]$Name, [string]$Parser, [string]$Directory, [string]$Command, [string[]]$Arguments) {
    return [pscustomobject]@{
        Name      = $Name
        Parser    = $Parser
        Directory = $Directory
        Command   = $Command
        Arguments = $Arguments
        Total     = 0
    }
}

function Get-WorkspacePackages([string]$RepositoryRoot) {
    $root = Get-Content -LiteralPath (Join-Path $RepositoryRoot "package.json") -Raw | ConvertFrom-Json

    foreach ($pattern in $root.workspaces) {
        $files = Join-Path $RepositoryRoot $pattern "package.json"

        Get-Item -Path $files -ErrorAction SilentlyContinue |
            Sort-Object FullName |
            ForEach-Object { Get-Content -LiteralPath $_.FullName -Raw | ConvertFrom-Json }
    }
}

# The terminal logger is off so that the summary and failed test lines keep the form Read-DotnetResult reads.
function Get-SuiteCatalog([string]$PowerLoomRoot) {
    $repositoryRoot = Split-Path -Parent $PowerLoomRoot
    $packages = @(Get-WorkspacePackages $repositoryRoot)

    New-Suite "dotnet" "Dotnet" $PowerLoomRoot "dotnet" @("test", "PowerLoom.slnx", "--tl:off")
    New-Suite "pester" "Pester" $PowerLoomRoot "pwsh" @("-NoProfile", "-Command", $PesterCommand)

    $typecheck = New-Suite "typecheck" "Typecheck" $repositoryRoot "npm" @("run", "typecheck")
    $typecheck.Total = @($packages | Where-Object { $_.scripts.typecheck }).Count
    $typecheck

    foreach ($package in $packages | Where-Object { $_.scripts.test }) {
        New-Suite "$NpmSuitePrefix$($package.name)" "Node" $repositoryRoot "npm" @("run", "test", "-w", $package.name)
    }
}

function Test-SuiteRequested($Suite, [string[]]$Names) {
    if ($Suite.Name -in $Names) {
        return $true
    }

    return "npm" -in $Names -and $Suite.Name.StartsWith($NpmSuitePrefix)
}

# pwsh -File passes "-Only a,b" as one text, so the names are split here.
function Select-Suites($Catalog, [string[]]$Only) {
    $names = @($Only | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })

    if ($names.Count -eq 0) {
        return $Catalog
    }

    $known = @($Catalog.Name) + "npm"
    $unknown = @($names | Where-Object { $_ -notin $known })

    if ($unknown.Count -gt 0) {
        throw "Unknown suite '$($unknown -join "', '")'. Suites: $($known -join ', ')."
    }

    return $Catalog | Where-Object { Test-SuiteRequested $_ $names }
}

function Invoke-SuiteCommand($Suite, [string]$LogFile) {
    Push-Location -LiteralPath $Suite.Directory

    try {
        $global:LASTEXITCODE = 0
        $arguments = $Suite.Arguments

        & $Suite.Command @arguments 2>&1 | Out-File -LiteralPath $LogFile -Encoding utf8

        return $global:LASTEXITCODE
    }
    catch {
        Add-Content -LiteralPath $LogFile -Value "$_"

        return 1
    }
    finally {
        Pop-Location
    }
}

function Remove-AnsiCodes([string[]]$Lines) {
    return $Lines -replace "\x1b\[[0-9;]*m", ""
}

function New-SuiteResult([int]$Passed, [int]$Failed, [string[]]$FailedTests) {
    return [pscustomobject]@{
        Passed      = $Passed
        Failed      = $Failed
        FailedTests = @($FailedTests | Where-Object { $_ } | Select-Object -Unique)
    }
}

function Get-MatchedNames([string[]]$Lines, [string]$Pattern) {
    foreach ($line in $Lines) {
        if ($line -cmatch $Pattern) {
            $Matches.name
        }
    }
}

function Measure-MatchedNumbers([string[]]$Lines, [string]$Pattern) {
    $numbers = Get-MatchedNames $Lines $Pattern

    return [int]($numbers | Measure-Object -Sum).Sum
}

# One summary line per test project, so the counts are added up.
function Read-DotnetResult([string[]]$Lines) {
    $passed = Measure-MatchedNumbers $Lines "Failed:\s*\d+,\s*Passed:\s*(?<name>\d+)"
    $failed = Measure-MatchedNumbers $Lines "Failed:\s*(?<name>\d+),\s*Passed:"
    $names = Get-MatchedNames $Lines "^\s+Failed (?<name>.+) \[[^\[\]]+\]\s*$"

    return New-SuiteResult $passed $failed $names
}

function Read-PesterResult([string[]]$Lines) {
    $passed = Measure-MatchedNumbers $Lines "^##counts passed=(?<name>\d+)"
    $failed = Measure-MatchedNumbers $Lines "^##counts passed=\d+ failed=(?<name>\d+)"
    $names = Get-MatchedNames $Lines "^##failed (?<name>.+)$"

    return New-SuiteResult $passed $failed $names
}

# tsc reports no counts, so a workspace counts as one: npm names each one that failed. A failure npm names no workspace
# for (npm itself broke) leaves nothing counted as passed.
function Read-TypecheckResult([string[]]$Lines, [int]$ExitCode, [int]$Total) {
    $names = @(Get-MatchedNames $Lines "^npm error workspace (?<name>@?[^@\s]+)" | Select-Object -Unique)
    $isUnexplained = $ExitCode -ne 0 -and $names.Count -eq 0
    $passed = if ($isUnexplained) { 0 } else { $Total - $names.Count }

    return New-SuiteResult $passed $names.Count $names
}

# Node's summary starts with ℹ (spec reporter) or # (TAP). The failed tests are repeated, leaf tests only, after the
# "failing tests" heading.
function Read-NodeResult([string[]]$Lines) {
    $passed = Measure-MatchedNumbers $Lines "^(ℹ|#) pass (?<name>\d+)"
    $failed = Measure-MatchedNumbers $Lines "^(ℹ|#) (fail|cancelled) (?<name>\d+)"
    $report = @($Lines | Select-Object -Skip ([array]::IndexOf($Lines, "✖ failing tests:") + 1))
    $names = Get-MatchedNames $report "^✖ (?<name>.+?) \([\d.]+ms\)"

    return New-SuiteResult $passed $failed $names
}

function Read-SuiteResult($Suite, [string]$LogFile, [int]$ExitCode) {
    $lines = @()

    if (Test-Path -LiteralPath $LogFile) {
        $lines = @(Remove-AnsiCodes @(Get-Content -LiteralPath $LogFile -Encoding utf8))
    }

    switch ($Suite.Parser) {
        "Dotnet" { return Read-DotnetResult $lines }
        "Pester" { return Read-PesterResult $lines }
        "Typecheck" { return Read-TypecheckResult $lines $ExitCode $Suite.Total }
        "Node" { return Read-NodeResult $lines }
    }
}

function Format-Duration([timespan]$Duration) {
    return "{0}:{1:00}" -f [math]::Floor($Duration.TotalMinutes), $Duration.Seconds
}

function Format-StartLine([string]$Name, [datetime]$StartedAt) {
    return "▶ $Name started $($StartedAt.ToString('HH:mm'))"
}

function Format-FailedTests([string[]]$Names) {
    if ($Names.Count -eq 0) {
        return ""
    }

    $shown = @($Names | Select-Object -First $ShownFailedTestsLimit)
    $hidden = $Names.Count - $shown.Count
    $more = if ($hidden -gt 0) { " (+$hidden more)" } else { "" }

    return ": $($shown -join '; ')$more"
}

function Format-EndLine($Record) {
    $mark = if ($Record.state -eq "passed") { "✔" } else { "✖" }
    $duration = Format-Duration ($Record.finishedAt - $Record.startedAt)
    $failedTests = Format-FailedTests $Record.failedTests

    return "$mark $($Record.name) passed $($Record.passed) failed $($Record.failed) in $duration$failedTests"
}

function New-SuiteRecord($Suite, [string]$LogsRoot) {
    $logName = $Suite.Name -replace "[^A-Za-z0-9._-]+", "-"

    return [pscustomobject]@{
        name        = $Suite.Name
        state       = "pending"
        passed      = 0
        failed      = 0
        startedAt   = $null
        finishedAt  = $null
        failedTests = @()
        log         = Join-Path $LogsRoot "suites" "$logName.log"
    }
}

# processId lets a reader tell a run that is going from one that was stopped before it could say so.
function New-RunStatus($Suites, [string]$LogsRoot) {
    return [pscustomobject]@{
        state      = "running"
        processId  = $PID
        startedAt  = Get-Date
        finishedAt = $null
        suites     = @($Suites | ForEach-Object { New-SuiteRecord $_ $LogsRoot })
    }
}

# Written beside the file and moved over it, so a reader never sees half a file.
function Save-RunStatus($Status, [string]$LogsRoot) {
    $file = Join-Path $LogsRoot "suites-status.json"
    $draft = "$file.tmp"

    $Status | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $draft -Encoding utf8
    Move-Item -LiteralPath $draft -Destination $file -Force
}

function Start-SuiteRecord($Record) {
    $Record.state = "running"
    $Record.startedAt = Get-Date
}

# The exit code decides too: a suite that broke before it could count a test has failed.
function Complete-SuiteRecord($Record, $Result, [int]$ExitCode) {
    $hasPassed = $ExitCode -eq 0 -and $Result.Failed -eq 0

    $Record.state = if ($hasPassed) { "passed" } else { "failed" }
    $Record.passed = $Result.Passed
    $Record.failed = $Result.Failed
    $Record.failedTests = $Result.FailedTests
    $Record.finishedAt = Get-Date
}

function Invoke-Suite($Suite, $Record, $Status, [string]$LogsRoot) {
    Start-SuiteRecord $Record
    Save-RunStatus $Status $LogsRoot
    Write-Host (Format-StartLine $Record.name $Record.startedAt)

    Remove-Item -LiteralPath $Record.log -Force -ErrorAction SilentlyContinue
    $exitCode = Invoke-SuiteCommand $Suite $Record.log
    $result = Read-SuiteResult $Suite $Record.log $exitCode

    Complete-SuiteRecord $Record $result $exitCode
    Save-RunStatus $Status $LogsRoot
    Write-Host (Format-EndLine $Record)
}

function Complete-RunStatus($Status) {
    $unpassed = @($Status.suites | Where-Object { $_.state -ne "passed" })

    $Status.state = if ($unpassed.Count -eq 0) { "passed" } else { "failed" }
    $Status.finishedAt = Get-Date
}

# Returns the run's exit code: 0 only when every suite passed. A run that is stopped halfway is saved as failed.
function Invoke-SuiteRun($Suites, [string]$LogsRoot) {
    $suiteList = @($Suites)
    $status = New-RunStatus $suiteList $LogsRoot

    New-Item -ItemType Directory -Force (Join-Path $LogsRoot "suites") | Out-Null
    Save-RunStatus $status $LogsRoot

    try {
        for ($index = 0; $index -lt $suiteList.Count; $index++) {
            Invoke-Suite $suiteList[$index] $status.suites[$index] $status $LogsRoot
        }
    }
    finally {
        Complete-RunStatus $status
        Save-RunStatus $status $LogsRoot
    }

    return [int]($status.state -ne "passed")
}

if ($MyInvocation.InvocationName -ne '.') {
    $powerLoomRoot = Split-Path -Parent $PSScriptRoot
    $suites = Select-Suites @(Get-SuiteCatalog $powerLoomRoot) $Only
    $callersEncoding = [Console]::OutputEncoding

    # The suites write UTF-8 (Node's ✔ and ✖ among it), and so do the lines read from this script.
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $env:DOTNET_CLI_UI_LANGUAGE = "en"

    try {
        $exitCode = Invoke-SuiteRun $suites (Join-Path $powerLoomRoot "logs")
    }
    finally {
        [Console]::OutputEncoding = $callersEncoding
    }

    exit $exitCode
}
