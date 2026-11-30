BeforeAll {
    # No real store may be seen by a test; the user variable is only ever read and written through mocks.
    $script:savedValuesDir = $env:DEV_SECRETS_VALUES_DIR
    $env:DEV_SECRETS_VALUES_DIR = $null
    $script:userVariableBefore = [Environment]::GetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', 'User')

    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Host.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.DevHub.ps1')
    . (Join-Path $PSScriptRoot '..' 'Install.NextSteps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Install.Existing.ps1')

    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'install.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    $script:ExampleText = Get-Content -Raw (Join-Path $PSScriptRoot '..' '..' '.env.example')

    function New-TestFolder {
        return ConvertTo-HostPath (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
    }

    function New-TestEnvFile([string]$Text) {
        $file = "$(New-TestFolder).env"
        Set-Content -Path $file -Value $Text -NoNewline

        return $file
    }

    function Invoke-DevHubChoice([string[]]$Names, [string]$Store = '', [bool]$InReposRootAllowed = $false, [bool]$RestartAllowed = $false) {
        Set-DevHubInstallation -Names $Names -EnvFile $script:EnvFile -RequestedStore $Store -RepoRoot 'D:/Code/AgentTools' -StoreInReposRootAllowed $InReposRootAllowed -RestartAllowed $RestartAllowed
    }

    function Read-TestValue([string]$Key) {
        return Get-EnvLineValue (Get-Content -Raw $script:EnvFile) $Key
    }
}

AfterAll {
    $env:DEV_SECRETS_VALUES_DIR = $script:savedValuesDir

    if ([Environment]::GetEnvironmentVariable('DEV_SECRETS_VALUES_DIR', 'User') -ne $script:userVariableBefore) {
        throw 'A test changed the user''s DEV_SECRETS_VALUES_DIR.'
    }
}

Describe 'DevHub as a choice' {
    It 'is accepted by -Apps and needs an app beside it' {
        (Resolve-AppNames @('DevHub', 'flow')).Names | Should -Be @('flow', 'devhub')
        (Resolve-AppNames @('devhub')).Problem | Should -BeLike 'Choose at least one app*'
    }

    It 'is number 9 of the checklist' {
        (Resolve-ChecklistAnswer '2,9' @()).Names | Should -Be @('flow', 'devhub')
    }

    It 'is not a compose profile' {
        $script:EnvFile = New-TestEnvFile $ExampleText

        Save-AppChoice @('flow', 'devhub')

        Read-TestValue 'COMPOSE_PROFILES' | Should -Be 'flow'
    }

    It 'is not installed by a new .env' {
        Get-InstalledChoices $ExampleText | Should -Not -Contain 'devhub'
    }

    It 'stays marked on a rerun while .env says the installer installed it' {
        $text = "COMPOSE_PROFILES=flow`nINSTALL_CHOICES_OFFERED=flow`nDEVHUB_INSTALLED=true`n"

        $installed = Get-InstalledChoices $text

        $installed | Should -Be @('flow', 'devhub')
        (Resolve-ChecklistAnswer '' $installed).Names | Should -Be @('flow', 'devhub')
    }

    It 'is not installed by an address written by hand, a kept store or a profile of that name' -ForEach @(
        @{ Text = "COMPOSE_PROFILES=flow`nINSTALL_CHOICES_OFFERED=flow`nDEVHUB_URL=http://host.docker.internal:47811`nDEVHUB_TOKEN=mine`n" }
        @{ Text = "COMPOSE_PROFILES=flow`nINSTALL_CHOICES_OFFERED=flow`nDEVHUB_STORE=E:/store`nDEVHUB_INSTALLED=`n" }
        @{ Text = "COMPOSE_PROFILES=flow,devhub`nINSTALL_CHOICES_OFFERED=flow`n" }
    ) {
        Get-InstalledChoices $Text | Should -Be @('flow')
    }

    It 'says where to add a project in the next steps' {
        $script:EnvFile = New-TestEnvFile "COMPOSE_PROFILES=config`nDEVHUB_INSTALLED=true`nDEVHUB_URL=http://host.docker.internal:47811`nDEVHUB_STORE=E:/store`n"
        $script:said = [Collections.Generic.List[string]]::new()
        Mock Write-Host { $script:said.Add([string]$Object) }

        Show-NextSteps

        ($said -join "`n") | Should -BeLike '*DevHub: http://127.0.0.1:47811*E:/store/projects/<key>/manifest.json*'
    }
}

Describe 'The default folder of a new store' {
    It 'is beside the repository''s parent folder when that is outside the repos folder' {
        Get-DefaultDevSecretsStore 'D:/Work/Code/AgentTools' 'D:/Work/Code' 'C:/Users/me' | Should -Be 'D:/Work/dev-secrets'
    }

    It 'is in the user profile when beside would be on a drive root' {
        Get-DefaultDevSecretsStore 'D:/Projects/AgentTools' 'D:/Projects' 'C:\Users\me' | Should -Be 'C:/Users/me/.powerloom/dev-secrets'
    }

    It 'is in the user profile when the repository sits directly on a drive' {
        Get-DefaultDevSecretsStore 'D:/AgentTools' '' 'C:/Users/me' | Should -Be 'C:/Users/me/.powerloom/dev-secrets'
    }

    It 'is in the user profile when beside would be inside the repos folder' {
        Get-DefaultDevSecretsStore 'D:/Work/Code/AgentTools' 'D:/work' 'C:/Users/me' | Should -Be 'C:/Users/me/.powerloom/dev-secrets'
    }
}

Describe 'A store inside the repos folder' {
    It 'is seen whatever the slashes, trailing slash or case' -ForEach @(
        @{ Store = 'D:/Projects/dev-secrets'; Root = 'D:\Projects\' }
        @{ Store = 'd:\projects\Dev-Secrets\'; Root = 'D:/Projects' }
        @{ Store = 'D:/Projects/team/../dev-secrets'; Root = 'D:/Projects/' }
        @{ Store = 'D:/Projects'; Root = 'd:/projects' }
    ) {
        Test-PathInside $Store $Root | Should -BeTrue
    }

    It 'is not a folder beside it, nor any folder while there is no repos folder' -ForEach @(
        @{ Store = 'D:/Work-other/dev-secrets'; Root = 'D:/Work' }
        @{ Store = 'D:/Work/dev-secrets'; Root = '' }
    ) {
        Test-PathInside $Store $Root | Should -BeFalse
    }

    It 'takes a relative REPOS_ROOT from the folder of .env, as compose does' {
        $file = New-TestEnvFile "REPOS_ROOT=./repos`n"

        Get-ReposRootFolder $file | Should -Be "$(ConvertTo-HostPath (Split-Path -Parent $file))/repos"
    }

    Context 'asked about' {
        BeforeEach {
            $script:warnings = [Collections.Generic.List[string]]::new()
            Mock Write-Warning { $script:warnings.Add($Message) }
            Mock Read-Host { 'yes' }
        }

        It 'needs a typed yes, saying why and what is better' {
            Assert-StoreOutsideReposRoot 'D:/Projects/dev-secrets' 'D:/Projects' $false

            Should -Invoke Read-Host -Times 1 -Exactly
            "$warnings" | Should -BeLike '*containers mount*agents can read*Moving the store outside*recommended*'
        }

        It 'is refused by any other answer' -ForEach @(@{ Answer = '' }, @{ Answer = 'y' }, @{ Answer = 'no' }) {
            Mock Read-Host { $Answer }

            { Assert-StoreOutsideReposRoot 'D:/Projects/dev-secrets' 'D:/Projects' $false } | Should -Throw '*move the store*-AllowStoreInReposRoot*'
        }

        It 'is refused where the shell cannot ask' {
            Mock Read-Host { throw 'PowerShell is in NonInteractive mode.' }

            { Assert-StoreOutsideReposRoot 'D:/Projects/dev-secrets' 'D:/Projects' $false } | Should -Throw '*-AllowStoreInReposRoot*'
        }

        It 'is allowed by -AllowStoreInReposRoot without a question, still with the warning' {
            Assert-StoreOutsideReposRoot 'D:/Projects/dev-secrets' 'D:/Projects' $true

            Should -Invoke Read-Host -Times 0
            $warnings.Count | Should -Be 1
        }

        It 'says nothing about a store outside it' {
            Assert-StoreOutsideReposRoot 'C:/Users/me/.powerloom/dev-secrets' 'D:/Projects' $false

            Should -Invoke Read-Host -Times 0
            $warnings.Count | Should -Be 0
        }
    }
}

Describe 'Choosing the store' {
    BeforeEach {
        $script:configured = New-TestFolder
        $script:saved = New-TestFolder
        $script:default = New-TestFolder
        $script:known = @($configured, $saved, $default)
        Mock Read-Host { '' }
        Mock Get-UserStoreVariable { $null }
        Mock Set-StoreAccess {}
    }

    It 'takes -DevSecretsStore, existing or not, without asking' {
        $requested = New-TestFolder
        Initialize-DevSecretsStore $default 6>$null

        Resolve-DevSecretsStore $requested $known $default | Should -Be $requested
        Should -Invoke Read-Host -Times 0
    }

    It 'uses the first known folder that holds a store, without asking' {
        Initialize-DevSecretsStore $default 6>$null
        Resolve-DevSecretsStore '' $known $default | Should -Be $default

        Initialize-DevSecretsStore $saved 6>$null
        Resolve-DevSecretsStore '' $known $default | Should -Be $saved

        Initialize-DevSecretsStore $configured 6>$null
        Resolve-DevSecretsStore '' $known $default | Should -Be $configured
        Should -Invoke Read-Host -Times 0
    }

    It 'looks at the configured variable, the last run''s store, beside the repository and the new default' {
        $script:EnvFile = New-TestEnvFile "REPOS_ROOT=D:/Code`nDEVHUB_STORE=$saved`n"
        $script:userStore = New-TestFolder
        Mock Get-UserStoreVariable { $script:userStore }
        Mock Resolve-DevSecretsStore { $script:asked = $Known; $default }
        $env:DEV_SECRETS_VALUES_DIR = $configured

        try {
            Select-DevSecretsStore $EnvFile '' 'D:/Work/Code/AgentTools' $false
        }
        finally {
            $env:DEV_SECRETS_VALUES_DIR = $null
        }

        $asked | Should -Be @($configured, $userStore, $saved, 'D:/Work/Code/dev-secrets', 'D:/Work/dev-secrets')
    }

    It 'takes a store beside the repository from before it had to be configured, once that is confirmed' {
        $repos = New-TestFolder
        Initialize-DevSecretsStore "$repos/dev-secrets" 6>$null
        $script:EnvFile = New-TestEnvFile "REPOS_ROOT=$repos`n"
        Mock Write-Warning {}
        Mock Read-Host { 'yes' }

        Select-DevSecretsStore $EnvFile '' "$repos/AgentTools" $false | Should -Be "$repos/dev-secrets"
        Should -Invoke Read-Host -Times 1 -Exactly
    }

    It 'asks for the folder of a new store, showing the default that Enter takes' {
        Resolve-DevSecretsStore '' $known $default | Should -Be $default
        Should -Invoke Read-Host -Times 1 -Exactly -ParameterFilter { $Prompt -like "*$default*" }
    }

    It 'takes the folder the user types' {
        $typed = New-TestFolder
        Mock Read-Host { "  $typed " }

        Resolve-DevSecretsStore '' $known $default | Should -Be $typed
    }
}

Describe 'A dev-secrets store' {
    BeforeEach {
        $script:store = New-TestFolder
        Mock Write-Host {}
        Mock Write-Warning {}
        Mock Set-StoreAccess {}
    }

    It 'is created empty: the values files and a projects folder' {
        Initialize-DevSecretsStore $store

        Test-Path (Join-Path $store 'projects') -PathType Container | Should -BeTrue
        @(Get-ChildItem (Join-Path $store 'projects')).Count | Should -Be 0
        (Read-JsonFile (Join-Path $store 'values.dev.json')).Count | Should -Be 0
        (Read-JsonFile (Join-Path $store 'values.local.json'))['$extends'] | Should -Be 'dev'
    }

    It 'is closed to other users before anything is written in it' {
        Mock Set-StoreAccess { $script:inside = @(Get-ChildItem -LiteralPath $Store -Force).Count }

        Initialize-DevSecretsStore $store

        Should -Invoke Set-StoreAccess -Times 1 -Exactly -ParameterFilter { $Store -eq $script:store }
        $inside | Should -Be 0
    }

    It 'grants this user, SYSTEM and Administrators only, with nothing inherited' {
        $arguments = Get-StoreAccessArguments 'C:/Users/me/dev secrets' 'S-1-5-21-1-2-3-1001'

        $arguments | Should -Be @('C:\Users\me\dev secrets', '/inheritance:r', '/grant:r', '*S-1-5-21-1-2-3-1001:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F')
    }

    It 'is used as is when it exists, access included' {
        New-Item -ItemType Directory -Force -Path $store | Out-Null
        $values = Join-Path $store 'values.dev.json'
        Set-Content -LiteralPath $values -Value '{"b":"2","a":"1"}'
        $before = Get-Content -Raw $values

        Initialize-DevSecretsStore $store

        Get-Content -Raw $values | Should -BeExactly $before
        @(Get-ChildItem $store).Name | Should -Be @('values.dev.json')
        Should -Invoke Set-StoreAccess -Times 0
    }

    It 'keeps the files and the access of a folder that already holds something, and says so' {
        New-Item -ItemType Directory -Force -Path $store | Out-Null
        Set-Content -LiteralPath (Join-Path $store 'values.local.json') -Value '{"mine":"kept"}'

        Initialize-DevSecretsStore $store

        (Read-JsonFile (Join-Path $store 'values.local.json'))['mine'] | Should -Be 'kept'
        Should -Invoke Set-StoreAccess -Times 0
        Should -Invoke Write-Warning -Times 1 -Exactly -ParameterFilter { $Message -like '*access is unchanged*' }
    }

    It 'gets a token once, never printed, which DevHub''s start then reads' {
        Initialize-DevSecretsStore $store
        $script:said = [Collections.Generic.List[string]]::new()
        Mock Write-Host { $script:said.Add([string]$Object) }

        $first = Get-HubToken $store
        $file = Get-Content -Raw (Join-Path $store 'values.dev.json')
        $second = Get-HubToken $store

        $first | Should -Match '^[0-9a-f]{64}$'
        $second | Should -Be $first
        Get-Content -Raw (Join-Path $store 'values.dev.json') | Should -BeExactly $file
        ($said -join "`n") | Should -Not -BeLike "*$first*"
    }

    It 'keeps the token and the values an existing store has' {
        New-Item -ItemType Directory -Force -Path $store | Out-Null
        Set-Content -LiteralPath (Join-Path $store 'values.dev.json') -Value '{"dev-hub-token":"mine","z":"1"}'

        Get-HubToken $store | Should -Be 'mine'
        (Read-JsonFile (Join-Path $store 'values.dev.json'))['z'] | Should -Be '1'
    }

    It 'is read by Start-DevHub.ps1 through the same token function' {
        $start = Get-Content -Raw (Get-DevHubStartScript)

        $start | Should -BeLike '*DevHub.Host.ps1*Get-HubToken $store*'
        $start | Should -Not -BeLike '*RandomNumberGenerator*'
    }
}

Describe 'The access of a new store on this PC' {
    It 'is this user, SYSTEM and Administrators, also for the files in it' {
        $store = New-TestFolder

        Initialize-DevSecretsStore $store 6>$null

        $access = (Get-Acl -LiteralPath (Join-Path $store 'values.dev.json')).Access
        $sids = @($access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } | Sort-Object)
        $expected = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544') | Sort-Object
        $sids | Should -Be $expected
        (Get-Acl -LiteralPath $store).AreAccessRulesProtected | Should -BeTrue
    }
}

Describe 'The logon task' {
    BeforeEach {
        $script:startScript = 'D:\Code\AgentTools\DevHub\Start-DevHub.ps1'
        $script:plan = New-DevHubTaskPlan 'C:/Users/my name/store' $startScript 'PC\me'
    }

    It 'starts pwsh by name on the store, without a window, logging' {
        $plan.TaskName | Should -Be 'PowerLoom DevHub'
        $plan.User | Should -Be 'PC\me'
        $plan.Execute | Should -Be 'conhost.exe'
        $plan.Argument | Should -BeExactly "--headless pwsh.exe -NoProfile -NonInteractive -File `"$startScript`" -Store `"C:/Users/my name/store`" -Log"
        $plan.Log | Should -Be (Join-Path 'C:/Users/my name/store' 'stack' 'service' 'devhub.log')
    }

    It 'is registered for that user at logon, with no time limit and restarts on failure' {
        Mock Register-ScheduledTask {}

        Register-DevHubTask $plan

        Should -Invoke Register-ScheduledTask -Times 1 -Exactly -ParameterFilter {
            $TaskName -eq 'PowerLoom DevHub' -and $Force -and
            $Action[0].Execute -eq 'conhost.exe' -and $Action[0].Arguments -eq $plan.Argument -and
            $Trigger[0].UserId -eq 'PC\me' -and $Trigger[0].CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' -and
            $Principal.UserId -eq 'PC\me' -and $Principal.RunLevel -eq 'Limited' -and
            $Settings.ExecutionTimeLimit -eq 'PT0S' -and $Settings.RestartCount -eq 3 -and $Settings.RestartInterval -eq 'PT1M'
        }
    }

    It 'warns before taking over a task that starts another checkout''s DevHub' {
        Mock Get-ScheduledTask { [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = '--headless pwsh.exe -File "E:\Other\DevHub\Start-DevHub.ps1" -Log' }) } }
        Mock Write-Warning {}

        Show-OtherDevHubTaskWarning $startScript

        Should -Invoke Write-Warning -Times 1 -Exactly -ParameterFilter { $Message -like '*E:\Other\DevHub\Start-DevHub.ps1*' }
    }

    It 'says nothing about its own task, or without one' -ForEach @(@{ Arguments = '--headless pwsh.exe -File "d:\code\agenttools\DevHub\Start-DevHub.ps1" -Log' }, @{ Arguments = $null }) {
        Mock Get-ScheduledTask { if ($Arguments) { [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = $Arguments }) } } }
        Mock Write-Warning {}

        Show-OtherDevHubTaskWarning $startScript

        Should -Invoke Write-Warning -Times 0
    }
}

