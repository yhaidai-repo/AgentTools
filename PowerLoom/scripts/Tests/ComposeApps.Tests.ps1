BeforeDiscovery {
    $script:DockerCompose = $null -ne (Get-Command docker -ErrorAction SilentlyContinue)
}

BeforeAll {
    $script:PowerLoomRoot = Resolve-Path (Join-Path $PSScriptRoot '..' '..')

    # `docker compose config` only reads the files and the env file: no container, network or volume is touched.
    function Get-ComposeConfig([string[]]$EnvLines, [string[]]$Files = @('docker-compose.yml')) {
        $envFile = Join-Path $TestDrive "$([guid]::NewGuid()).env"
        $base = @('POSTGRES_USER=u', 'POSTGRES_PASSWORD=p', 'POSTGRES_DB=d', 'VAULT_PATH=C:/scratch/vaults/backlog', 'VAULTS_ROOT=C:/scratch/vaults', 'SKILLS_PATH=C:/scratch/skills', 'REPOS_ROOT=C:/scratch/repos', 'MCP_TOKEN=t')
        Set-Content -Path $envFile -Value ($base + $EnvLines)
        $arguments = @('compose', '-p', 'powerloom-compose-test') + @($Files | ForEach-Object { @('-f', $_) }) + @('--env-file', $envFile, 'config', '--format', 'json')

        Push-Location $PowerLoomRoot

        try {
            return (docker @arguments) -join "`n" | ConvertFrom-Json -AsHashtable
        }
        finally {
            Pop-Location
        }
    }

    function Get-AppServiceNames($Config) {
        return @('web', 'flow', 'config', 'mcp' | Where-Object { $Config.services.ContainsKey($_) })
    }
}

Describe 'The apps in the compose file' -Skip:(-not $DockerCompose) {
    It 'starts every app with all four profiles, and the always installed services' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp')

        Get-AppServiceNames $config | Should -Be @('web', 'flow', 'config', 'mcp')
        $config.services.Keys | Should -Contain 'powerloom'
        $config.services.Keys | Should -Contain 'agent-runner'
        $config.services.Keys | Should -Contain 'db'
    }

    It 'starts only Flow, and the other services still start, with Flow alone' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=flow', 'WEB_URL=', 'CONFIG_URL=', 'MCP_URL=')

        Get-AppServiceNames $config | Should -Be @('flow')
        $config.services.Keys | Should -Contain 'powerloom'
        $config.services.Keys | Should -Contain 'agent-runner'
        $config.services['flow'].environment['WEB_URL'] | Should -BeNullOrEmpty
        $config.services['flow'].environment['CONFIG_URL'] | Should -BeNullOrEmpty
        $config.services['powerloom'].environment['Mcp__Url'] | Should -BeNullOrEmpty
    }

    It 'starts no web app with MCP alone, and the vaults keep their MCP address' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=mcp', 'WEB_URL=', 'FLOW_URL=', 'CONFIG_URL=')

        Get-AppServiceNames $config | Should -Be @('mcp')
        $config.services['powerloom'].environment['Mcp__Url'] | Should -Be 'http://127.0.0.1:3110/mcp'
    }

    It 'leaves the addresses of an .env that never set them pointing at the local apps' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp')

        $config.services['flow'].environment['WEB_URL'] | Should -Be 'http://127.0.0.1:3100'
        $config.services['config'].environment['FLOW_URL'] | Should -Be 'http://127.0.0.1:3120'
        $config.services['web'].environment['CONFIG_URL'] | Should -Be 'http://127.0.0.1:3130'
    }

    It 'starts no app for an .env that names none, which is why the install and the deployment add them first' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=')

        Get-AppServiceNames $config | Should -BeNullOrEmpty
    }

    It 'starts every app and the sandbox in the dev stack''s example' {
        $example = Get-Content (Join-Path $PowerLoomRoot '.env.flowdev.example') | Where-Object { $_ -like 'COMPOSE_PROFILES=*' }
        $config = Get-ComposeConfig @($example) @('docker-compose.yml', 'docker-compose.flowdev.yml')

        Get-AppServiceNames $config | Should -Be @('web', 'flow', 'config', 'mcp')
        $config.services.Keys | Should -Contain 'sandbox'
        $config.services['flow'].image | Should -Be 'powerloom-flowdev-app'
    }
}
