# PowerLoom's configuration on this PC, outside its containers (user decision 2026-12-07: an update applies it, no chat
# needed): the Claude Code and Codex hooks, each vault's git pre-commit lint hook, and the rules its AGENTS.md repeats
# from POWERLOOM.md. Every update runs it (deploy-web.ps1), and so do install.ps1 and a vault's setup chat. It adds only
# what is missing, logs every change, and a part that fails is logged and left as it is.
#
#   pwsh scripts/Apply-VaultHostSetup.ps1 [-Vaults <folder>,<folder>] [-WhatIf]
#
# -Vaults: the vault folders; without it, the vaults PowerLoom has. -WhatIf logs what it would change and writes nothing.
[CmdletBinding(SupportsShouldProcess, PositionalBinding = $false)]
param(
    [string[]]$Vaults,
    # The checkout the hooks run from; default: AGENTTOOLS_PATH of .env, else the one holding this script.
    [string]$AgentTools,
    [string]$ClaudeHome = ($env:CLAUDE_CONFIG_DIR ? $env:CLAUDE_CONFIG_DIR : (Join-Path $HOME '.claude')),
    [string]$CodexHome = ($env:CODEX_HOME ? $env:CODEX_HOME : (Join-Path $HOME '.codex')),
    [string]$EnvFile = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env')
)

$ErrorActionPreference = 'Stop'
$DefaultApiPort = '5180'
$PreCommitScript = 'VaultLint/Adapters/Git/Invoke-PreCommit.ps1'

. (Join-Path $PSScriptRoot 'Deployment.Apps.ps1')
. (Join-Path $PSScriptRoot 'VaultHostSetup.Common.ps1')
. (Join-Path $PSScriptRoot 'VaultHostSetup.Hooks.ps1')
. (Join-Path $PSScriptRoot 'VaultHostSetup.AgentsFile.ps1')
. (Join-Path $PSScriptRoot '..' '..' 'VaultLint' 'Adapters' 'Git' 'PreCommitHook.ps1')

function Read-SetupEnvValue([string]$Key) {
    return (Test-Path -LiteralPath $EnvFile) ? (Get-EnvLineValue (Get-Content -Raw -LiteralPath $EnvFile) $Key) : ''
}

function Get-AgentToolsFolder {
    $folder = $AgentTools ? $AgentTools : (Read-SetupEnvValue 'AGENTTOOLS_PATH')

    if (-not $folder) {
        $folder = Join-Path $PSScriptRoot '..' '..'
    }

    return [IO.Path]::GetFullPath($folder).Replace('\', '/').TrimEnd('/')
}

# An AGENTTOOLS_PATH on an older checkout would move working hooks back to it.
function Test-CompleteCheckout([string]$Folder) {
    $scripts = @(@(Get-ClaudeVaultHooks) + @(Get-CodexVaultHooks) | ForEach-Object { $_.Script }) + $PreCommitScript
    $missing = @($scripts | Where-Object { -not (Test-Path -LiteralPath (Join-Path $Folder $_)) })

    if ($missing.Count -eq 0) {
        return $true
    }

    Write-SetupLog "hooks left as they are: $Folder (AGENTTOOLS_PATH) lacks $($missing -join ', ')."

    return $false
}

function Set-ClaudeHooks([string]$Folder) {
    if (-not (Test-Path -LiteralPath $ClaudeHome)) {
        Write-SetupLog "no Claude Code folder ($ClaudeHome): its hooks are skipped."

        return
    }

    Set-VaultHooks (Join-Path $ClaudeHome 'settings.json') (Get-ClaudeVaultHooks) $Folder
}

function Set-CodexHooks([string]$Folder) {
    $file = Join-Path $CodexHome 'hooks.json'

    if (Test-Path -LiteralPath $file) {
        Set-VaultHooks $file (Get-CodexVaultHooks) $Folder
    }
}

function Set-AgentAppHooks([string]$Folder) {
    Invoke-SetupPart 'Claude Code hooks' { Set-ClaudeHooks $Folder }
    Invoke-SetupPart 'Codex hooks' { Set-CodexHooks $Folder }
}

function Get-PowerLoomVaultNames {
    $port = Read-SetupEnvValue 'POWERLOOM_PORT'
    $api = "http://127.0.0.1:$($port ? $port : $DefaultApiPort)"
    $status = Invoke-RestMethod -Uri "$api/api/status" -Headers (Get-ServiceTokenHeaders $EnvFile) -TimeoutSec 30

    return @($status.vaults | ForEach-Object { $_.name })
}

function Get-SetupVaultFolders {
    if ($Vaults) {
        return @($Vaults)
    }

    $root = Read-SetupEnvValue 'VAULTS_ROOT'

    if (-not $root) {
        Write-SetupLog "no VAULTS_ROOT in ${EnvFile}: no vault is set up."

        return @()
    }

    return @(Get-PowerLoomVaultNames | ForEach-Object { "$root/$_" })
}

function Set-PreCommitHook([string]$VaultRoot, [string]$Folder) {
    $result = Install-VaultPreCommitHook -VaultRoot (Resolve-Path -LiteralPath $VaultRoot).Path -ScriptPath "$Folder/$PreCommitScript"

    Write-SetupLog "$($WhatIfPreference ? '(dry run) ' : '')pre-commit of ${VaultRoot}: $result"
}

function Set-Vault([string]$VaultRoot, [string]$Folder, [bool]$WithPreCommit) {
    if (-not (Test-Path -LiteralPath $VaultRoot)) {
        Write-SetupLog "no folder ${VaultRoot}: skipped."

        return
    }

    if ($WithPreCommit) {
        Invoke-SetupPart "The pre-commit hook of $VaultRoot" { Set-PreCommitHook $VaultRoot $Folder }
    }

    Invoke-SetupPart "AGENTS.md of $VaultRoot" { Update-VaultAgentsFile $VaultRoot }
}

function Invoke-VaultHostSetup {
    $folder = Get-AgentToolsFolder
    $isComplete = Test-CompleteCheckout $folder

    if ($isComplete) {
        Set-AgentAppHooks $folder
    }

    Invoke-SetupPart 'The vaults' { Get-SetupVaultFolders | ForEach-Object { Set-Vault $_ $folder $isComplete } }
}

Invoke-VaultHostSetup
