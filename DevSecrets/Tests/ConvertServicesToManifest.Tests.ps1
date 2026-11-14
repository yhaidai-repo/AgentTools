BeforeAll {
    $script:Converter = Join-Path (Split-Path -Parent $PSScriptRoot) 'Convert-ServicesToManifest.ps1'

    $script:Services = [ordered]@{
        catalog  = [ordered]@{
            note     = 'Catalog API'
            projects = @('shop/catalog/Catalog.csproj', 'shop/catalog/Indexer.csproj')
            run      = [ordered]@{
                project       = 'shop/catalog/Catalog.csproj'
                launchProfile = 'https'
                readyProcess  = 'Indexer'
                requiresEnv   = [ordered]@{ SHOP_MODE = 'demo' }
                denoScripts   = 'shop/catalog/scripts'
            }
        }
        worker   = [ordered]@{
            projects     = @('shop/worker/Worker.csproj')
            consumesBus  = $true
            usesCache    = $true
            configurable = @('workers')
            run          = [ordered]@{ project = 'shop/worker/Worker.csproj'; launchProfile = 'Development'; readyLog = 'Bus started'; npmPackages = @('shop/worker/web') }
        }
        web      = [ordered]@{
            projects = @('shop/web/Web.csproj')
            usesBus  = $true
            run      = [ordered]@{ project = 'shop/web/Web.csproj'; launchProfile = 'Development' }
        }
        rabbitmq = [ordered]@{ note = 'Broker'; projects = @(); run = [ordered]@{ kind = 'rabbitmq-compose'; managementUrl = 'http://localhost:15673' } }
        redis    = [ordered]@{ note = 'Cache'; projects = @(); run = [ordered]@{ kind = 'redis-compose'; url = 'localhost:6380' } }
    }

    function Convert-Synthetic([hashtable] $Services, [hashtable] $Local) {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Force -Path $folder | Out-Null
        $Services | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $folder 'services.json')
        '{"projects": {"shop/web/Web.csproj": {"Key": "web-key"}}, "repos": {"shop": "C:/shop"}}' | Set-Content (Join-Path $folder 'map.json')
        $Local | ConvertTo-Json | Set-Content (Join-Path $folder 'values.local.json')

        & $script:Converter -ServicesPath (Join-Path $folder 'services.json') -MapPath (Join-Path $folder 'map.json') -Project demo -OutDir (Join-Path $folder 'out') -LocalValuesPath (Join-Path $folder 'values.local.json') | Out-Null

        return Join-Path $folder 'out'
    }
}

