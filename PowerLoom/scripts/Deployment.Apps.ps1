# The apps PowerLoom installs (user decision 2026-11-08), shared by install.ps1 and deploy-web.ps1. The API, the database and
# the agent-runner are always installed. Each app is a compose profile (and a service); the optional extras are profiles
# too. The choice is COMPOSE_PROFILES in .env. An .env from before the choice names no app, which means every app.
# A host choice runs on this PC instead of in Docker: no profile, installed while .env marks it so.

# Kind app: a profile and the service it starts (UrlVariable: the .env variable holding its address for the other apps' links;
# set but empty = not installed, unset = the local address). Kind option: a profile that also needs .env values (Address is
# what AddressVariable holds when it is on, Secrets are generated; Services are the ones it starts that the deploy recreates with the
# runner, in that order, and Build the one built from its own Dockerfile: Deployment.OptionServices.ps1). Kind host:
# installed on this PC (Deployment.DevHub.ps1); MarkerVariable is true while it is.
function Get-InstallChoices {
    return @(
        [pscustomobject]@{ Name = 'management'; Kind = 'app'; Path = ''; Service = 'web'; UrlVariable = 'WEB_URL'; PortVariable = 'WEB_PORT'; DefaultPort = 3100; Title = 'Management: dashboard, backlog, tasks, reviews, agents' }
        [pscustomobject]@{ Name = 'flow'; Kind = 'app'; Path = ''; Service = 'flow'; UrlVariable = 'FLOW_URL'; PortVariable = 'FLOW_PORT'; DefaultPort = 3120; Title = 'Flow: agent workflows on a canvas' }
        [pscustomobject]@{ Name = 'config'; Kind = 'app'; Path = '/settings'; Service = 'config'; UrlVariable = 'CONFIG_URL'; PortVariable = 'CONFIG_PORT'; DefaultPort = 3130; Title = 'Configuration: integrations, data access, agent settings, vaults, AI providers' }
        [pscustomobject]@{ Name = 'mcp'; Kind = 'app'; Path = '/mcp'; Service = 'mcp'; UrlVariable = 'MCP_URL'; PortVariable = 'MCP_PORT'; DefaultPort = 3110; Title = 'MCP server: the way in for Claude chats' }
        [pscustomobject]@{ Name = 'sandbox'; Kind = 'option'; Services = @('sandbox-egress', 'sandbox'); AddressVariable = 'SANDBOX_URL'; Address = 'http://sandbox:3300'; Secrets = @('SANDBOX_TOKEN', 'SANDBOX_PROXY_SECRET'); Title = 'Sandbox: coding runs build and test in isolated containers' }
        [pscustomobject]@{ Name = 'browser'; Kind = 'option'; Services = @('browser-egress', 'browser'); Build = 'browser'; AddressVariable = 'BROWSER_URL'; Address = 'http://browser:3400'; Secrets = @('BROWSER_TOKEN', 'BROWSER_PROXY_SECRET'); Title = 'Browser: a recorded headless browser for agents' }
        [pscustomobject]@{ Name = 'observability'; Kind = 'option'; AddressVariable = 'OTEL_EXPORTER_OTLP_ENDPOINT'; Address = 'http://telemetry:4317'; Secrets = @(); Title = 'Observability: logs, metrics and traces in the Aspire Dashboard' }
        [pscustomobject]@{ Name = 'devhub'; Kind = 'host'; MarkerVariable = 'DEVHUB_INSTALLED'; Title = 'DevHub: agents run local app stacks, on this PC (starts at logon)' }
    )
}

function Get-ChoiceNames([string]$Kind) {
    return @(Get-InstallChoices | Where-Object { -not $Kind -or $_.Kind -eq $Kind } | ForEach-Object { $_.Name })
}

function Get-AppServices {
    return @(Get-InstallChoices | Where-Object { $_.Kind -eq 'app' } | ForEach-Object { $_.Service })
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
    return @((Get-EnvLineValue $Text "COMPOSE_PROFILES") -split "[,\s]+" | Where-Object { $_ })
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
    $profiles = @(Get-ProfileList (Add-LegacyAppProfiles $Text) | Where-Object { $_ -notin (Get-ChoiceNames 'host') })
    $installed = $profiles + @(Get-InstalledHostChoices $Text)

    return @(Get-ChoiceNames | Where-Object { $_ -in $installed })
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