Describe 'What DevHub was built from' {
    BeforeEach {
        $script:tool = New-TestFolder
        New-Item -ItemType Directory -Force -Path "$tool/DevHub/bin", "$tool/DevHub/obj" | Out-Null
        Set-Content -LiteralPath "$tool/DevHub/Program.cs" -Value 'one'
        Set-Content -LiteralPath "$tool/Start-DevHub.ps1" -Value 'start'
        $script:before = Get-DevHubBuildStamp $tool
    }

    It 'is the same while nothing it is started from changes' {
        Set-Content -LiteralPath "$tool/DevHub/bin/DevHub.dll" -Value 'built'
        Set-Content -LiteralPath "$tool/DevHub/obj/cache" -Value 'cache'
        Set-Content -LiteralPath "$tool/README.md" -Value 'words'

        Get-DevHubBuildStamp $tool | Should -Be $before
    }

    It 'changes with a source or a start script' -ForEach @(@{ File = 'DevHub/Program.cs' }, @{ File = 'DevHub/New.cs' }, @{ File = 'Start-DevHub.ps1' }, @{ File = 'Directory.Packages.props' }) {
        Set-Content -LiteralPath "$tool/$File" -Value 'two'

        Get-DevHubBuildStamp $tool | Should -Not -Be $before
    }
}

