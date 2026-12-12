# The apps PowerLoom installs (user decision 2026-11-08), shared by install.ps1 and deploy-web.ps1. The API, the database and
# the agent-runner are always installed. Each app is a compose profile (and a service); the optional extras are profiles
# too. The choice is COMPOSE_PROFILES in .env. An .env from before the choice names no app, which means every app.
# A host choice runs on this PC instead of in Docker: no profile, installed while .env marks it so.
# The choices are data, in install-choices.json beside this file, so the updater can read a release's list with `git show`
# without running anything of it. The install records the choices it has offered (INSTALL_CHOICES_OFFERED in .env), so an
# update asks only about the ones that are new since (user decision 2026-12-01).

$InstallChoicesFile = Join-Path $PSScriptRoot 'install-choices.json'
$OfferedVariable = 'INSTALL_CHOICES_OFFERED'

# Kind app: a profile and the service it starts (UrlVariable: the .env variable holding its address for the other apps' links;
# set but empty = not installed, unset = the local address). Kind option: a profile that also needs .env values (Address is
# what AddressVariable holds when it is on, Secrets are generated; Services are the ones it starts that the deploy recreates with the
# runner, in that order, Build the one built from its own Dockerfile: Deployment.OptionServices.ps1; Service the one container
# an option has that nothing recreates, removed when it is off). Kind host: installed on this PC (Deployment.DevHub.ps1);
# MarkerVariable is true while it is.
# IntroducedWithRecord: added with the offered record (informational: an .env without the record is offered every choice).
# RanBeforeChoice: ran in every install before it became a choice, so an .env from before the record keeps it on.
function Get-InstallChoices {
    return ConvertFrom-ChoicesJson (Get-Content -Raw -LiteralPath $InstallChoicesFile)
}

# The choices as the data file holds them (a release's copy is read from git by the updater, which has the text only).
function ConvertFrom-ChoicesJson([string]$Json) {
    return @($Json | ConvertFrom-Json)
}

function Get-ChoiceNames([string]$Kind) {
    return @(Get-InstallChoices | Where-Object { -not $Kind -or $_.Kind -eq $Kind } | ForEach-Object { $_.Name })
}

function Get-AppServices {
    return @(Get-InstallChoices | Where-Object { $_.Kind -eq 'app' } | ForEach-Object { $_.Service })
}

# The services that hold no data and are removed when their choice is off: the apps' and the options' single container.
function Get-RemovableServices {
    return @(Get-InstallChoices | Where-Object { $_.Kind -in 'app', 'option' -and $_.Service } | ForEach-Object { $_.Service })
}

function New-AppSelection([string[]]$Names, [string]$Problem) {
    return [pscustomobject]@{ Names = @($Names); Problem = $Problem }
}

function Split-ChoiceTokens([string[]]$Values) {
    return @($Values | ForEach-Object { $_ -split '[,;\s]+' } | Where-Object { $_ } | ForEach-Object { $_.ToLowerInvariant() } | Select-Object -Unique)
}

# The names (apps and options, in the checklist's order) or the problem with them; -Apps and the checklist both end here.
# An install needs at least one app: an .env without any means "every app".
function Resolve-AppNames([string[]]$Values) {
    $requested = Split-ChoiceTokens $Values
    $unknown = @($requested | Where-Object { $_ -notin (Get-ChoiceNames) })

    if ($unknown.Count -gt 0) {
        return New-AppSelection @() "Unknown: $($unknown -join ', '). Choose from: $((Get-ChoiceNames) -join ', ')."
    }

    $names = @(Get-ChoiceNames | Where-Object { $_ -in $requested })

    if (@($names | Where-Object { $_ -in (Get-ChoiceNames 'app') }).Count -eq 0) {
        return New-AppSelection $names "Choose at least one app: $((Get-ChoiceNames 'app') -join ', ')."
    }

    return New-AppSelection $names $null
}

function Get-EnvLineValue([string]$Text, [string]$Key) {
    $match = [regex]::Match($Text, "(?m)^$Key=([^\r\n]*)")

    if (-not $match.Success) {
        return ""
    }

    return ($match.Groups[1].Value -replace "\s+#.*$", "").Trim()
}

# Replaces the key's whole line (the example's comment after a value goes with it), or adds the line at the end; keeps the
# file's line endings.
function Set-EnvLine([string]$Text, [string]$Key, [string]$Value) {
    if ($Text -match "(?m)^$Key=") {
        return [regex]::Replace($Text, "(?m)^$Key=[^\r\n]*", "$Key=$($Value.Replace('$', '$$'))")
    }

    $newline = if ($Text.Contains("`r`n")) { "`r`n" } else { "`n" }
    $separator = if ($Text -eq "" -or $Text.EndsWith("`n")) { "" } else { $newline }

    return "$Text$separator$Key=$Value$newline"
}

