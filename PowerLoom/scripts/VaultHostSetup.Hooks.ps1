# PowerLoom's hooks in an agent app's user settings (~/.claude/settings.json, ~/.codex/hooks.json): a missing one is
# added, one that runs another checkout's script is pointed at this one. Nothing else in the file changes. Needs
# VaultHostSetup.Common.ps1.

$HookTimeoutSeconds = 30

function Get-ClaudeVaultHooks {
    return @(
        @{ Name = 'VaultUsage'; Event = 'PostToolUse'; Matcher = 'Read|Edit|MultiEdit|Write|Grep|Bash|PowerShell'; Async = $true; Script = 'VaultUsage/Adapters/ClaudeCode/Invoke-ClaudeHook.ps1' }
        @{ Name = 'VaultCapture'; Event = 'Stop'; Script = 'VaultCapture/Adapters/ClaudeCode/Invoke-ContextLimitHook.ps1' }
        @{ Name = 'VaultLint'; Event = 'PostToolUse'; Matcher = 'Write|Edit|MultiEdit'; Script = 'VaultLint/Adapters/ClaudeCode/Invoke-LintHook.ps1' }
    )
}

# No lint adapter for Codex.
function Get-CodexVaultHooks {
    return @(
        @{ Name = 'VaultUsage'; Event = 'PostToolUse'; Matcher = '.*'; Script = 'VaultUsage/Adapters/Codex/Invoke-CodexHook.ps1' }
        @{ Name = 'VaultCapture'; Event = 'Stop'; Script = 'VaultCapture/Adapters/Codex/Invoke-ContextLimitHook.ps1' }
    )
}

function Set-VaultHooks([string]$SettingsFile, [object[]]$Hooks, [string]$AgentTools) {
    $settings = Read-HookSettings $SettingsFile
    $changes = @($Hooks | ForEach-Object { Set-VaultHook $settings $_ "$AgentTools/$($_.Script)" })

    if ($changes.Count -eq 0) {
        Write-SetupLog "$SettingsFile already has PowerLoom's hooks."

        return
    }

    # Next to the file, not in PowerLoom's folder: settings may hold secrets, and agents can read the repos.
    Backup-SetupFile $SettingsFile "$SettingsFile.powerloom-backup"
    Write-SetupFile $SettingsFile ((ConvertTo-Json $settings -Depth 100) + "`n")
    $changes | ForEach-Object { Write-SetupChange "$_ in $SettingsFile" }
}

# The file's object with its keys in order; an empty one for a missing or empty file. Throws for anything else, so a file
# that can't be read is never rewritten.
function Read-HookSettings([string]$SettingsFile) {
    $text = (Test-Path -LiteralPath $SettingsFile) ? (Get-Content -LiteralPath $SettingsFile -Raw) : ''

    if ([string]::IsNullOrWhiteSpace($text)) {
        return [ordered]@{}
    }

    $options = @{ AsHashtable = $true; Depth = 100 }

    # Without it a date-like string would be rewritten in another format (PowerShell 7.5 and later).
    if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) {
        $options.DateKind = 'String'
    }

    $settings = $text | ConvertFrom-Json @options

    if ($settings -isnot [Collections.IDictionary]) {
        throw "$SettingsFile doesn't hold a JSON object."
    }

    return $settings
}

# What changed, or nothing.
function Set-VaultHook([Collections.IDictionary]$Settings, [hashtable]$Hook, [string]$Script) {
    $pattern = Get-HookScriptPattern $Hook.Script
    $ours = @(Get-EventHooks $Settings $Hook.Event | Where-Object { $_.command -match $pattern })

    if ($ours.Count -eq 0) {
        Add-VaultHook $Settings $Hook $Script

        return "added the $($Hook.Name) hook"
    }

    $moved = @($ours | Where-Object { Test-OtherLocation $_.command $pattern $Script })

    foreach ($entry in $moved) {
        $entry.command = [regex]::Replace($entry.command, $pattern, { "`"$Script`"" }.GetNewClosure(), 'IgnoreCase')
    }

    if ($moved.Count -gt 0) {
        return "pointed the $($Hook.Name) hook at $Script"
    }
}

# The script's path as a command names it, quoted or not, from any folder.
function Get-HookScriptPattern([string]$Script) {
    $tail = [regex]::Escape($Script).Replace('/', '[\\/]')

    return "`"[^`"]*[\\/]$tail`"|'[^']*[\\/]$tail'|[^\s`"']*[\\/]$tail"
}

function Test-OtherLocation([string]$Command, [string]$Pattern, [string]$Script) {
    $current = [regex]::Match($Command, $Pattern, 'IgnoreCase').Value.Trim('"', "'").Replace('\', '/')

    return $current -ne $Script
}

function Get-EventHooks([Collections.IDictionary]$Settings, [string]$Event) {
    $groups = $Settings['hooks'] ? $Settings['hooks'][$Event] : $null

    return @($groups | ForEach-Object { $_.hooks } | Where-Object { $_ })
}

function Add-VaultHook([Collections.IDictionary]$Settings, [hashtable]$Hook, [string]$Script) {
    $command = [ordered]@{ type = 'command'; command = "pwsh -NoProfile -NonInteractive -File `"$Script`""; timeout = $HookTimeoutSeconds }
    $group = [ordered]@{}

    if ($Hook.Async) {
        $command.async = $true
    }

    if ($Hook.Matcher) {
        $group.matcher = $Hook.Matcher
    }

    $group.hooks = @($command)

    if (-not $Settings['hooks']) {
        $Settings['hooks'] = [ordered]@{}
    }

    $Settings['hooks'][$Hook.Event] = @($Settings['hooks'][$Hook.Event] | Where-Object { $_ }) + $group
}
