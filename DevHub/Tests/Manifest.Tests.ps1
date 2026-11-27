BeforeAll {
    $script:ToolDir = Split-Path -Parent $PSScriptRoot

    function New-ProjectFolder([hashtable] $Manifest) {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Force -Path $folder | Out-Null
        $Manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $folder 'manifest.json')
        '{"projects": {}, "repos": {"shop": "C:/shop"}}' | Set-Content -LiteralPath (Join-Path $folder 'map.json')

        return $folder
    }

    $script:Manifest = @{
        project   = 'demo'
        resources = @{
            catalog  = @{
                type           = 'dotnet'
                note           = 'Catalog API'
                repo           = 'shop'
                path           = 'catalog/Catalog.csproj'
                launchProfile  = 'https'
                health         = @{ url = '@values:local:catalog-url'; anyResponse = $true; process = 'Indexer' }
                requiresEnv    = @{ SHOP_MODE = 'demo' }
                configProjects = @('shop/catalog/Catalog.csproj', 'shop/catalog/Indexer.csproj')
                hooks          = @{ beforeStart = @('use-local-patches', @{ name = 'deno-cache'; path = 'catalog/scripts' }) }
            }
            worker   = @{
                type           = 'dotnet'
                repo           = 'shop'
                path           = 'worker/Worker.csproj'
                launchProfile  = 'Development'
                health         = @{ log = 'Bus started' }
                configProjects = @('shop/worker/Worker.csproj')
                dependsOn      = @('broker', 'redis')
                consumesBus    = $true
                configurable   = @('workers')
                hooks          = @{ beforeStart = @(@{ name = 'npm-install'; path = 'worker/web' }, @{ name = 'npm-install'; path = 'worker/admin' }) }
            }
            web      = @{
                type           = 'dotnet'
                repo           = 'shop'
                path           = 'web/Web.csproj'
                launchProfile  = 'Development'
                configProjects = @('shop/web/Web.csproj')
                dependsOn      = @('broker')
            }
            external = @{ configProjects = @('shop/external/External.csproj') }
            broker = @{
                type       = 'container'
                note       = 'Local broker'
                path       = 'broker:4'
                port       = 5673
                extraPorts = @{ management = @{ port = 15673; targetPort = 15672 } }
            }
            redis    = @{ type = 'container'; path = 'redis:7'; port = 6380 }
        }
    }
}

Describe 'Get-StoreDir' {
    BeforeEach {
        $script:savedEnvironment = @{}
        foreach ($name in 'DEV_SECRETS_STORE_DIR', 'DEV_SECRETS_PROJECT', 'DEV_SECRETS_VALUES_DIR') {
            $script:savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $null)
        }

        $script:values = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Force -Path $script:values | Out-Null
        $env:DEV_SECRETS_VALUES_DIR = $script:values
        . (Join-Path $script:ToolDir 'DevSecrets.Common.ps1')
    }

    AfterEach {
        foreach ($name in $script:savedEnvironment.Keys) {
            [Environment]::SetEnvironmentVariable($name, $script:savedEnvironment[$name])
        }
    }

    It 'takes the candidate copy DevHub asks for first' {
        $env:DEV_SECRETS_STORE_DIR = 'X:/candidate'

        Get-StoreDir | Should -Be 'X:/candidate'
    }

    It 'takes the named project folder of the values folder' {
        $env:DEV_SECRETS_PROJECT = 'demo'

        Get-StoreDir | Should -Be (Join-Path $script:values 'projects' 'demo')
    }

    It 'takes the only project folder when none is named' {
        New-Item -ItemType Directory -Force -Path (Join-Path $script:values 'projects' 'only') | Out-Null

        Get-StoreDir | Should -Be (Join-Path (Join-Path $script:values 'projects') 'only')
    }

    It 'has no project folder while the store has no project' {
        Get-StoreDir | Should -BeNullOrEmpty

        New-Item -ItemType Directory -Force -Path (Join-Path $script:values 'projects') | Out-Null

        Get-StoreDir | Should -BeNullOrEmpty
    }

    It 'says how to add the first project when a script needs one' {
        { Read-Manifest } | Should -Throw '*No project set up yet*manifest.json*'
        { Read-Store } | Should -Throw '*No project set up yet*'
    }

    It 'takes the first project as soon as its folder appears' {
        Get-StoreDir | Should -BeNullOrEmpty

        New-Item -ItemType Directory -Force -Path (Join-Path $script:values 'projects' 'first') | Out-Null

        Get-StoreDir | Should -Be (Join-Path (Join-Path $script:values 'projects') 'first')
    }

    It 'asks to name the project when there are several' {
        foreach ($name in 'one', 'two') {
            New-Item -ItemType Directory -Force -Path (Join-Path $script:values 'projects' $name) | Out-Null
        }

        { Get-StoreDir } | Should -Throw '*DEV_SECRETS_PROJECT*'
    }
}

Describe 'Read-Services' {
    BeforeAll {
        . (Join-Path $script:ToolDir 'DevSecrets.Common.ps1')

        $env:DEV_SECRETS_STORE_DIR = New-ProjectFolder $script:Manifest
        $script:catalog = Read-Services
    }

    AfterAll {
        $env:DEV_SECRETS_STORE_DIR = $null
    }

    It 'lists every resource, the one that is only configured too' {
        ($script:catalog.Keys | Sort-Object) -join ',' | Should -Be 'broker,catalog,external,redis,web,worker'
    }

    It 'keeps the projects the resource configures' {
        $script:catalog.catalog.projects.Count | Should -Be 2
        $script:catalog.external.projects | Should -Be @('shop/external/External.csproj')
        $script:catalog.broker.projects.Count | Should -Be 0
    }
}

Describe 'ConvertTo-List' {
    BeforeAll {
        . (Join-Path $script:ToolDir 'DevSecrets.Common.ps1')
    }

    It 'returns a real array for nothing, one item and several' {
        $none = ConvertTo-List $null
        $one = ConvertTo-List 'a'
        $many = ConvertTo-List @('a', 'b')

        $none -is [array] | Should -BeTrue
        $none.Count | Should -Be 0
        $one -is [array] | Should -BeTrue
        $one.Count | Should -Be 1
        $many.Count | Should -Be 2
    }
}

Describe 'Read-Store' {
    It 'reads map.json beside the manifest' {
        . (Join-Path $script:ToolDir 'DevSecrets.Common.ps1')
        $env:DEV_SECRETS_STORE_DIR = New-ProjectFolder $script:Manifest

        try {
            (Read-Store).repos.shop | Should -Be 'C:/shop'
        }
        finally {
            $env:DEV_SECRETS_STORE_DIR = $null
        }
    }
}
