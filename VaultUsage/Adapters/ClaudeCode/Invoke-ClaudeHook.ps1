<#
.SYNOPSIS
    Claude Code PostToolUse hook adapter. Reads the hook JSON from stdin and records vault usage.
.NOTES
    Never fails the agent's tool call: errors go to stderr and the exit code stays 0.
    A call that cannot name a tracked note leaves before the vault module loads: loading it is most of the hook's cost.
#>
$ErrorActionPreference = 'Stop'

$script:ModuleRoot = Join-Path $PSScriptRoot '..' '..'
. (Join-Path $script:ModuleRoot 'Private' 'ConvertTo-NativePath.ps1')
. (Join-Path $script:ModuleRoot 'Public' 'Get-VaultUsageConfig.ps1')
. (Join-Path $PSScriptRoot '..' 'Shared' 'ShellToolUsage.ps1')

function Invoke-ClaudeHook {
    $payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $config = Get-VaultUsageConfig

    if (-not (Test-ToolCallMayUseVault -Payload $payload -Config $config)) {
        return
    }

    . (Join-Path $PSScriptRoot 'ClaudeToolUsage.ps1')

    $toolCall = New-ClaudeToolCall -Id $payload.tool_use_id -Name $payload.tool_name -ToolInput $payload.tool_input `
        -ToolResponse $payload.tool_response -Cwd $payload.cwd -Session $payload.session_id -Subagent $payload.agent_type

    Add-ClaudeToolUsage -ToolCall $toolCall -Source 'hook' -Config $config | Out-Null
}

function Test-ToolCallMayUseVault {
    param(
        [AllowNull()][object]$Payload,
        [Parameter(Mandatory)][object]$Config
    )

    switch -Regex ($Payload.tool_name) {
        '^(Read|Edit|MultiEdit|Write)$' {
            return Test-TrackedPath -Path $Payload.tool_input.file_path -Config $Config
        }
        '^Grep$' {
            return Test-TrackedPath -Path $Payload.tool_input.path -Config $Config
        }
        '^(Bash|PowerShell)$' {
            return Test-ShellCallMayNameNote -Payload $Payload -Config $Config
        }
    }

    return $false
}

function Test-TrackedPath {
    param(
        [AllowNull()][string]$Path,
        [Parameter(Mandatory)][object]$Config
    )

    if (-not $Path) {
        return $false
    }

    return $Config.extensions -contains [IO.Path]::GetExtension($Path)
}

# The scan of ConvertFrom-ShellToolCall only finds a note whose tracked extension appears in the text, so a text
# without one cannot give usage.
function Test-ShellCallMayNameNote {
    param(
        [Parameter(Mandatory)][object]$Payload,
        [Parameter(Mandatory)][object]$Config
    )

    $commandText = [string]$Payload.tool_input.command
    if (Test-TextHasTrackedExtension -Text $commandText -Config $Config) {
        return $true
    }

    if ($null -eq $Payload.tool_response) {
        return $false
    }

    $responseText = ConvertTo-ResponseText -Response $Payload.tool_response

    return Test-TextHasTrackedExtension -Text $responseText -Config $Config
}

function Test-TextHasTrackedExtension {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string]$Text,
        [Parameter(Mandatory)][object]$Config
    )

    return @($Config.extensions | Where-Object { $Text.Contains($_) }).Count -gt 0
}

try {
    Invoke-ClaudeHook
}
catch {
    [Console]::Error.WriteLine("vault-usage hook: $_")
}

exit 0
