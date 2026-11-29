# The window an update someone asked for opens on this PC's desktop (Update-PowerLoom.ps1, user decision 2026-11-29): it
# shows the update's log as the updater writes it and, once the updater has ended, says how the update went and waits for
# Enter. Closing it early leaves the update running: the updater writes the log and never waits for this window.
#
#   pwsh scripts/Show-UpdateLog.ps1 -LogPath <logs/update-....log> -UpdaterId <the updater's process id>
param(
    [Parameter(Mandatory)][string]$LogPath,
    [Parameter(Mandatory)][int]$UpdaterId
)

$ErrorActionPreference = "Stop"
$PollSeconds = 1
# The lines Send-Progress in Update-PowerLoom.ps1 writes when an update is over.
$OutcomePattern = '^Update (idle|failed): (.*)$'

function Test-UpdaterRunning {
    return $null -ne (Get-Process -Id $UpdaterId -ErrorAction SilentlyContinue)
}

# Whether the updater still runs is asked before each read, so the last read takes in what it wrote before it ended.
function Show-LogUntilUpdaterEnds {
    $position = 0L

    do {
        $isRunning = Test-UpdaterRunning
        $position = Write-NewLogText $position
        Start-Sleep -Seconds $PollSeconds
    } while ($isRunning)
}

# The updater keeps the log open while it writes it: it is read shared, from where the last read stopped.
function Write-NewLogText([long]$position) {
    $stream = [IO.File]::Open($LogPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)

    try {
        $stream.Seek($position, [IO.SeekOrigin]::Begin) | Out-Null
        $reader = [IO.StreamReader]::new($stream)
        Write-Host -NoNewline $reader.ReadToEnd()

        return $stream.Position
    }
    finally {
        $stream.Dispose()
    }
}

function Get-UpdateOutcome {
    $last = Select-String -LiteralPath $LogPath -Pattern $OutcomePattern | Select-Object -Last 1

    if (-not $last) {
        return @{ text = "The updater ended without saying how the update went: the log above shows its last steps."; color = "Yellow" }
    }

    $phase = $last.Matches[0].Groups[1].Value
    $message = $last.Matches[0].Groups[2].Value

    if ($phase -eq "failed") {
        return @{ text = "Update failed: $message"; color = "Red" }
    }

    return @{ text = "Update finished: $message"; color = "Green" }
}

function Show-UpdateOutcome {
    $outcome = Get-UpdateOutcome

    Write-Host ""
    Write-Host $outcome.text -ForegroundColor $outcome.color
    Read-Host "Press Enter to close this window" | Out-Null
}

$Host.UI.RawUI.WindowTitle = "PowerLoom update"
Show-LogUntilUpdaterEnds
Show-UpdateOutcome
