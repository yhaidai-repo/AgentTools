# The context size at which Claude Code compacts, resolved the way Claude Code does. Never a hardcoded table: Anthropic changes the defaults.
function Resolve-CompactWindow {
    param(
        [string]$Model,
        [string]$Cwd,
        [Parameter(Mandatory)][object]$Config,
        [string]$TranscriptPath
    )

    $configured = Get-ConfiguredCompactWindow -Model $Model -Cwd $Cwd

    if ($configured) {
        return @{ Tokens = Get-OverriddenTokens -Tokens $configured.Tokens; Source = $configured.Source }
    }

    return Get-LearnedCompactWindow -Model $Model -Config $Config -TranscriptPath $TranscriptPath
}

function Get-ConfiguredCompactWindow {
    param(
        [string]$Model,
        [string]$Cwd
    )

    $fromEnv = ConvertTo-TokenCount -Value $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW

    if ($fromEnv) {
        return @{ Tokens = $fromEnv; Source = 'env CLAUDE_CODE_AUTO_COMPACT_WINDOW' }
    }

    return Get-SettingsCompactWindow -Model $Model -Cwd $Cwd
}

# "400000", "400k", "1M"; anything else (such as "auto") is not a window.
function ConvertTo-TokenCount {
    param([object]$Value)

    $text = "$Value".Trim()

    if ($text -notmatch '^(\d+(?:\.\d+)?)([kKmM]?)$') {
        return $null
    }

    $multiplier = switch ($Matches[2].ToLowerInvariant()) { 'k' { 1000 } 'm' { 1000000 } default { 1 } }
    $number = [double]::Parse($Matches[1], [cultureinfo]::InvariantCulture)
    $tokens = [long][math]::Round($number * $multiplier)

    if ($tokens -le 0) {
        return $null
    }

    return $tokens
}

# CLAUDE_AUTOCOMPACT_PCT_OVERRIDE (1-100) sets the trigger as a percentage of the configured window.
function Get-OverriddenTokens {
    param([Parameter(Mandatory)][long]$Tokens)

    $percent = 0

    if (-not [int]::TryParse($env:CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, [ref]$percent) -or $percent -lt 1 -or $percent -gt 100) {
        return $Tokens
    }

    return [long][math]::Round($Tokens * $percent / 100)
}

function Get-SettingsCompactWindow {
    param(
        [string]$Model,
        [string]$Cwd
    )

    foreach ($path in Get-SettingsFilePaths -Cwd $Cwd) {
        $found = Get-CompactWindowFromSettingsFile -Path $path -Model $Model

        if ($found) {
            return $found
        }
    }

    return $null
}

# Highest precedence first, as Claude Code merges its settings: local project, project, user.
function Get-SettingsFilePaths {
    param([string]$Cwd)

    $userDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
    $userSettings = Join-Path $userDir 'settings.json'

    if (-not $Cwd) {
        return @($userSettings)
    }

    return @((Join-Path $Cwd '.claude' 'settings.local.json'), (Join-Path $Cwd '.claude' 'settings.json'), $userSettings)
}

function Get-CompactWindowFromSettingsFile {
    param(
        [Parameter(Mandatory)][string]$Path,
        [string]$Model
    )

    $settings = Read-JsonFile -Path $Path

    if (-not $settings) {
        return $null
    }

    $forModel = ConvertTo-TokenCount -Value (Find-ModelSettings -Settings $settings -Model $Model).autoCompactWindow

    if ($forModel) {
        return @{ Tokens = $forModel; Source = 'modelSettings' }
    }

    $global = ConvertTo-TokenCount -Value $settings.autoCompactWindow

    if ($global) {
        return @{ Tokens = $global; Source = 'autoCompactWindow setting' }
    }

    return $null
}

# The key equal to the model name, or else the longest key the name starts with ("claude-opus-5-5" for "claude-opus-5-5[1m]").
function Find-ModelSettings {
    param(
        [Parameter(Mandatory)][object]$Settings,
        [string]$Model
    )

    if (-not $Model -or -not $Settings.modelSettings) {
        return $null
    }

    $match = $Settings.modelSettings.PSObject.Properties |
        Where-Object { $Model.StartsWith($_.Name, [StringComparison]::OrdinalIgnoreCase) } |
        Sort-Object { $_.Name.Length } -Descending |
        Select-Object -First 1

    return $match.Value
}

function Read-JsonFile {
    param([Parameter(Mandatory)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return $null
    }

    try {
        return Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json
    }
    catch {
        return $null
    }
}

# The last auto-compaction in the transcript is a real trigger point; it is remembered per model for sessions that have not compacted yet.
function Get-LearnedCompactWindow {
    param(
        [string]$Model,
        [Parameter(Mandatory)][object]$Config,
        [string]$TranscriptPath
    )

    if (-not $Model) {
        return $null
    }

    $stateFile = Join-Path $Config.stateFolder 'compact-points.json'
    $observed = Get-ObservedCompactPoint -TranscriptPath $TranscriptPath

    if ($observed) {
        Save-CompactPoint -StateFile $stateFile -Model $Model -Tokens $observed
    }

    $stored = (Read-JsonFile -Path $stateFile).$Model
    $tokens = ConvertTo-TokenCount -Value $stored.tokens

    if (-not $tokens) {
        return $null
    }

    return @{ Tokens = $tokens; Source = 'learned compaction point' }
}

function Get-ObservedCompactPoint {
    param([string]$TranscriptPath)

    if (-not $TranscriptPath -or -not (Test-Path -LiteralPath $TranscriptPath -PathType Leaf)) {
        return $null
    }

    return Select-String -LiteralPath $TranscriptPath -Pattern 'compact_boundary' -SimpleMatch |
        ForEach-Object { ConvertFrom-CompactBoundary -Line $_.Line } |
        Where-Object { $_ } |
        Select-Object -Last 1
}

function ConvertFrom-CompactBoundary {
    param([string]$Line)

    $entry = ConvertFrom-TranscriptLine -Line $Line

    if ($entry.subtype -ne 'compact_boundary' -or $entry.compactMetadata.trigger -ne 'auto') {
        return $null
    }

    return ConvertTo-TokenCount -Value $entry.compactMetadata.preTokens
}

function Save-CompactPoint {
    param(
        [Parameter(Mandatory)][string]$StateFile,
        [Parameter(Mandatory)][string]$Model,
        [Parameter(Mandatory)][long]$Tokens
    )

    $points = [ordered]@{}

    foreach ($property in (Read-JsonFile -Path $StateFile).PSObject.Properties) {
        $points[$property.Name] = $property.Value
    }

    if ($points[$Model].tokens -eq $Tokens) {
        return
    }

    $points[$Model] = [ordered]@{ tokens = $Tokens; at = (Get-Date).ToUniversalTime().ToString('o') }

    New-Item -ItemType Directory -Path (Split-Path $StateFile) -Force | Out-Null
    $points | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $StateFile
}