# A value that is already set stays.
function Set-EnvDefault([string]$Text, [string]$Key, [string]$Value) {
    if (Get-EnvLineValue $Text $Key) {
        return $Text
    }

    return Set-EnvLine $Text $Key $Value
}

function Remove-EmptyEnvLine([string]$Text, [string]$Key) {
    return [regex]::Replace($Text, "(?m)^$Key=[ \t]*\r?(\n|\z)", "")
}

function Set-EnvValues {
    param(
        [Parameter(Mandatory)][string]$Text,
        [Parameter(Mandatory)][System.Collections.IDictionary]$Values
    )

    foreach ($key in $Values.Keys) {
        $Text = Set-EnvLine $Text $key $Values[$key]
    }

    return $Text
}

function Get-ProfileList([string]$Text) {
    return Get-EnvList $Text "COMPOSE_PROFILES"
}

# An .env that names no app profile is one from before the apps were chosen: every app stays (user decision 2026-11-08).
function Add-LegacyAppProfiles([string]$Text) {
    $profiles = Get-ProfileList $Text

    if (@($profiles | Where-Object { $_ -in (Get-ChoiceNames 'app') }).Count -gt 0) {
        return $Text
    }

    return Set-EnvLine $Text "COMPOSE_PROFILES" ((@(Get-ChoiceNames 'app') + $profiles) -join ",")
}

# What the .env installs: the apps and options of COMPOSE_PROFILES and the host choices, in the checklist's order.
function Get-InstalledChoices([string]$Text) {
    return Get-InstalledChoiceNames (Add-LegacyChoices (Add-LegacyAppProfiles $Text))
}

function Get-InstalledChoiceNames([string]$Text) {
    $profiles = @(Get-ProfileList $Text | Where-Object { $_ -notin (Get-ChoiceNames 'host') })
    $installed = $profiles + @(Get-InstalledHostChoices $Text)

    return @(Get-ChoiceNames | Where-Object { $_ -in $installed })
}

function Test-OfferedRecorded([string]$Text) {
    return $Text -match "(?m)^$OfferedVariable="
}

# The one rule for an .env that has no INSTALL_CHOICES_OFFERED (an install from before the record, one that updates from main
# had no app selection at all): it was never asked about anything, so nothing counts as offered (user decision 2026-12-01) and
# an update or the install offers every choice once, ticked where the install has it. SearXNG, which ran before it was a choice,
# is switched on in COMPOSE_PROFILES so it keeps running until the user decides.
function Add-LegacyChoices([string]$Text) {
    if (Test-OfferedRecorded $Text) {
        return $Text
    }

    return Set-OfferedChoices (Add-RanBeforeProfiles $Text) @()
}

function Add-RanBeforeProfiles([string]$Text) {
    $profiles = @(Get-ProfileList $Text)
    $ranBefore = @(Get-InstallChoices | Where-Object { $_.RanBeforeChoice -and $_.Name -notin $profiles } | ForEach-Object { $_.Name })

    if ($ranBefore.Count -eq 0) {
        return $Text
    }

    return Set-EnvLine $Text "COMPOSE_PROFILES" (($profiles + $ranBefore) -join ",")
}

# The checklist's order, then the names this release doesn't know (an .env written by a later release).
function Set-OfferedChoices([string]$Text, [string[]]$Names) {
    $known = @(Get-ChoiceNames | Where-Object { $_ -in $Names })
    $unknown = @($Names | Where-Object { $_ -and $_ -notin (Get-ChoiceNames) } | Select-Object -Unique)

    return Set-EnvLine $Text $OfferedVariable (($known + $unknown) -join ",")
}

# The choices the install has been asked about (an .env without the record: see Add-LegacyChoices).
function Get-OfferedChoices([string]$Text) {
    return @(Get-EnvList (Add-LegacyChoices $Text) $OfferedVariable)
}

# A comma or space separated .env value as a list.
function Get-EnvList([string]$Text, [string]$Key) {
    return @((Get-EnvLineValue $Text $Key) -split "[,\s]+" | Where-Object { $_ })
}

# The offered record, grown by the names just offered.
function Add-OfferedChoices([string]$Text, [string[]]$Names) {
    $Text = Add-LegacyChoices $Text

    return Set-OfferedChoices $Text (@(Get-EnvList $Text $OfferedVariable) + $Names)
}

