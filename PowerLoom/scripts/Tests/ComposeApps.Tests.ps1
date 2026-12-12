BeforeDiscovery {
    $script:DockerCompose = $null -ne (Get-Command docker -ErrorAction SilentlyContinue)
}

BeforeAll {
    $script:PowerLoomRoot = Resolve-Path (Join-Path $PSScriptRoot '..' '..')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')

    # `docker compose config` only reads the files and the env file: no container, network or volume is touched.
    function Get-ComposeConfig([string[]]$EnvLines, [string[]]$Files = @('docker-compose.yml'), [string]$Project = 'powerloom-compose-test') {
        $envFile = Join-Path $TestDrive "$([guid]::NewGuid()).env"
        $base = @('POSTGRES_USER=u', 'POSTGRES_PASSWORD=p', 'POSTGRES_DB=d', 'VAULT_PATH=C:/scratch/vaults/backlog', 'VAULTS_ROOT=C:/scratch/vaults', 'SKILLS_PATH=C:/scratch/skills', 'REPOS_ROOT=C:/scratch/repos', 'MCP_TOKEN=t', 'POWERLOOM_SERVICE_TOKEN=t')
        Set-Content -Path $envFile -Value ($base + $EnvLines)
        $arguments = @('compose', '-p', $Project) + @($Files | ForEach-Object { @('-f', $_) }) + @('--env-file', $envFile, 'config', '--format', 'json')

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

    It 'gives the person token to the API and the person-facing apps, never to the agent-facing callers' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp', 'POWERLOOM_PERSON_TOKEN=person')

        $config.services['powerloom'].environment['ServiceToken__PersonValue'] | Should -Be 'person'
        @('web', 'flow', 'config') | ForEach-Object { $config.services[$_].environment['POWERLOOM_PERSON_TOKEN'] | Should -Be 'person' }
        @('mcp', 'agent-runner') | ForEach-Object { $config.services[$_].environment.Keys | Should -Not -Contain 'POWERLOOM_PERSON_TOKEN' }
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

    It 'tells the apps what is installed, and Management that the MCP server is not' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,sandbox', 'MCP_URL=')

        $config.services['web'].environment['MCP_URL'] | Should -BeNullOrEmpty
        $config.services['web'].environment['COMPOSE_PROFILES'] | Should -Be 'management,flow,config,sandbox'
        $config.services['flow'].environment['COMPOSE_PROFILES'] | Should -Be 'management,flow,config,sandbox'
        $config.services['config'].environment['COMPOSE_PROFILES'] | Should -Be 'management,flow,config,sandbox'
    }

    It 'passes the PC''s time zone from .env to the API, the runner and every app' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp', 'POWERLOOM_TIME_ZONE=Asia/Bangkok')

        foreach ($service in 'powerloom', 'agent-runner', 'web', 'flow', 'config', 'mcp') {
            $config.services[$service].environment['POWERLOOM_TIME_ZONE'] | Should -Be 'Asia/Bangkok' -Because $service
        }
    }

    It 'leaves the time zone empty in an .env that has none, so PowerLoom reads UTC' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp')

        $config.services['powerloom'].environment['POWERLOOM_TIME_ZONE'] | Should -BeNullOrEmpty
    }

    It 'gives Management the MCP address of an .env that never set it' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp')

        $config.services['web'].environment['MCP_URL'] | Should -Be 'http://127.0.0.1:3110/mcp'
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
        $config = Get-ComposeConfig @($example) @('docker-compose.yml', 'docker-compose.flowdev.yml') 'powerloom-flowdev'

        Get-AppServiceNames $config | Should -Be @('web', 'flow', 'config', 'mcp')
        $config.services.Keys | Should -Contain 'sandbox'
        $config.services['flow'].image | Should -Be 'powerloom-flowdev-app:dev'
    }
}

Describe 'SearXNG as an install option' -Skip:(-not $DockerCompose) {
    It 'runs only with its own profile' {
        (Get-ComposeConfig @('COMPOSE_PROFILES=management,flow,config,mcp')).services.Keys | Should -Not -Contain 'searxng'
        (Get-ComposeConfig @('COMPOSE_PROFILES=management,searxng')).services.Keys | Should -Contain 'searxng'
    }

    It 'is told to the agent-runner and the MCP server by its address, which an .env from before the choice leaves unset: it runs' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,mcp')

        $config.services['agent-runner'].environment['SEARXNG_URL'] | Should -Be 'http://searxng:8080'
        $config.services['mcp'].environment['SEARXNG_URL'] | Should -Be 'http://searxng:8080'
    }

    It 'is told as not installed by an empty address, which the install writes when it is off' {
        $config = Get-ComposeConfig @('COMPOSE_PROFILES=management,mcp', 'SEARXNG_URL=')

        $config.services['agent-runner'].environment['SEARXNG_URL'] | Should -BeNullOrEmpty
        $config.services['mcp'].environment['SEARXNG_URL'] | Should -BeNullOrEmpty
    }

    It 'is listed by the profile of the installer''s own choice, so install and compose agree' {
        $searxng = Get-InstallChoices | Where-Object Name -eq 'searxng'

        $searxng.Kind | Should -Be 'option'
        (Get-ComposeConfig @('COMPOSE_PROFILES=searxng')).services.Keys | Should -Contain $searxng.Service
    }
}