Describe 'Convert-ServicesToManifest' {
    BeforeAll {
        $script:out = Convert-Synthetic $script:Services @{ 'catalog-url' = 'https://localhost:7001'; 'web-url' = 'http://localhost:5001' }
        $script:manifest = Get-Content (Join-Path $script:out 'manifest.json') -Raw | ConvertFrom-Json -AsHashtable
    }

    It 'copies map.json unchanged' {
        (Get-FileHash (Join-Path $script:out 'map.json')).Hash | Should -Be (Get-FileHash (Join-Path (Split-Path -Parent $script:out) 'map.json')).Hash
    }

    It 'writes one resource per service and the project header' {
        $script:manifest.project | Should -Be 'demo'
        $script:manifest.defaultEnvironment | Should -Be 'dev'
        ($script:manifest.resources.Keys | Sort-Object) -join ',' | Should -Be 'catalog,rabbitmq,redis,web,worker'
    }

    It 'splits the run project into repo and path and keeps the profile and the environment it needs' {
        $catalog = $script:manifest.resources.catalog

        $catalog.type | Should -Be 'dotnet'
        $catalog.repo | Should -Be 'shop'
        $catalog.path | Should -Be 'catalog/Catalog.csproj'
        $catalog.launchProfile | Should -Be 'https'
        $catalog.requiresEnv.SHOP_MODE | Should -Be 'demo'
        $catalog.configProjects.Count | Should -Be 2
    }

    It 'takes the port from the local URL and asks the local URL and the process for readiness' {
        $catalog = $script:manifest.resources.catalog

        $catalog.port | Should -Be 7001
        $catalog.health.url | Should -Be '@values:local:catalog-url'
        $catalog.health.anyResponse | Should -BeTrue
        $catalog.health.process | Should -Be 'Indexer'
    }

    It 'asks the log line alone when the service names one' {
        $script:manifest.resources.worker.health.Keys | Should -Be @('log')
    }

    It 'leaves out health when a service has neither a URL, a log line nor a process' {
        $script:manifest.resources.worker.ContainsKey('port') | Should -BeFalse
        (Convert-Synthetic @{ lonely = $script:Services.web } @{}) | ForEach-Object {
            (Get-Content (Join-Path $_ 'manifest.json') -Raw | ConvertFrom-Json -AsHashtable).resources.lonely.ContainsKey('health') | Should -BeFalse
        }
    }

    It 'turns bus and cache use into dependencies on the containers' {
        $script:manifest.resources.worker.dependsOn | Should -Be @('rabbitmq', 'redis')
        $script:manifest.resources.worker.consumesBus | Should -BeTrue
        $script:manifest.resources.web.dependsOn | Should -Be @('rabbitmq')
        $script:manifest.resources.web.ContainsKey('consumesBus') | Should -BeFalse
        $script:manifest.resources.catalog.ContainsKey('dependsOn') | Should -BeFalse
    }

    It 'turns the project-only steps into hooks' {
        $catalog = $script:manifest.resources.catalog.hooks

        $catalog.beforeBuild | Should -Be @('use-local-patches', 'source-identity')
        $catalog.beforeStart | Should -Contain 'source-identity-check'
        $script:manifest.hooks.'use-local-patches'.oncePerRepo | Should -BeTrue
        $catalog.beforeStart | Where-Object { $_ -is [hashtable] -and $_.name -eq 'deno-cache' } | ForEach-Object { $_.path } | Should -Be 'catalog/scripts'

        $worker = $script:manifest.resources.worker.hooks

        $worker.beforeStart | Where-Object { $_ -is [hashtable] -and $_.name -eq 'npm-install' } | ForEach-Object { $_.path } | Should -Be 'worker/web'
        $worker.beforeStart | Should -Contain 'worker-config'
        $worker.afterStop | Should -Contain 'worker-config-restore'
    }

    It 'defines every hook a resource uses' {
        $used = $script:manifest.resources.Values | ForEach-Object { $_.hooks.beforeStart; $_.hooks.afterStart; $_.hooks.afterStop } | ForEach-Object { if ($_ -is [hashtable]) { $_.name } else { $_ } } | Where-Object { $_ } | Sort-Object -Unique

        $used | ForEach-Object { $script:manifest.hooks.ContainsKey($_) | Should -BeTrue -Because "hook $_ must be defined" }
    }

    It 'turns the compose services into container resources' {
        $broker = $script:manifest.resources.rabbitmq

        $broker.type | Should -Be 'container'
        $broker.port | Should -Be 5673
        $broker.targetPort | Should -Be 5672
        $broker.extraPorts.management.port | Should -Be 15673
        $broker.mounts.Count | Should -Be 3
        $broker.health.tcp | Should -Be 5673
        $broker.health.url | Should -Be 'http://localhost:15673/'
        $broker.hooks.afterStart | Should -Be @('rabbitmq-shovel')
        $script:manifest.resources.redis.port | Should -Be 6380
    }

    It 'refuses a service it cannot place' {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Force -Path $folder | Out-Null
        '{"orphan": {"projects": [], "run": {}}}' | Set-Content (Join-Path $folder 'services.json')
        '{"projects": {}, "repos": {}}' | Set-Content (Join-Path $folder 'map.json')

        { & $script:Converter -ServicesPath (Join-Path $folder 'services.json') -MapPath (Join-Path $folder 'map.json') -Project demo -OutDir (Join-Path $folder 'out') } | Should -Throw "*orphan*"
    }
}
