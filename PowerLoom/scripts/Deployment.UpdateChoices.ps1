# What the updater does with the apps and options a release adds (user decision 2026-12-01). Loaded by Update-PowerLoom.ps1, whose
# variables ($PowerLoomRoot, $EnvFile, $ApplyChoicesScript) and Invoke-GitIn these functions use; needs Deployment.Apps.ps1 and
# Deployment.Release.ps1.

# The apps and options the release has that this install was never asked about (user decision 2026-12-01), as the popup lists
# them: name, title, kind and whether the install has it already (its box starts ticked). Only while there is a release to
# update to.
function Get-NewChoiceOffers([hashtable]$check) {
    if ($check.commitsBehind -eq 0) {
        return @()
    }

    try {
        $new = Get-NewChoices (Read-ReleaseChoices $check.latestCommit) (Get-Content -Raw $EnvFile)
    }
    catch {
        # A release without a list (an older one) or one that can't be read offers nothing; the update itself goes on.
        Write-Host "No choices are offered with this release: $($_.Exception.Message)"

        return @()
    }

    return @($new | ForEach-Object { @{ name = $_.Name; title = $_.Title; kind = $_.Kind; installed = [bool]$_.Installed } })
}

# The release's own list of choices, read from its commit, not from this checkout.
function Read-ReleaseChoices([string]$commit) {
    $json = (Invoke-GitIn $PowerLoomRoot @("show", "$($commit):./scripts/install-choices.json")) -join "`n"

    return ConvertFrom-ChoicesJson $json
}

# The choices ticked in the popup go in before the build, by the release's own script (its checkout is the one now): the
# profiles and values in .env, and DevHub on this PC. An offered app the install has that was left unticked is removed. A
# line it says as NOTICE is what the user still has to do; it ends the update's message. Whatever else it prints goes to the
# update's log.
function Install-ChosenChoices([hashtable]$check) {
    $chosen = @($check.install | Where-Object { $_ })
    $removed = @(Get-UntickedInstalled $check $chosen)

    if ($chosen.Count -eq 0 -and $removed.Count -eq 0) {
        return
    }

    $output = @(Invoke-ApplyChoicesScript $chosen $removed)

    $output | ForEach-Object { Write-Host $_ }
    $check.notices = @($output | Where-Object { $_ -like "NOTICE: *" } | ForEach-Object { $_ -replace "^NOTICE: ", "" })
}

# The offered choices the install has that the user unticked. A core app (management, flow, config, mcp) is never removed
# headless: the update itself runs through them, so unticking one changes nothing (user decision 2026-12-01).
function Get-UntickedInstalled([hashtable]$check, [string[]]$chosen) {
    $installed = @($check.newChoices | Where-Object { $_.installed -and $_.kind -ne 'app' } | ForEach-Object { $_.name })

    return @($installed | Where-Object { $_ -notin $chosen })
}

function Invoke-ApplyChoicesScript([string[]]$chosen, [string[]]$removed = @()) {
    if (-not (Test-Path -LiteralPath $ApplyChoicesScript)) {
        throw "The release has no Apply-InstallChoices.ps1, so the chosen apps ($(($chosen + $removed) -join ', ')) can't be applied."
    }

    $lines = & (Get-Process -Id $PID).Path -NoProfile -NonInteractive -File $ApplyChoicesScript -Names ($chosen -join ",") -Remove ($removed -join ",") -EnvFile $EnvFile 2>&1

    if ($LASTEXITCODE -ne 0) {
        throw "Installing the chosen apps ($(($chosen + $removed) -join ', ')) failed: $(($lines | Select-Object -Last 3) -join ' ')"
    }

    return @($lines | ForEach-Object { "$_" })
}

# Every choice the update offered, ticked or not, is recorded as offered, so no later update asks about it again. The update is
# over by now: a file that can't be written is a warning, not a failed update.
function Save-OfferedNewChoices([hashtable]$check) {
    $offered = @($check.newChoices | ForEach-Object { $_.name } | Where-Object { $_ })

    if ($offered.Count -eq 0) {
        return
    }

    try {
        Save-OfferedChoices $EnvFile $offered
    }
    catch {
        Write-Warning "The choices offered by this update could not be recorded in .env, so the next update asks about them again: $($_.Exception.Message)"
    }
}

# What the popup says once the update is over: the new version, then what is left to do of the choices the user made.
function Format-UpdatedMessage([string]$target, [hashtable]$check) {
    return (@("Updated to $target.") + @($check.notices | Where-Object { $_ })) -join " "
}

# The names the user ticked, kept to the choices this check offered: nothing else is ever applied.
function Get-ChosenOffers([hashtable]$check, $instruction) {
    $offered = @($check.newChoices | ForEach-Object { $_.name } | Where-Object { $_ })

    return @($instruction.install | Where-Object { $_ -in $offered })
}

