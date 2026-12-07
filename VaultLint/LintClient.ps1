# Asks PowerLoom's MCP service to lint a note, for the hooks that run on the PC. The vault's .mcp.json, which PowerLoom
# writes, says where the service is, its token and the vault's name; nothing else is needed on the PC.

# Below the 10 s the hooks may keep the user waiting for an unreachable service.
$script:LintTimeoutSeconds = 10

# The nearest folder, from $Folder upwards, that is a PowerLoom vault: only those hold POWERLOOM.md.
function Find-VaultRoot {
    param([string]$Folder)

    while ($Folder -and -not (Test-Path -LiteralPath (Join-Path $Folder 'POWERLOOM.md'))) {
        $Folder = Split-Path -Parent $Folder
    }

    if ($Folder) {
        return $Folder
    }

    return $null
}

# $null when the vault has no PowerLoom entry, or one that would send its notes off this PC.
function Get-LintConnection {
    param([Parameter(Mandatory)][string]$VaultRoot)

    $file = Join-Path $VaultRoot '.mcp.json'

    if (-not (Test-Path -LiteralPath $file)) {
        return $null
    }

    $entry = (Get-Content -LiteralPath $file -Raw | ConvertFrom-Json).mcpServers.powerloom

    if (-not $entry.url -or -not ([uri]$entry.url).IsLoopback) {
        return $null
    }

    return [pscustomobject]@{
        Url     = [uri]::new([uri]$entry.url, '/vault/lint').AbsoluteUri
        Headers = @{
            Authorization       = [string]$entry.headers.Authorization
            'X-PowerLoom-Vault' = [string]$entry.headers.'X-PowerLoom-Vault'
        }
    }
}

# The report's files: the issues the content adds to the note's committed version, and the vault's rule files that
# can't be read. Throws when the service can't answer.
function Invoke-LintRequest {
    param(
        [Parameter(Mandatory)][object]$Connection,
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][AllowEmptyString()][string]$Content,
        [string]$PreviousPath
    )

    $note = @{ path = $Path; content = $Content }

    if ($PreviousPath) {
        $note.previousPath = $PreviousPath
    }

    $report = Invoke-RestMethod -Method Post -Uri $Connection.Url -Headers $Connection.Headers -NoProxy `
        -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $note -Compress))) `
        -TimeoutSec $script:LintTimeoutSeconds

    return @($report.files)
}

function Format-LintIssue {
    param([Parameter(Mandatory)][object]$Issue)

    $where = if ($Issue.line) { " line $($Issue.line)" } else { '' }

    return "- $($Issue.severity) [$($Issue.rule)]${where}: $($Issue.message)"
}
