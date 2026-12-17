BeforeAll {
    # No real store may be seen by a test; the user variable is only ever read and written through mocks.
    $script:savedValuesDir = $env:DEV_SECRETS_VALUES_DIR
    $env:DEV_SECRETS_VALUES_DIR = $null
    $script:userVariableBefore = [Environment]::GetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', 'User')

    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.AppContainers.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Host.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.DevHub.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.DevHubUpdate.ps1')

    function New-TestFolder {
        return ConvertTo-HostPath (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
    }

    function New-TestEnvFile([string]$Text) {
        $file = "$(New-TestFolder).env"
        Set-Content -Path $file -Value $Text -NoNewline

        return $file
    }

    function Read-TestValue([string]$Key) {
        return Get-EnvLineValue (Get-Content -Raw $script:EnvFile) $Key
    }

    function Use-TestEnv([string]$Text) {
        $script:EnvFile = New-TestEnvFile $Text
    }

    function Invoke-TestUpdate {
        Update-DevHubInstallation $script:EnvFile $script:RepoRoot
    }

    # Only the functions of deploy-web.ps1, so the script itself does not run.
    $deployWeb = Join-Path $PSScriptRoot '..' 'deploy-web.ps1'
    $ast = [Management.Automation.Language.Parser]::ParseFile($deployWeb, [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    function New-TestStore {
        $folder = New-TestFolder

        Initialize-DevSecretsStore $folder

        return $folder
    }
}

AfterAll {
    $env:DEV_SECRETS_VALUES_DIR = $script:savedValuesDir

    if ([Environment]::GetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', 'User') -ne $script:userVariableBefore) {
        throw 'A test changed the user''s DEV_SECRETS_VALUES_DIR.'
    }
}

Describe 'DevHub on an update' {
    BeforeEach {
        $script:RepoRoot = "$(New-TestFolder)/AgentTools"
        $script:steps = [Collections.Generic.List[string]]::new()
        $script:warnings = [Collections.Generic.List[string]]::new()
        $script:task = $null
        $script:processes = @()
        $script:answering = $false
        $script:vaultRows = @()
        $script:userVariable = $null
        # Installing sets it for this process, so the next test would find the last test's store.
        $env:DEV_SECRETS_VALUES_DIR = $null
        Mock Write-Host {}
        Mock Write-Warning { $script:warnings.Add($Message) }
        # Nothing here may touch this PC's database, Task Scheduler, processes, ports, folder access or user variables.
        Mock Invoke-DatabaseQuery { $script:vaultRows }
        Mock Set-StoreAccess {}
        Mock Get-UserStoreVariable { $script:userVariable }
        Mock Set-UserStoreVariable { $script:userVariable = $Store }
        Mock Get-ScheduledTask { $script:task }
        Mock Register-ScheduledTask { $script:steps.Add('register'); $script:task = [pscustomobject]@{ Actions = @($Action) } }
        Mock Start-ScheduledTask { $script:steps.Add('start'); $script:processes = @('DevHub'); $script:answering = $true }
        Mock Stop-ScheduledTask { $script:steps.Add('stop task') }
        Mock Unregister-ScheduledTask { $script:steps.Add('unregister') }
        Mock Get-DevHubProcesses { $script:processes }
        Mock Get-DevHubRunningProjects { @() }
        Mock Stop-DevHubProcesses { $script:steps.Add('stop processes') }
        Mock Stop-DevHubStacks { $script:steps.Add('stop stacks') }
        Mock Assert-DevHubPortFree {}
        Mock Assert-DotNet {}
        Mock Build-DevHub { $script:steps.Add('build') }
        Mock Wait-Api { $script:steps.Add("wait $api") }
        Mock Test-Api { $script:answering }
        Mock Read-Host { throw 'asked' }
    }

    Context 'an install that uses DevHub and has none' {
        It 'gets the installer''s own step when a vault switched it on, with the address of this PC''s DevHub' -ForEach @(
            @{ Row = 'url=http://host.docker.internal:47811' }
            @{ Row = 'url=' }
            @{ Row = 'url=http://localhost:47811/' }
        ) {
            Use-TestEnv "COMPOSE_PROFILES=management,flow`nDEVHUB_STORE=$(New-TestStore)`n"
            $script:vaultRows = @('url=http://example.com:1', $Row)

            Invoke-TestUpdate

            $steps | Should -Be @('stop processes', 'build', 'register', 'start', 'wait http://127.0.0.1:47811')
            Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
            Read-TestValue 'DEVHUB_URL' | Should -Be 'http://host.docker.internal:47811'
            $warnings.Count | Should -Be 0
        }

        It 'keeps the store''s secrets and its token, and writes that token to .env' {
            $store = New-TestStore
            Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$store`n"
            Set-Content -LiteralPath (Join-Path $store 'values.dev.json') -Value '{"dev-hub-token":"kept","db-password":"secret"}'
            $script:vaultRows = @('url=')

            Invoke-TestUpdate

            Read-TestValue 'DEVHUB_TOKEN' | Should -Be 'kept'
            (Get-Content -Raw (Join-Path $store 'values.dev.json')) | Should -BeLike '*"db-password":"secret"*'
        }

        It 'creates a store in the default folder without asking when there is none, and makes a token' {
            Use-TestEnv "COMPOSE_PROFILES=management`n"
            $script:vaultRows = @('url=')

            Invoke-TestUpdate

            $store = Read-TestValue 'DEVHUB_STORE'
            $store | Should -Be (Get-DefaultDevSecretsStore $script:RepoRoot '' $HOME)
            Test-Path (Join-Path $store 'values.dev.json') | Should -BeTrue
            Read-TestValue 'DEVHUB_TOKEN' | Should -Match '^[0-9a-f]{64}$'
            Should -Invoke Read-Host -Times 0 -Exactly
        }
    }

    Context 'an install that never used DevHub' {
        It 'gets nothing: no step, no warning, .env as it was' -ForEach @(
            @{ Case = 'no vault has it on'; Rows = @() }
            @{ Case = 'a vault uses a DevHub elsewhere'; Rows = @('url=http://devhub.example.com:47811') }
            @{ Case = 'a vault uses another port'; Rows = @('url=http://host.docker.internal:9999') }
        ) {
            $text = "COMPOSE_PROFILES=management`nDEVHUB_URL=http://host.docker.internal:47811`nDEVHUB_TOKEN=by-hand`n"
            Use-TestEnv $text
            $script:vaultRows = $Rows

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 0
            Get-Content -Raw $script:EnvFile | Should -Be $text
        }

        It 'gets nothing when the database can''t be read' {
            Use-TestEnv "COMPOSE_PROFILES=management`n"
            Mock Invoke-DatabaseQuery { throw 'no database' }

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 0
        }
    }

    Context 'an install with DevHub already running' {
        It 'is left alone when a vault chose it and nobody installed it' {
            $text = "COMPOSE_PROFILES=management`n"
            Use-TestEnv $text
            $script:vaultRows = @('url=')
            $script:processes = @('DevHub')
            $script:answering = $true

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 0
            Get-Content -Raw $script:EnvFile | Should -Be $text
        }

        It 'is left alone when it runs this checkout''s build from this checkout''s task' {
            $store = New-TestStore
            Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$store`n"
            $script:vaultRows = @('url=')
            Install-DevHub $script:EnvFile $store $false $false
            $script:steps.Clear()
            $installed = Get-Content -Raw $script:EnvFile

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 0
            Get-Content -Raw $script:EnvFile | Should -Be $installed
        }

        It 'is rebuilt and restarted when it was installed from another build' -ForEach @(
            @{ Why = 'an older build'; Build = 'older'; TaskFolder = '' }
            @{ Why = 'another checkout''s task'; Build = ''; TaskFolder = 'D:/elsewhere/DevHub' }
        ) {
            $store = New-TestStore
            Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$store`n"
            Install-DevHub $script:EnvFile $store $false $false
            $script:steps.Clear()

            if ($Build) {
                Save-DevHubReference $script:EnvFile ([ordered]@{ DEVHUB_BUILD = $Build })
            }

            if ($TaskFolder) {
                $script:task = [pscustomobject]@{ Actions = @([pscustomobject]@{ Execute = 'conhost.exe'; Arguments = "--headless pwsh.exe -File `"$TaskFolder/Start-DevHub.ps1`"" }) }
            }

            Invoke-TestUpdate

            $steps | Should -Be @('stop stacks', 'stop task', 'stop processes', 'build', 'register', 'start', 'wait http://127.0.0.1:47811')
            Read-TestValue 'DEVHUB_BUILD' | Should -Be (Get-DevHubBuildStamp (Split-Path -Parent (Get-DevHubStartScript)))
            Should -Invoke Read-Host -Times 0 -Exactly
        }

        It 'is not restarted while it runs stacks, says so once, and keeps .env' {
            $store = New-TestStore
            Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$store`n"
            Install-DevHub $script:EnvFile $store $false $false
            Save-DevHubReference $script:EnvFile ([ordered]@{ DEVHUB_BUILD = 'older' })
            $script:steps.Clear()
            $before = Get-Content -Raw $script:EnvFile
            Mock Get-DevHubRunningProjects { @('stack-a') }

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 1
            Get-Content -Raw $script:EnvFile | Should -Be $before
            Should -Invoke Read-Host -Times 0 -Exactly
        }

        It 'is left alone while a DevHub from another folder answers on its port' {
            Use-TestEnv "COMPOSE_PROFILES=management`n"
            $script:vaultRows = @('url=')
            $script:answering = $true

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
        }
    }

    Context 'an installed DevHub that is not running' {
        It 'is started again, from its task and its store' -ForEach @(
            @{ Why = 'the marker in .env'; Marker = "DEVHUB_INSTALLED=true`n"; Task = $false }
            @{ Why = 'the logon task'; Marker = ''; Task = $true }
        ) {
            Use-TestEnv "COMPOSE_PROFILES=management`n${Marker}DEVHUB_STORE=$(New-TestStore)`n"

            if ($Task) {
                $script:task = [pscustomobject]@{ Actions = @([pscustomobject]@{ Execute = 'conhost.exe'; Arguments = "--headless pwsh.exe -File `"$(Get-DevHubStartScript)`"" }) }
            }

            Invoke-TestUpdate

            $steps | Should -Contain 'build'
            $steps | Should -Contain 'start'
            Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
            $warnings.Count | Should -Be 0
        }

        It 'does not ask about a store inside the repos folder, which its install already confirmed' {
            $repos = New-TestFolder
            Initialize-DevSecretsStore "$repos/dev-secrets"
            Use-TestEnv "COMPOSE_PROFILES=management`nREPOS_ROOT=$repos`nDEVHUB_INSTALLED=true`nDEVHUB_STORE=$repos/dev-secrets`n"

            Invoke-TestUpdate

            $steps | Should -Contain 'start'
            Should -Invoke Read-Host -Times 0 -Exactly
        }
    }

    Context 'a DevHub that can''t be installed' {
        It 'gives one warning with the reason and the command, and the deployment goes on' {
            Use-TestEnv "COMPOSE_PROFILES=flow,management`nINSTALL_CHOICES_OFFERED=management`nDEVHUB_STORE=$(New-TestStore)`n"
            $script:vaultRows = @('url=')
            Mock Build-DevHub { throw 'DevHub build failed' }

            { Invoke-TestUpdate } | Should -Not -Throw

            $warnings.Count | Should -Be 1
            $warnings[0] | Should -Be "DevHub couldn't be installed: DevHub build failed; run pwsh scripts/install.ps1 -Apps management,flow,devhub"
            Read-TestValue 'DEVHUB_INSTALLED' | Should -BeNullOrEmpty
        }

        It 'names an old DevSecrets folder that is still there, and deletes nothing' {
            $old = Join-Path $script:RepoRoot 'DevSecrets'
            New-Item -ItemType Directory -Force -Path $old | Out-Null
            Set-Content -LiteralPath (Join-Path $old 'Start-DevHub.ps1') -Value ''
            Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$(New-TestStore)`n"
            $script:vaultRows = @('url=')
            Mock Assert-DevHubPortFree { throw 'Something else listens on port 47811.' }

            Invoke-TestUpdate

            $warnings[0] | Should -BeLike "DevHub couldn't be installed: Something else listens on port 47811; run pwsh scripts/install.ps1*"
            $warnings[0] | Should -BeLike "*The old folder $(ConvertTo-HostPath $old) is still there*"
            Test-Path (Join-Path $old 'Start-DevHub.ps1') | Should -BeTrue
        }

        It 'refuses, without asking, a new store inside the repos folder and says how to allow it' {
            $repos = New-TestFolder
            Use-TestEnv "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=management`nREPOS_ROOT=$repos`nDEVHUB_STORE=$repos/dev-secrets`n"
            Initialize-DevSecretsStore "$repos/dev-secrets"
            $script:vaultRows = @('url=')

            Invoke-TestUpdate

            $steps.Count | Should -Be 0
            $warnings.Count | Should -Be 2
            $warnings[1] | Should -BeLike "DevHub couldn't be installed:*-AllowStoreInReposRoot*run pwsh scripts/install.ps1 -Apps management,devhub"
            Should -Invoke Read-Host -Times 0 -Exactly
        }
    }
}

Describe 'DevHub in deploy-web.ps1' {
    BeforeEach {
        # The deployment runs in the PowerLoom folder, inside the repository.
        Push-Location (Join-Path $PSScriptRoot '..' '..')
        $script:BuildOnly = $false
        $script:ComposeArgs = @()
        Mock Update-DevHubInstallation {}
    }

    AfterEach {
        Pop-Location
    }

    It 'is looked at on the live stack, with its .env and this repository' {
        Invoke-DevHubUpdate

        Should -Invoke Update-DevHubInstallation -Times 1 -Exactly -ParameterFilter {
            $EnvFile -eq (Join-Path (Get-Location) '.env') -and (Test-Path -LiteralPath (Join-Path $RepoRoot 'DevHub' 'Start-DevHub.ps1'))
        }
    }

    It 'is not looked at by a build alone, which recreates nothing' {
        $script:BuildOnly = $true

        Invoke-DevHubUpdate

        Should -Invoke Update-DevHubInstallation -Times 0 -Exactly
    }

    It 'is not touched by the deployment of another stack' {
        $script:ComposeArgs = @('-p', 'powerloom-flowdev')

        Invoke-DevHubUpdate

        Should -Invoke Update-DevHubInstallation -Times 0 -Exactly
    }

    It 'runs before the containers are recreated, which read DEVHUB_URL and DEVHUB_TOKEN from .env' {
        $text = (Get-Content -Raw (Join-Path $PSScriptRoot '..' 'deploy-web.ps1')).Replace("`r`n", "`n")

        $text.IndexOf("    Invoke-DevHubUpdate`n    Invoke-PowerLoomDeployment") | Should -BeGreaterThan 0
    }
}

Describe 'DevHub ticked in the update popup' {
    BeforeEach {
        $script:RepoRoot = "$(New-TestFolder)/AgentTools"
        $script:steps = [Collections.Generic.List[string]]::new()
        $script:task = $null
        $script:processes = @()
        $script:answering = $false
        $script:running = @()
        $script:userVariable = $null
        $env:DEV_SECRETS_VALUES_DIR = $null
        Mock Write-Host {}
        Mock Write-Warning {}
        # Nothing here may touch this PC's Task Scheduler, processes, ports, folder access or user variables.
        Mock Set-StoreAccess {}
        Mock Get-UserStoreVariable { $script:userVariable }
        Mock Set-UserStoreVariable { $script:userVariable = $Store }
        Mock Get-ScheduledTask { $script:task }
        Mock Register-ScheduledTask { $script:steps.Add('register'); $script:task = [pscustomobject]@{ Actions = @($Action) } }
        Mock Start-ScheduledTask { $script:steps.Add('start'); $script:processes = @('DevHub'); $script:answering = $true }
        Mock Stop-ScheduledTask { $script:steps.Add('stop task') }
        Mock Unregister-ScheduledTask { $script:steps.Add('unregister') }
        Mock Get-DevHubProcesses { $script:processes }
        Mock Get-DevHubRunningProjects { $script:running }
        Mock Stop-DevHubProcesses { $script:steps.Add('stop processes') }
        Mock Stop-DevHubStacks { $script:steps.Add('stop stacks') }
        Mock Assert-DevHubPortFree {}
        Mock Assert-DotNet {}
        Mock Build-DevHub { $script:steps.Add('build') }
        Mock Wait-Api { $script:steps.Add("wait $api") }
        Mock Test-Api { $script:answering }
        # An update has nobody to answer: any question hangs or throws, so any question fails the test.
        Mock Read-Host { throw 'asked' }
    }

    It 'installs DevHub into the store that is already known, without asking anything' {
        Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$(New-TestStore)`n"

        $notice = Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot

        $notice | Should -BeNullOrEmpty
        $steps | Should -Be @('stop processes', 'build', 'register', 'start', 'wait http://127.0.0.1:47811')
        Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
        Should -Invoke Read-Host -Times 0 -Exactly
    }

    It 'creates the default store outside the repos folder when none is set, without asking' {
        $repos = New-TestFolder
        $script:RepoRoot = "$(New-TestFolder)/work/AgentTools"
        Use-TestEnv "COMPOSE_PROFILES=management`nREPOS_ROOT=$repos`n"
        $default = Get-DefaultDevSecretsStore $script:RepoRoot $repos $HOME

        $notice = Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot

        $notice | Should -BeNullOrEmpty
        Test-PathInside $default $repos | Should -BeFalse
        Test-DevSecretsStore $default | Should -BeTrue
        Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
        Should -Invoke Read-Host -Times 0 -Exactly
    }

    It 'refuses, without asking, a store inside the repos folder' {
        $repos = New-TestFolder
        Use-TestEnv "COMPOSE_PROFILES=management`nREPOS_ROOT=$repos`nDEVHUB_STORE=$repos/dev-secrets`n"
        Initialize-DevSecretsStore "$repos/dev-secrets"

        $notice = Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot

        $notice | Should -BeLike "DevHub couldn't be installed:*-AllowStoreInReposRoot*"
        $steps.Count | Should -Be 0
        Should -Invoke Read-Host -Times 0 -Exactly
    }

    It 'reports a failed install as a sentence and does not throw' {
        Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$(New-TestStore)`n"
        Mock Build-DevHub { throw 'DevHub build failed' }

        { Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot } | Should -Not -Throw
        (Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot) | Should -BeLike "DevHub couldn't be installed: DevHub build failed*"
    }

    It 'leaves a running DevHub with stacks alone instead of asking to restart it, and says so' {
        Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$(New-TestStore)`nDEVHUB_TOKEN=stale`n"
        $script:processes = @('DevHub')
        $script:answering = $true
        $script:running = @('stack-a')

        $notice = Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot

        $notice | Should -BeLike "DevHub wasn't installed: it has running stacks that a restart would stop*"
        $steps | Should -Not -Contain 'stop processes'
        Read-TestValue 'DEVHUB_INSTALLED' | Should -BeNullOrEmpty
        Should -Invoke Read-Host -Times 0 -Exactly
    }

    It 'restarts a running DevHub that has no stacks, as the installer does' {
        Use-TestEnv "COMPOSE_PROFILES=management`nDEVHUB_STORE=$(New-TestStore)`n"
        $script:processes = @('DevHub')
        $script:answering = $true

        (Install-DevHubWhenChosen $script:EnvFile $script:RepoRoot) | Should -BeNullOrEmpty

        $steps | Should -Contain 'build'
        Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
    }
}
