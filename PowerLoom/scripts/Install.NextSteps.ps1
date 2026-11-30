# What install.ps1 shows once PowerLoom runs: the address of each app it installed and the steps left. Loaded by
# install.ps1, whose $EnvFile and Read-EnvValue these functions use; needs Deployment.Apps.ps1 and Install.Existing.ps1.

# Names only what was installed.
function Show-NextSteps([string]$api) {
    $installed = Get-InstalledChoices (Get-Content -Raw $EnvFile)
    $providerConnected = (Get-ProviderConnection $api) -eq "connected"

    Write-Host ""
    Write-Host "PowerLoom runs:"
    Show-AppAddresses $installed
    Show-OptionSteps $installed

    if ("config" -in $installed) {
        Show-ConfigurationSteps $installed $providerConnected
        return
    }

    Show-StepsWithoutConfiguration $installed $providerConnected
}

function Show-AppAddresses([string[]]$installed) {
    foreach ($choice in @(Get-InstallChoices | Where-Object { $_.Kind -eq "app" -and $_.Name -in $installed })) {
        Write-Host "  $($choice.Title.Split(':')[0]): $(Get-AppAddress $choice)"
    }
}

function Get-AppAddress($Choice) {
    $port = Read-EnvValue $Choice.PortVariable

    if (-not $port) {
        $port = $Choice.DefaultPort
    }

    return "http://127.0.0.1:$port$($Choice.Path)"
}

function Show-OptionSteps([string[]]$installed) {
    if ("sandbox" -in $installed) {
        Write-Host "  Sandbox: build its image once: docker build -t powerloom-sandbox:live - < Dockerfile.sandbox (README: Sandbox for coding runs)."
    }

    if ("browser" -in $installed) {
        Write-Host "  Browser: switch it on per vault (README: Browser for agents)."
    }

    if ("searxng" -in $installed) {
        Write-Host "  SearXNG: switch it on for agents in Configuration -> Agents -> Web search."
    }

    if ("devhub" -in $installed) {
        Show-DevHubSteps
    }
}

function Show-DevHubSteps {
    $port = ([uri](Read-EnvValue "DEVHUB_URL")).Port

    Write-Host "  DevHub: http://127.0.0.1:$port. Add a project: $(Read-EnvValue 'DEVHUB_STORE')/projects/<key>/manifest.json, then restart DevHub."
    Write-Host "          Agents still need their DevHub switch (Configuration -> per agent)."
}

function Show-ConfigurationSteps([string[]]$installed, [bool]$providerConnected) {
    if (-not $providerConnected) {
        Write-Host "Next: No AI provider is connected yet: set one in Configuration -> AI providers (agents run once one is connected)."
    }

    Write-Host "Next: Configuration -> per vault: Azure DevOps (org, project, team, user, token) and the features to switch on."

    if ("management" -in $installed) {
        Write-Host "      'Configure with Claude' or 'Configure with Codex' on each vault in Management (rules, hooks, the MCP server)."
    }
}

function Show-StepsWithoutConfiguration([string[]]$installed, [bool]$providerConnected) {
    Write-Host "Configuration isn't installed, so the settings are changed elsewhere:"

    if (-not $providerConnected) {
        Write-Host "      No AI provider is connected yet: set one with pwsh scripts/Set-AiProviders.ps1 (agents run once one is connected)."
    }

    if ("mcp" -in $installed) {
        Write-Host "      The other settings (Azure DevOps, integrations, data access): the MCP tools, settings_get lists them."
    }

    Write-Host "      Or run scripts/install.ps1 again with config in -Apps."
}