# The choices of a list (a release's) that the install was never asked about: what an update offers. A core app (kind app) is
# always installed and never a choice here (user decision 2026-12-01); Save-OfferedNewChoices records them as offered. One the
# install already has (a profile this checkout does not know yet counts as had) is offered with Installed set, so its box starts
# ticked.
function Get-NewChoices($Choices, [string]$Text) {
    $offered = Get-OfferedChoices $Text
    $installed = @(Get-InstalledChoices $Text) + @(Get-ProfileList $Text)

    $new = @($Choices | Where-Object { $_.Kind -ne 'app' -and $_.Name -notin $offered })

    return @($new | ForEach-Object { $_ | Select-Object *, @{ Name = 'Installed'; Expression = { $_.Name -in $installed } } })
}

function Get-InstalledHostChoices([string]$Text) {
    $hosts = Get-InstallChoices | Where-Object { $_.Kind -eq 'host' }

    return @($hosts | Where-Object { (Get-EnvLineValue $Text $_.MarkerVariable) -eq 'true' } | ForEach-Object { $_.Name })
}

# The chosen names first, then the profiles the installer doesn't know (kept as they are).
function Set-ChosenProfiles([string]$Text, [string[]]$Names) {
    $others = @(Get-ProfileList $Text | Where-Object { $_ -notin (Get-ChoiceNames) })
    $chosen = @(Get-ChoiceNames | Where-Object { $_ -in $Names -and $_ -notin (Get-ChoiceNames 'host') })
    $profiles = $chosen + $others

    return Set-EnvLine $Text "COMPOSE_PROFILES" ($profiles -join ",")
}

# An app that isn't installed gets its address variable set empty, which hides its links in the other apps; an installed one
# loses an empty line (a value someone set stays).
function Set-AppUrls([string]$Text, [string[]]$Names) {
    foreach ($choice in @(Get-InstallChoices | Where-Object { $_.UrlVariable })) {
        $Text = Set-AppUrl $Text $choice ($choice.Name -in $Names)
    }

    return $Text
}

function Set-AppUrl([string]$Text, $Choice, [bool]$Installed) {
    if ($Installed) {
        return Remove-EmptyEnvLine $Text $Choice.UrlVariable
    }

    return Set-EnvLine $Text $Choice.UrlVariable ""
}

# The service token of PowerLoom's own callers (POWERLOOM_SERVICE_TOKEN in the env file): the API refuses writes without it.
# 32 random bytes from the system's generator, hex.
function New-ServiceToken {
    return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
}

# Generated once per install into the env file the deployment reads and never printed; an existing value is kept.
function Initialize-ServiceToken([string]$EnvFile) {
    if (-not (Test-Path $EnvFile)) {
        Write-Warning "No env file at ${EnvFile}: POWERLOOM_SERVICE_TOKEN was not generated."

        return
    }

    if (Add-EnvToken $EnvFile "POWERLOOM_SERVICE_TOKEN") {
        Write-Host "POWERLOOM_SERVICE_TOKEN generated in $EnvFile (not shown)."
    }
}

# The person token (POWERLOOM_PERSON_TOKEN): only the person-facing apps (web, flow, config) and the API get it, so the API can tell a
# person's "human" actor from an agent-facing caller that holds the service token. Generated like the service token, never printed.
function Initialize-PersonToken([string]$EnvFile) {
    if (-not (Test-Path $EnvFile)) {
        Write-Warning "No env file at ${EnvFile}: POWERLOOM_PERSON_TOKEN was not generated."

        return
    }

    if (Add-EnvToken $EnvFile "POWERLOOM_PERSON_TOKEN") {
        Write-Host "POWERLOOM_PERSON_TOKEN generated in $EnvFile (not shown)."
    }
}

# The host updater's key (Update-PowerLoom.ps1), which only the API gets: not the service token every caller holds. True when
# it was generated now; the API reads it once it is recreated.
function Initialize-UpdaterToken([string]$EnvFile) {
    return (Test-Path $EnvFile) -and (Add-EnvToken $EnvFile "UPDATER_TOKEN")
}

# A generated token for $Key when the env file has none (never printed); true when it wrote one.
function Add-EnvToken([string]$EnvFile, [string]$Key) {
    $text = Get-Content -Raw $EnvFile

    if (Get-EnvLineValue $text $Key) {
        return $false
    }

    Write-EnvToken $EnvFile $Key

    return $true
}