Describe 'The image names and the repository cache volume of a stack' -Skip:(-not $DockerCompose) {
    BeforeAll {
        $script:AllProfiles = 'COMPOSE_PROFILES=management,flow,config,mcp,sandbox,browser'
        $script:AppImageServices = @('agent-runner', 'web', 'flow', 'config', 'mcp', 'sandbox', 'sandbox-egress', 'browser-egress')
    }

    It 'names every image of the app image after the compose project and the dev tag, never the live one' {
        $config = Get-ComposeConfig @($AllProfiles)

        foreach ($name in $AppImageServices) {
            $config.services[$name].image | Should -Be 'powerloom-compose-test-app:dev' -Because $name
        }

        $config.services['browser'].image | Should -Be 'powerloom-compose-test-browser:dev'
        $config.services['powerloom'].image | Should -Be 'powerloom-compose-test-powerloom:dev'
    }

    It 'gives a build in another worktree, even with the live project and env, a name that is not the live one' {
        $config = Get-ComposeConfig @($AllProfiles) @('docker-compose.yml') 'powerloom'

        $config.services['agent-runner'].image | Should -Be 'powerloom-app:dev'
        $config.services['browser'].image | Should -Be 'powerloom-browser:dev'
        $config.services['powerloom'].image | Should -Be 'powerloom-powerloom:dev'
    }

    It 'gives the live stack the names it is deployed under, once the deploy sets the tag' {
        $config = Get-ComposeConfig @($AllProfiles, 'IMAGE_TAG=live') @('docker-compose.yml') 'powerloom'

        $config.services['web'].image | Should -Be 'powerloom-app:live'
        $config.services['browser'].image | Should -Be 'powerloom-browser:live'
        $config.services['sandbox'].environment['IMAGE_TAG'] | Should -Be 'live'
    }

    It 'lets IMAGE_TAG name any other build' {
        $config = Get-ComposeConfig @($AllProfiles, 'IMAGE_TAG=try')

        $config.services['agent-runner'].image | Should -Be 'powerloom-compose-test-app:try'
        $config.services['browser'].image | Should -Be 'powerloom-compose-test-browser:try'
        $config.services['powerloom'].image | Should -Be 'powerloom-compose-test-powerloom:try'
        $config.services['sandbox'].environment['IMAGE_TAG'] | Should -Be 'try'
    }

    It 'gives two stacks no image name in common, with no image line in the dev stack''s override' {
        $live = Get-ComposeConfig @($AllProfiles) @('docker-compose.yml') 'powerloom'
        $dev = Get-ComposeConfig @($AllProfiles) @('docker-compose.yml', 'docker-compose.flowdev.yml') 'powerloom-flowdev'
        $images = { param($config) @($config.services.Values | ForEach-Object { $_.image } | Where-Object { $_ -like 'powerloom*' }) }

        @(& $images $live | Where-Object { $_ -in (& $images $dev) }) | Should -BeNullOrEmpty
        (Get-Content -Raw (Join-Path $PowerLoomRoot 'docker-compose.flowdev.yml')) | Should -Not -Match '(?m)^\s+image:'
    }

    It 'declares the repository cache external, so compose neither creates it nor warns, and the sandbox mounts that one' {
        $config = Get-ComposeConfig @($AllProfiles)

        $config.volumes['repo-cache'].external | Should -BeTrue
        $config.volumes['repo-cache'].name | Should -Be 'adoa_repo-cache'
        $config.services['sandbox'].environment['SANDBOX_WORKTREE_VOLUME'] | Should -Be 'adoa_repo-cache'
    }

    It 'uses one variable for the repository cache of the runner and of the sandbox' {
        $config = Get-ComposeConfig @($AllProfiles, 'REPO_CACHE_VOLUME=custom_repo-cache')

        $config.volumes['repo-cache'].name | Should -Be 'custom_repo-cache'
        $config.services['sandbox'].environment['SANDBOX_WORKTREE_VOLUME'] | Should -Be 'custom_repo-cache'
    }

    It 'keeps the dev stack''s repository cache its own, never the live one' {
        $config = Get-ComposeConfig @($AllProfiles) @('docker-compose.yml', 'docker-compose.flowdev.yml') 'powerloom-flowdev'

        $config.volumes['repo-cache'].name | Should -Be 'powerloom-flowdev_repo-cache'
        $config.volumes['repo-cache'].external | Should -BeFalse
        $config.services['sandbox'].environment['SANDBOX_WORKTREE_VOLUME'] | Should -Be 'powerloom-flowdev_repo-cache'
    }

    It 'gives the API the daily cleanup''s log retention defaults' {
        $config = Get-ComposeConfig @($AllProfiles, 'TOOL_CALL_RETENTION_DAYS=45', 'DATA_ACCESS_RETENTION_DAYS=200')

        $config.services['powerloom'].environment['TOOL_CALL_RETENTION_DAYS'] | Should -Be '45'
        $config.services['powerloom'].environment['DATA_ACCESS_RETENTION_DAYS'] | Should -Be '200'
    }
}
