BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.AppContainers.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Release.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.ShippedSkills.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Maintenance.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.OptionServices.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Checkout.ps1')
    # Every deployment below records its runner lease and saved images here, never in the checkout's logs/.
    $DeploymentLeaseFile = Join-Path ([IO.Path]::GetTempPath()) "powerloom-test-lease-$([guid]::NewGuid().ToString('N')).json"
    $PreviousImagesFile = Join-Path ([IO.Path]::GetTempPath()) "powerloom-test-images-$([guid]::NewGuid().ToString('N')).json"
    # Load only the actual Docker/query wrappers for mocking; do not execute deployment.
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'deploy-web.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }
}
Describe 'The disruptive deployment interval' {
    BeforeEach {
        $script:WithApi = $true; $script:WithRunner = $true; $script:Force = $false
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        $script:events = [Collections.Generic.List[string]]::new()
        $script:held = $false; $script:runningTask = $null; $script:dbRuns = @()
        Mock Invoke-Compose { param($arguments) $script:events.Add(($arguments -join ' ')) }
        Mock Get-RunningRuns { $script:events.Add('query'); return $script:dbRuns }
        Mock Show-RunningRuns {}
        Mock Get-ServicesWithoutContainer { @() }
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }
        Mock Remove-UninstalledAppContainers {}
        Mock Write-Host {}
        $script:sessions = @()
        Mock Get-OpenOptionSessions { $script:sessions }
        Mock Show-OpenOptionSessions {}
        Mock Build-OptionImages { $script:events.Add('build options') }
        Mock Restart-OptionServices { $script:events.Add('restart options') }
        Mock Invoke-RunnerMaintenance {
            param($Method, $Owner)
            $script:events.Add($Method)
            $script:held = $Method -eq 'PUT'
            return @{ status = 200; body = @{ owner = $Owner; running = $script:runningTask } }
        }
    }
    It 'refuses work appearing during either build without recreating anything' -ForEach @(@{ Build = 'powerloom' }, @{ Build = 'agent-runner' }) {
        Mock Invoke-Compose { param($arguments) $script:events.Add(($arguments -join ' ')); if ($arguments[0] -eq 'build' -and $arguments[1] -eq $Build) { $script:dbRuns = @('99 active') } }
        { Invoke-Deployment } | Should -Throw '*work remains after builds*'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
        $held | Should -BeFalse
        $events.IndexOf('query') | Should -BeGreaterThan $events.IndexOf('build agent-runner')
    }
    It 'refuses an accepted runner job even before its database row exists' {
        $script:runningTask = 'AT-pending-row'
        { Invoke-Deployment } | Should -Throw '*work remains after builds*'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
        $held | Should -BeFalse
    }
    It 'holds the barrier through every restart and checks again immediately before runner recreation' -ForEach @(@{ Paused = $true }, @{ Paused = $false }) {
        $originalPause = $Paused
        Mock Invoke-Compose { param($arguments) if ($arguments[0] -eq 'up') { $script:held | Should -BeTrue }; $script:events.Add(($arguments -join ' ')) }
        Invoke-Deployment
        $events[0] | Should -Be 'build powerloom'
        $events[1] | Should -Be 'build agent-runner'
        $events[-1] | Should -Be 'DELETE'
        @($events | Where-Object { $_ -eq 'query' }).Count | Should -Be 2
        $Paused | Should -Be $originalPause
        $held | Should -BeFalse
    }
    It 'releases the barrier after a restart error and preserves that original error' {
        Mock Invoke-Compose { param($arguments) if ($arguments[0] -eq 'up') { throw 'synthetic restart failure' } }
        { Invoke-Deployment } | Should -Throw '*synthetic restart failure*'
        $held | Should -BeFalse
        $events[-1] | Should -Be 'DELETE'
    }
    It 'does not acquire a lease if a build fails' {
        Mock Invoke-Compose { throw 'build failed' }
        { Invoke-Deployment } | Should -Throw '*build failed*'
        Should -Invoke Invoke-RunnerMaintenance -Times 0
    }
    It 'builds the option images with the runner build and recreates the option services after the idle check, before the runner' {
        Mock Invoke-Compose { param($arguments) if ($arguments[0] -eq 'up') { $script:held | Should -BeTrue }; $script:events.Add(($arguments -join ' ')) }

        Invoke-Deployment

        $events | Should -Be @('build powerloom', 'build agent-runner', 'build options', 'PUT', 'query', 'up -d --no-deps --wait powerloom', 'up -d --no-deps web flow config mcp', 'query', 'restart options', 'up -d --no-deps --wait agent-runner', 'DELETE')
    }
    It 'never recreates an option service while work remains' -ForEach @(@{ Runs = @('99 active') }, @{ Runs = @() }) {
        $script:dbRuns = $Runs
        $script:runningTask = if ($Runs.Count -eq 0) { 'AT-pending-row' } else { $null }

        { Invoke-Deployment } | Should -Throw '*work remains after builds*'

        $events | Should -Not -Contain 'restart options'
    }
    It 'refuses while a chat sandbox or a browser session is open, recreating nothing, and says which' {
        $script:sessions = @('sandbox powerloom-chat-7, until 2099-01-01T00:00:00Z')

        { Invoke-Deployment } | Should -Throw '*work remains after builds*'

        $events | Should -Not -Contain 'restart options'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
        Should -Invoke Show-OpenOptionSessions -ParameterFilter { $sessions -contains 'sandbox powerloom-chat-7, until 2099-01-01T00:00:00Z' }
    }
    It 'does not look at chat sessions without -WithRunner, which recreates neither service' {
        $script:WithRunner = $false; $script:WithApi = $false
        $script:sessions = @('sandbox powerloom-chat-7, until 2099-01-01T00:00:00Z')
        Mock Get-RunningRuns { @() }

        Invoke-Deployment

        Should -Invoke Get-OpenOptionSessions -Times 0
    }
    It 'does not read the chat sessions at all under Force, so a service that cannot answer does not stop a forced deployment' {
        $script:Force = $true
        Mock Get-OpenOptionSessions { throw 'the sandbox service cannot answer' }
        Mock Write-Host {}

        { Invoke-Deployment } | Should -Not -Throw

        Should -Invoke Get-OpenOptionSessions -Times 0
        Should -Invoke Write-Host -ParameterFilter { "$Object" -like '*not checked*-Force*' }
        $events | Should -Contain 'restart options'
    }
    It 'stops without Force when the services cannot say which sessions are open' {
        Mock Get-OpenOptionSessions { throw 'the sandbox service cannot answer' }

        { Invoke-Deployment } | Should -Throw '*cannot answer*'

        $events | Should -Not -Contain 'restart options'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
    }
    It 'recreates the option services over an open chat session when Force is explicit' {
        $script:Force = $true; $script:sessions = @('browser case powerloom-chat-8, until 2099-01-01T00:00:00Z')

        Invoke-Deployment

        $events | Should -Contain 'restart options'
    }
    It 'recreates an option service even with work remaining when Force is explicit' {
        $script:Force = $true; $script:dbRuns = @('99 active')

        Invoke-Deployment

        $events | Should -Contain 'restart options'
    }
    It 'requires explicit Force before interrupting work' {
        $script:Force = $true; $script:runningTask = 'AT-active'; $script:dbRuns = @('99 active')
        Invoke-Deployment
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 3
        $held | Should -BeFalse
    }
    It 'fails closed on an older runner without a barrier' {
        Mock Invoke-RunnerMaintenance { @{ status = 404; body = @{} } }
        { Invoke-Deployment } | Should -Throw '*maintenance was not acquired*'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
    }
    It 'allows the documented old-runner bootstrap only with explicit Force' {
        $script:Force = $true
        Mock Invoke-RunnerMaintenance { @{ status = 404; body = @{} } }
        Invoke-Deployment -WarningAction SilentlyContinue
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 3
    }
    It 'tries owner-scoped release if acquisition succeeded but its response was lost' {
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) if ($Method -eq 'PUT') { $script:held = $true; throw 'response lost' }; $script:held = $false; @{status = 200; body = @{}} }
        { Invoke-Deployment } | Should -Throw '*response lost*'
        $held | Should -BeFalse
    }
    It 'keeps an original restart failure when release also fails' {
        Mock Invoke-Compose { param($arguments) if ($arguments[0] -eq 'up') { throw 'original restart error' } }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) if ($Method -eq 'DELETE') { throw 'release failed' }; @{status = 200; body = @{owner = $Owner}} }
        { Invoke-Deployment -WarningAction SilentlyContinue } | Should -Throw '*original restart error*'
    }
}
Describe 'Starting services without a container' {
    BeforeEach {
        $script:WithApi = $false; $script:WithRunner = $false; $script:Force = $false
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        $script:events = [Collections.Generic.List[string]]::new()
        Mock Invoke-Compose { param($arguments) $script:events.Add(($arguments -join ' ')) }
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }
        Mock Remove-UninstalledAppContainers {}
        Mock Build-OptionImages {}
        Mock Restart-OptionServices {}
        Mock Get-OpenOptionSessions { @() }
        Mock Show-OpenOptionSessions {}
        Mock Write-Host {}
    }
    It 'names only the missing services, after the web recreation, without dependencies or recreation' {
        Mock Get-ServicesWithoutContainer { @('otel-lgtm', 'searxng') }

        Invoke-Deployment

        $events[-2] | Should -Be 'up -d --no-deps web flow config mcp'
        $events[-1] | Should -Be 'up -d --no-deps --no-recreate otel-lgtm searxng'
    }
    It 'runs no extra compose up when every service has a container' {
        Mock Get-ServicesWithoutContainer { @() }

        Invoke-Deployment

        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 1
    }
    It 'runs after the runner barrier is released' {
        $script:WithRunner = $true
        $script:held = $false
        Mock Get-ServicesWithoutContainer { @('searxng') }
        Mock Get-RunningRuns { @() }
        Mock Show-RunningRuns {}
        Mock Invoke-RunnerMaintenance {
            param($Method, $Owner)
            $script:events.Add($Method)
            $script:held = $Method -eq 'PUT'

            return @{ status = 200; body = @{ owner = $Owner; running = $null } }
        }

        Invoke-Deployment

        $events[-2] | Should -Be 'DELETE'
        $events[-1] | Should -Be 'up -d --no-deps --no-recreate searxng'
    }
}
Describe 'Recreating only the installed apps' {
    BeforeEach {
        $script:WithApi = $false; $script:WithRunner = $false; $script:Force = $false
        $script:events = [Collections.Generic.List[string]]::new()
        Mock Invoke-Compose { param($arguments) $script:events.Add(($arguments -join ' ')) }
        Mock Get-ServicesWithoutContainer { @() }
        Mock Remove-UninstalledAppContainers {}
        Mock Build-OptionImages {}
        Mock Restart-OptionServices {}
        Mock Get-OpenOptionSessions { @() }
        Mock Show-OpenOptionSessions {}
        Mock Write-Host {}
    }
    It 'recreates the web, Flow, Configuration and MCP containers when all are installed' {
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }

        Invoke-Deployment

        $events[-1] | Should -Be 'up -d --no-deps web flow config mcp'
    }
    It 'recreates only the apps that are installed' {
        Mock Get-InstalledAppServices { @('flow') }

        Invoke-Deployment

        $events[-1] | Should -Be 'up -d --no-deps flow'
    }
    It 'recreates no app when none is installed, and still builds the shared image' {
        Mock Get-InstalledAppServices { @() }

        Invoke-Deployment

        $events | Should -Be @('build agent-runner')
    }
    It 'recreates the installed apps between the API and the runner with -WithApi and -WithRunner' {
        $script:WithApi = $true; $script:WithRunner = $true
        Mock Get-InstalledAppServices { @('mcp') }
        Mock Get-RunningRuns { @() }
        Mock Show-RunningRuns {}
        Mock Invoke-RunnerMaintenance { @{ status = 200; body = @{ owner = $Owner; running = $null } } }

        Invoke-Deployment

        $events | Should -Be @('build powerloom', 'build agent-runner', 'up -d --no-deps --wait powerloom', 'up -d --no-deps mcp', 'up -d --no-deps --wait agent-runner')
    }
    It 'removes the containers of apps that are no longer installed after recreating the installed ones' {
        Mock Get-InstalledAppServices { @('flow') }
        Mock Remove-UninstalledAppContainers { $script:events.Add('remove uninstalled') }
        Mock Get-ServicesWithoutContainer { @('searxng') }

        Invoke-Deployment

        $events[-3] | Should -Be 'up -d --no-deps flow'
        $events[-2] | Should -Be 'remove uninstalled'
        $events[-1] | Should -Be 'up -d --no-deps --no-recreate searxng'
    }
}
Describe 'Finding the installed apps in the compose configuration' {
    BeforeEach {
        $script:calls = [Collections.Generic.List[string]]::new()
        Mock Invoke-Compose { param($arguments) $script:calls.Add(($arguments -join ' ')) }
        Mock Write-Host {}
    }
    It 'names the app services the profiles enable, in the checklist order' {
        Mock Get-ComposeServices { @('db', 'mcp', 'powerloom', 'web', 'config', 'agent-runner') }

        Get-InstalledAppServices | Should -Be @('web', 'config', 'mcp')
    }
    It 'names an app with a container that the profiles no longer enable, seeing services whose profile is off' {
        Mock Get-ComposeServices {
            param($arguments)
            if ($arguments -contains 'ps') { return @('db', 'web', 'flow', 'mcp', 'powerloom') }
            return @('db', 'flow', 'powerloom')
        }

        Get-UninstalledAppServicesWithContainer | Should -Be @('web', 'mcp')
        Should -Invoke Get-ComposeServices -ParameterFilter { $arguments -contains '--profile' -and $arguments -contains '*' } -Times 1
    }
    It 'leaves an app that was never created alone' {
        Mock Get-ComposeServices {
            param($arguments)
            if ($arguments -contains 'ps') { return @('db', 'flow') }
            return @('db', 'flow')
        }

        Get-UninstalledAppServicesWithContainer | Should -BeNullOrEmpty
    }
    It 'removes the stale containers in one command and does nothing when there are none' {
        Mock Get-UninstalledAppServicesWithContainer { @('web', 'mcp') }

        Remove-UninstalledAppContainers

        $calls | Should -Be @('--profile * rm --stop --force web mcp')

        $calls.Clear()
        Mock Get-UninstalledAppServicesWithContainer { @() }

        Remove-UninstalledAppContainers

        $calls.Count | Should -Be 0
    }
}
Describe 'Reading the runs in progress' {
    BeforeEach {
        $script:dockerCalls = [Collections.Generic.List[string]]::new()
        $script:dockerRows = @('7 research AT-1 since 10:00', '')
        $script:dockerExit = 0
        Mock docker { $script:dockerCalls.Add(($args -join ' ')); $global:LASTEXITCODE = $script:dockerExit; return $script:dockerRows }
    }
    It 'asks the database service through compose, not a container name, and returns the rows' {
        $runs = Get-RunningRuns

        $dockerCalls.Count | Should -Be 1
        $dockerCalls[0] | Should -BeLike 'compose exec -T db sh -c *psql*'
        $dockerCalls[0] | Should -Not -BeLike '*powerloom-db-1*'
        $runs | Should -Be @('7 research AT-1 since 10:00')
    }
    It 'fails closed when the query fails, so no deployment goes on without knowing the runs' {
        $script:dockerExit = 1

        { Get-RunningRuns } | Should -Throw '*Could not read the runs*'
    }
}
Describe 'Passing the compose options of another stack to every compose command' {
    BeforeEach {
        $script:saved = @{}
        foreach ($name in 'COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES') {
            $script:saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $null)
        }
    }
    AfterEach {
        foreach ($name in $script:saved.Keys) { [Environment]::SetEnvironmentVariable($name, $script:saved[$name]) }
    }
    It 'turns the project, the files and the env file into the variables compose reads' {
        Set-ComposeEnvironment @('-p', 'powerloom-flowdev', '-f', 'a.yml', '-f', 'b.yml', '--env-file', '.env.flowdev')

        $env:COMPOSE_PROJECT_NAME | Should -Be 'powerloom-flowdev'
        $env:COMPOSE_FILE | Should -Be ('a.yml', 'b.yml' -join [IO.Path]::PathSeparator)
        $env:COMPOSE_ENV_FILES | Should -Be '.env.flowdev'
    }
    It 'changes nothing when there are no options' {
        Set-ComposeEnvironment @()

        $env:COMPOSE_PROJECT_NAME | Should -BeNullOrEmpty
        $env:COMPOSE_FILE | Should -BeNullOrEmpty
    }
    It 'refuses an option it does not pass on, and an option without its value' {
        { Set-ComposeEnvironment @('--profile', 'x') } | Should -Throw '*Unsupported compose option*'
        { Set-ComposeEnvironment @('-p') } | Should -Throw '*in pairs*'
    }
}
Describe 'Running the deployment with the compose options and the image tag of its stack' {
    BeforeEach {
        $script:saved = @{}
        foreach ($name in 'COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES', 'IMAGE_TAG') {
            $script:saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, 'caller-value')
        }
    }
    AfterEach {
        foreach ($name in $script:saved.Keys) { [Environment]::SetEnvironmentVariable($name, $script:saved[$name]) }
    }
    It 'sets the options and the tag for the action and puts the caller''s values back' {
        $seen = @{}

        Invoke-WithComposeEnvironment @('-p', 'other-stack', '-f', 'a.yml') 'live' { $seen.value = "$env:COMPOSE_PROJECT_NAME $env:COMPOSE_FILE $env:IMAGE_TAG" }

        $seen.value | Should -Be 'other-stack a.yml live'
        $env:COMPOSE_PROJECT_NAME | Should -Be 'caller-value'
        $env:COMPOSE_FILE | Should -Be 'caller-value'
        $env:COMPOSE_ENV_FILES | Should -Be 'caller-value'
        $env:IMAGE_TAG | Should -Be 'caller-value'
    }
    It 'puts them back when the action fails, and lets the failure through' {
        { Invoke-WithComposeEnvironment @('-p', 'other-stack') 'live' { throw 'deployment failed' } } | Should -Throw '*deployment failed*'

        $env:COMPOSE_PROJECT_NAME | Should -Be 'caller-value'
        $env:IMAGE_TAG | Should -Be 'caller-value'
    }
    It 'removes a variable the caller never had' {
        [Environment]::SetEnvironmentVariable('COMPOSE_ENV_FILES', $null)

        Invoke-WithComposeEnvironment @('--env-file', 'x.env') 'live' { }

        $env:COMPOSE_ENV_FILES | Should -BeNullOrEmpty
    }
}
Describe 'Always targeting the project of this folder' {
    BeforeEach {
        $script:saved = @{}
        foreach ($name in 'COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES', 'IMAGE_TAG') {
            $script:saved[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $null)
        }
    }
    AfterEach {
        foreach ($name in $script:saved.Keys) { [Environment]::SetEnvironmentVariable($name, $script:saved[$name]) }
    }
    It 'clears the project, files and env file the caller''s shell holds when no options are passed, and puts them back' {
        $env:COMPOSE_PROJECT_NAME = 'other-stack'; $env:COMPOSE_FILE = 'other.yml'; $env:COMPOSE_ENV_FILES = 'other.env'
        $seen = @{}

        Invoke-WithComposeEnvironment @() 'live' { $seen.value = "[$env:COMPOSE_PROJECT_NAME][$env:COMPOSE_FILE][$env:COMPOSE_ENV_FILES]" }

        $seen.value | Should -Be '[][][]'
        $env:COMPOSE_PROJECT_NAME | Should -Be 'other-stack'
        $env:COMPOSE_FILE | Should -Be 'other.yml'
        $env:COMPOSE_ENV_FILES | Should -Be 'other.env'
    }
    It 'removes the cleared variables rather than leaving them empty, which compose reads as this folder' {
        $env:COMPOSE_FILE = 'other.yml'
        $env:COMPOSE_ENV_FILES = 'other.env'
        $seen = @{}

        Invoke-WithComposeEnvironment @() 'live' { $seen.value = @('COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'COMPOSE_ENV_FILES') | Where-Object { Test-Path "Env:$_" } }

        $seen.value | Should -BeNullOrEmpty
    }
    It 'lets the passed options replace what the shell holds, not mix with it' {
        $env:COMPOSE_FILE = 'other.yml'
        $seen = @{}

        Invoke-WithComposeEnvironment @('-p', 'powerloom-flowdev') 'dev' { $seen.value = "[$env:COMPOSE_PROJECT_NAME][$env:COMPOSE_FILE]" }

        $seen.value | Should -Be '[powerloom-flowdev][]'
    }
    It 'accepts the live project, the one compose resolves for this folder without options' {
        Mock Read-DeploymentJson { @{ name = 'powerloom' } }

        { Assert-ComposeProject } | Should -Not -Throw
    }
    It 'refuses another project before anything is built or recreated' {
        Mock Read-DeploymentJson { @{ name = 'powerloom-flowdev' } }

        { Assert-ComposeProject } | Should -Throw '*project is powerloom-flowdev, expected powerloom*'
    }
    It 'expects the project the options name, and refuses the live one then' {
        $env:COMPOSE_PROJECT_NAME = 'powerloom-flowdev'
        Mock Read-DeploymentJson { @{ name = 'powerloom-flowdev' } }

        { Assert-ComposeProject } | Should -Not -Throw

        Mock Read-DeploymentJson { @{ name = 'powerloom' } }

        { Assert-ComposeProject } | Should -Throw '*expected powerloom-flowdev*'
    }
}

Describe 'The service token at a deployment' {
    BeforeEach {
        $script:WithApi = $true; $script:WithRunner = $false; $script:Force = $false
    }

    It 'refuses a new API alone while the running runner has no token' {
        Mock Test-RunnerHasServiceToken { $false }

        { Assert-RunnerCanKeepWorking } | Should -Throw '*-WithRunner*'
    }

    It 'allows it with -WithRunner, with -Force, or when the runner has the token' -ForEach @(
        @{ Runner = $true; Force = $false; Has = $false }
        @{ Runner = $false; Force = $true; Has = $false }
        @{ Runner = $false; Force = $false; Has = $true }
    ) {
        $script:WithRunner = $Runner; $script:Force = $Force
        Mock Test-RunnerHasServiceToken { $Has }

        { Assert-RunnerCanKeepWorking } | Should -Not -Throw
    }

    It 'is generated before the first compose call of deploy-web.ps1' {
        $text = Get-Content -Raw (Join-Path $PSScriptRoot '..' 'deploy-web.ps1')

        $text.IndexOf('Initialize-ServiceToken (Get-DeploymentEnvFile)') | Should -BeGreaterThan 0
        $text.IndexOf('Initialize-ServiceToken (Get-DeploymentEnvFile)') | Should -BeLessThan $text.IndexOf('    Assert-ComposeProject')
    }

    It 'also generates the person token in deploy-web.ps1 and install.ps1, before compose reads the file' {
        $deploy = Get-Content -Raw (Join-Path $PSScriptRoot '..' 'deploy-web.ps1')
        $install = Get-Content -Raw (Join-Path $PSScriptRoot '..' 'install.ps1')

        $deploy.IndexOf('Initialize-PersonToken (Get-DeploymentEnvFile)') | Should -BeGreaterThan 0
        $deploy.IndexOf('Initialize-PersonToken (Get-DeploymentEnvFile)') | Should -BeLessThan $deploy.IndexOf('    Assert-ComposeProject')
        $install.IndexOf("`nInitialize-PersonToken `$EnvFile") | Should -BeGreaterThan 0
        $install.IndexOf("`nInitialize-PersonToken `$EnvFile") | Should -BeLessThan $install.IndexOf("`nStart-Stack")
    }

    It 'is generated before install.ps1 starts the stack' {
        $text = Get-Content -Raw (Join-Path $PSScriptRoot '..' 'install.ps1')

        $text.IndexOf("`nInitialize-ServiceToken `$EnvFile") | Should -BeGreaterThan 0
        $text.IndexOf("`nInitialize-ServiceToken `$EnvFile") | Should -BeLessThan $text.IndexOf("`nStart-Stack")
    }
}