# A new generated token for $Key in place of the old one (rotating a key), on the key's own line; never printed. The file
# is written beside the env file and moved over it, so compose never reads half of it.
function Write-EnvToken([string]$EnvFile, [string]$Key) {
    $text = Get-Content -Raw $EnvFile
    $temporary = "$EnvFile.$PID.tmp"

    Set-Content -LiteralPath $temporary -Value (Set-EnvLine $text $Key (New-ServiceToken)) -NoNewline
    Move-Item -LiteralPath $temporary -Destination $EnvFile -Force
}

# The header a script sends with a write to the API, from the env file; none when the file has no token.
function Get-ServiceTokenHeaders([string]$EnvFile) {
    $token = Get-EnvLineValue (Get-Content -Raw $EnvFile) "POWERLOOM_SERVICE_TOKEN"

    return $token ? @{ Authorization = "Bearer $token" } : @{}
}

# The env file a deployment reads: the first of COMPOSE_ENV_FILES (the flow dev stack's), else .env here.
function Get-DeploymentEnvFile {
    $first = @($env:COMPOSE_ENV_FILES -split "," | Where-Object { $_ })[0]

    if (-not $first) {
        return Join-Path (Get-Location) ".env"
    }

    return [IO.Path]::IsPathRooted($first) ? $first : (Join-Path (Get-Location) $first)
}

# For an existing install (deploy-web.ps1 runs it first): writes the .env back only when it named no app.
function Update-LegacyAppProfiles([string]$EnvFile) {
    if (-not (Test-Path $EnvFile)) {
        return
    }

    $text = Get-Content -Raw $EnvFile
    $updated = Add-LegacyAppProfiles $text

    if ($updated -ceq $text) {
        return
    }

    Set-Content -Path $EnvFile -Value $updated -NoNewline
    Write-Host ".env names no app: every app stays (COMPOSE_PROFILES now lists $((Get-ChoiceNames 'app') -join ', '))."
}

# For an existing install (deploy-web.ps1 and install.ps1 run it): an .env from before the offered record gets it, and keeps
# what ran before it was a choice (Add-LegacyChoices).
function Update-LegacyChoices([string]$EnvFile) {
    if (-not (Test-Path $EnvFile)) {
        return
    }

    $text = Get-Content -Raw $EnvFile
    $updated = Add-LegacyChoices $text

    if ($updated -ceq $text) {
        return
    }

    Set-Content -Path $EnvFile -Value $updated -NoNewline
    Write-Host ".env had no record of the choices offered: every choice is offered once; $((Get-RanBeforeNames) -join ', ') keeps running."
}

function Get-RanBeforeNames {
    return @(Get-InstallChoices | Where-Object { $_.RanBeforeChoice } | ForEach-Object { $_.Name })
}

# The choices have been offered to the install: an update or the install's own checklist asked, or the user typed -Apps.
function Save-OfferedChoices([string]$EnvFile, [string[]]$Names) {
    $text = Get-Content -Raw $EnvFile
    $updated = Add-OfferedChoices $text $Names

    if ($updated -cne $text) {
        Set-Content -Path $EnvFile -Value $updated -NoNewline
    }
}

# The PC's values for an option are filled in when it is on and nothing is set; its tokens are generated then too. Off clears
# only the address this script sets: a value someone else put there stays.
function Set-OptionSettings([string]$Text, [string[]]$Names) {
    foreach ($option in @(Get-InstallChoices | Where-Object { $_.Kind -eq "option" })) {
        $Text = if ($option.Name -in $Names) { Set-OptionOn $Text $option } else { Set-OptionOff $Text $option }
    }

    return $Text
}

function Set-OptionOn([string]$Text, $Option) {
    $Text = Set-EnvDefault $Text $Option.AddressVariable $Option.Address

    foreach ($secret in $Option.Secrets) {
        $Text = Set-EnvDefault $Text $secret (New-Secret)
    }

    return $Text
}

# An option that ran before it was a choice (SearXNG) is on while its address is unset, so off writes the empty address too.
function Set-OptionOff([string]$Text, $Option) {
    $value = Get-EnvLineValue $Text $Option.AddressVariable
    $isOurs = $value -eq $Option.Address -or ($Option.RanBeforeChoice -and -not $value)

    return $isOurs ? (Set-EnvLine $Text $Option.AddressVariable "") : $Text
}

function New-Secret {
    return -join ((1..24) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) })
}

# The .env text for a choice of apps and options: the profiles, the apps' addresses and the options' addresses and tokens.
function Set-ChosenSettings([string]$Text, [string[]]$Names) {
    $Text = Set-ChosenProfiles $Text $Names
    $Text = Set-AppUrls $Text $Names

    return Set-OptionSettings $Text $Names
}