Describe 'Installing and removing DevHub' {
    BeforeEach {
        $script:store = New-TestFolder
        $script:EnvFile = New-TestEnvFile $ExampleText
        $script:steps = [Collections.Generic.List[string]]::new()
        $script:task = $null
        $script:running = @()
        $script:processes = @()
        $script:userVariable = $null
        Mock Write-Host {}
        Mock Write-Warning {}
        # Nothing here may touch this PC's Task Scheduler, processes, ports, folder access or user variables.
        Mock Set-StoreAccess {}
        Mock Get-UserStoreVariable { $script:userVariable }
        Mock Set-UserStoreVariable { $script:userVariable = $Store }
        Mock Get-ScheduledTask { $script:task }
        Mock Register-ScheduledTask { $script:steps.Add('register'); $script:task = [pscustomobject]@{ Actions = @($Action) } }
        Mock Start-ScheduledTask { $script:steps.Add('start'); $script:processes = @('DevHub') }
        Mock Stop-ScheduledTask { $script:steps.Add('stop task') }
        Mock Unregister-ScheduledTask { $script:steps.Add('unregister'); $script:task = $null }
        Mock Get-DevHubProcesses { $script:processes }
        Mock Get-DevHubRunningProjects { $script:running }
        Mock Stop-DevHubProcesses { $script:steps.Add('stop processes'); $script:processes = @() }
        Mock Stop-DevHubStacks { $script:steps.Add('stop stacks') }
        Mock Assert-DevHubPortFree { $script:steps.Add('port free') }
        Mock Assert-DotNet {}
        Mock Build-DevHub { $script:steps.Add('build') }
        Mock Wait-Api { $script:steps.Add("wait $api") }
        Mock Test-Api { $true }
        Mock Read-Host { throw 'asked' }
    }

    It 'stops, builds, registers, starts and writes PowerLoom''s default' {
        Invoke-DevHubChoice @('flow', 'devhub') $store

        $steps | Should -Be @('stop processes', 'port free', 'build', 'register', 'start', 'wait http://127.0.0.1:47811')
        Read-TestValue 'DEVHUB_URL' | Should -Be 'http://host.docker.internal:47811'
        Read-TestValue 'DEVHUB_TOKEN' | Should -Be (Get-HubToken $store)
        Read-TestValue 'DEVHUB_STORE' | Should -Be $store
        Read-TestValue 'DEVHUB_BUILD' | Should -Match '^[0-9a-f]{64}$'
        Read-TestValue 'DEVHUB_INSTALLED' | Should -Be 'true'
        $userVariable | Should -Be $store
        $env:DEV_SECRETS_VALUES_DIR | Should -Be $store
    }

    It 'sets the variable to a store that exists, leaving the store as it is' {
        New-Item -ItemType Directory -Force -Path $store | Out-Null
        $values = Join-Path $store 'values.dev.json'
        Set-Content -LiteralPath $values -Value '{"dev-hub-token":"mine"}'
        $before = Get-Content -Raw $values

        Invoke-DevHubChoice @('flow', 'devhub') $store

        $userVariable | Should -Be $store
        Get-Content -Raw $values | Should -BeExactly $before
        Read-TestValue 'DEVHUB_TOKEN' | Should -Be 'mine'
    }

    It 'leaves an unchanged, running DevHub alone, even with stacks running' {
        Invoke-DevHubChoice @('flow', 'devhub') $store
        $first = Get-Content -Raw $EnvFile
        $steps.Clear()
        $script:running = @('shop')

        Invoke-DevHubChoice @('flow', 'devhub')

        $steps.Count | Should -Be 0
        Get-Content -Raw $EnvFile | Should -BeExactly $first
    }

    It 'restarts it when something it is started from changed: <Change>' -ForEach @(
        @{ Change = 'build' }
        @{ Change = 'token' }
        @{ Change = 'task' }
        @{ Change = 'not running' }
        @{ Change = 'not answering' }
        @{ Change = 'store' }
    ) {
        Invoke-DevHubChoice @('flow', 'devhub') $store
        $steps.Clear()
        $next = ''

        switch ($Change) {
            'build' { Set-Content -Path $EnvFile -Value (Set-EnvLine (Get-Content -Raw $EnvFile) 'DEVHUB_BUILD' 'older') -NoNewline }
            'token' { Set-Content -LiteralPath (Join-Path $store 'values.dev.json') -Value '{"dev-hub-token":"changed"}' }
            'task' { $script:task = [pscustomobject]@{ Actions = @([pscustomobject]@{ Execute = 'pwsh.exe'; Arguments = '' }) } }
            'not running' { $script:processes = @() }
            'not answering' { Mock Test-Api { $false } }
            'store' { $next = New-TestFolder }
        }

        Invoke-DevHubChoice @('flow', 'devhub') $next

        $steps | Should -Contain 'build'
        $steps | Should -Contain 'start'
    }

    It 'asks before a restart that stops running stacks, and leaves everything on any other answer than yes' {
        Invoke-DevHubChoice @('flow', 'devhub') $store
        $script:running = @('shop')
        $other = New-TestFolder
        $first = Get-Content -Raw $EnvFile
        $steps.Clear()
        Mock Read-Host { 'no' }

        Invoke-DevHubChoice @('flow', 'devhub') $other

        Should -Invoke Read-Host -Times 1 -Exactly -ParameterFilter { $Prompt -like '*running stacks (shop)*' }
        $steps.Count | Should -Be 0
        Get-Content -Raw $EnvFile | Should -BeExactly $first
        $userVariable | Should -Be $store
        Should -Invoke Write-Warning -ParameterFilter { $Message -like '*-AllowDevHubRestart*' }
    }

    It 'restarts after a yes, or with -AllowDevHubRestart and no question' -ForEach @(@{ Allowed = $false }, @{ Allowed = $true }) {
        Invoke-DevHubChoice @('flow', 'devhub') $store
        $script:running = @('shop')
        $steps.Clear()
        Mock Read-Host { 'yes' }

        Invoke-DevHubChoice @('flow', 'devhub') (New-TestFolder) -RestartAllowed $Allowed

        $steps | Should -Be @('stop stacks', 'stop task', 'stop processes', 'port free', 'build', 'register', 'start', 'wait http://127.0.0.1:47811')
        Should -Invoke Read-Host -Times ($Allowed ? 0 : 1) -Exactly
    }

    It 'installs nothing on a store inside the repos folder that was not confirmed' {
        $repos = New-TestFolder
        $script:EnvFile = New-TestEnvFile "REPOS_ROOT=$repos`n"
        Mock Read-Host { '' }

        { Invoke-DevHubChoice @('devhub') "$repos/dev-secrets" } | Should -Throw '*-AllowStoreInReposRoot*'

        $steps.Count | Should -Be 0
        Test-Path "$repos/dev-secrets" | Should -BeFalse
    }

    It 'installs on it with -AllowStoreInReposRoot' {
        $repos = New-TestFolder
        $script:EnvFile = New-TestEnvFile "REPOS_ROOT=$repos`n"

        Invoke-DevHubChoice @('devhub') "$repos/dev-secrets" -InReposRootAllowed $true

        Read-TestValue 'DEVHUB_STORE' | Should -Be "$repos/dev-secrets"
    }

    It 'stops the stacks of a DevHub started by hand with the store''s token before replacing it' {
        Initialize-DevSecretsStore $store
        $token = Get-HubToken $store
        $script:processes = @('DevHub')

        Invoke-DevHubChoice @('flow', 'devhub') $store

        Should -Invoke Stop-DevHubStacks -Times 1 -Exactly -ParameterFilter { $Token -eq $token }
        $steps[0..1] | Should -Be @('stop stacks', 'stop processes')
    }

    It 'writes no default when DevHub does not start, and says where its log is' {
        Mock Wait-Api { throw $failure }

        { Invoke-DevHubChoice @('devhub') $store } | Should -Throw '*see *stack*service*devhub.log*'
        Read-TestValue 'DEVHUB_URL' | Should -BeNullOrEmpty
        Read-TestValue 'DEVHUB_INSTALLED' | Should -BeNullOrEmpty
    }

    It 'stops it, removes the task and the default when unticked; the store stays' {
        Invoke-DevHubChoice @('flow', 'devhub') $store
        $steps.Clear()

        Invoke-DevHubChoice @('flow')

        $steps | Should -Be @('stop stacks', 'stop task', 'stop processes', 'unregister')
        Read-TestValue 'DEVHUB_URL' | Should -BeNullOrEmpty
        Read-TestValue 'DEVHUB_TOKEN' | Should -BeNullOrEmpty
        Read-TestValue 'DEVHUB_INSTALLED' | Should -BeNullOrEmpty
        Read-TestValue 'DEVHUB_STORE' | Should -Be $store
        Test-Path (Join-Path $store 'values.dev.json') | Should -BeTrue
        $userVariable | Should -Be $store
    }

    It 'touches nothing on a PC that never chose it, a hand-written default on this host included' {
        $script:EnvFile = New-TestEnvFile "COMPOSE_PROFILES=flow`nDEVHUB_URL=http://host.docker.internal:47811`nDEVHUB_TOKEN=theirs`n"
        $before = Get-Content -Raw $EnvFile

        Invoke-DevHubChoice @('flow')

        $steps.Count | Should -Be 0
        Get-Content -Raw $EnvFile | Should -BeExactly $before
        Should -Invoke Set-UserStoreVariable -Times 0
    }

    It 'removes a leftover task but keeps a default written by hand' {
        $script:task = [pscustomobject]@{ Actions = @([pscustomobject]@{ Arguments = '' }) }
        $script:EnvFile = New-TestEnvFile "DEVHUB_URL=http://host.docker.internal:47811`nDEVHUB_TOKEN=theirs`n"

        Invoke-DevHubChoice @('flow')

        $steps | Should -Contain 'unregister'
        Read-TestValue 'DEVHUB_URL' | Should -Be 'http://host.docker.internal:47811'
        Read-TestValue 'DEVHUB_TOKEN' | Should -Be 'theirs'
    }
}
