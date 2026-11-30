BeforeAll {
    $scripts = Join-Path $PSScriptRoot '..'

    # Read-EnvValue's helpers: Deployment.Env.ps1 on main, Deployment.Apps.ps1 on the release.
    @('Deployment.Env.ps1', 'Deployment.Apps.ps1', 'Deployment.Host.ps1') | ForEach-Object { Join-Path $scripts $_ } | Where-Object { Test-Path $_ } | ForEach-Object { . $_ }
    . (Join-Path $scripts 'Install.Existing.ps1')

    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $scripts 'install.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    # A script with install.ps1's own parameters (attributes included) that only says how its vaults arrived, so a real
    # pwsh -File run checks the binding without installing anything.
    $attributes = @($ast.ParamBlock.Attributes | ForEach-Object { $_.Extent.Text })
    $script:InstallParameters = (@($attributes) + $ast.ParamBlock.Extent.Text) -join "`n"
    $script:BindingProbe = Join-Path $TestDrive 'binding-probe.ps1'
    Set-Content -LiteralPath $BindingProbe @(
        $InstallParameters,
        ". '$(Join-Path $scripts 'Install.Existing.ps1')'",
        '"$($Vaults.Count)|$((Split-ListParameter $Vaults) -join ''|'')|$ReposRoot"'
    )

    function New-TestEnv([string[]]$Lines) {
        $path = Join-Path $TestDrive '.env'

        Set-Content -LiteralPath $path $Lines

        return $path
    }

    function New-StatusAnswer([string[]]$Names) {
        return [pscustomobject]@{ vaults = @($Names | ForEach-Object { [pscustomobject]@{ name = $_ } }) }
    }

    function New-VaultFolder([string]$Root, [string]$Name, [string]$Marker) {
        $folder = New-Item -ItemType Directory -Force (Join-Path $Root $Name)

        if ($Marker -eq 'AGENTS.md') {
            New-Item -ItemType File (Join-Path $folder 'AGENTS.md') | Out-Null
        }

        if ($Marker -eq '.obsidian') {
            New-Item -ItemType Directory (Join-Path $folder '.obsidian') | Out-Null
        }
    }
}

Describe 'Vault folders given to -Vaults' {
    It 'gives one path per vault for "<Case>"' -ForEach @(
        @{ Case = 'one comma-joined string'; Given = @('E:/Vaults/work-projects,E:/Vaults/personal-projects'); Root = 'E:/Vaults' },
        @{ Case = 'an array'; Given = @('E:/Vaults/work-projects', 'E:/Vaults/personal-projects'); Root = 'E:/Vaults' },
        @{ Case = 'quoted paths with spaces'; Given = @('"E:/My Vaults/work-projects" , ''E:/My Vaults/personal-projects'''); Root = 'E:/My Vaults' }
    ) {
        $paths = Resolve-VaultPaths $Given

        $paths | Should -Be @("$Root/work-projects", "$Root/personal-projects")
    }
    It 'binds install.ps1''s parameters by name only' {
        $InstallParameters | Should -BeLike '*PositionalBinding = $false*'
    }
    It 'gives two paths when a new pwsh process gets -Vaults a,b as one string' {
        $answer = pwsh -NoProfile -File $BindingProbe -Vaults E:/Vaults/work-projects,E:/Vaults/personal-projects

        $answer | Should -Be '1|E:/Vaults/work-projects|E:/Vaults/personal-projects|'
    }
    It 'keeps paths with spaces in one quoted value whole' {
        $answer = pwsh -NoProfile -File $BindingProbe -Vaults "E:/My Vaults/work,E:/My Vaults/personal"

        $answer | Should -Be '1|E:/My Vaults/work|E:/My Vaults/personal|'
    }
    It 'fails loudly on a second path after a space, rather than taking it as -ReposRoot' {
        $answer = pwsh -NoProfile -File $BindingProbe -Vaults "E:/My Vaults/work" "E:/My Vaults/personal" 2>&1

        $LASTEXITCODE | Should -Not -Be 0
        "$answer" | Should -BeLike '*positional parameter*'
    }
    It 'takes -Vaults on an existing install without looking for its vaults' {
        $ExistingInstall = $true
        Mock Get-InstalledVaults { throw 'not asked' }

        $paths = Resolve-VaultPaths @('E:/Vaults/a,E:/Vaults/b')

        $paths | Should -Be @('E:/Vaults/a', 'E:/Vaults/b')
        Should -Invoke Get-InstalledVaults -Times 0
    }
}

Describe 'Telling an existing install from a first one' {
    BeforeEach {
        $EnvFile = Join-Path $TestDrive 'missing.env'
        Mock Get-StackContainers { @() }
        Mock Test-DatabaseVolume { $false }
    }
    It 'finds an existing install by its <Case>' -ForEach @(@{ Case = '.env' }, @{ Case = 'containers' }, @{ Case = 'database volume' }) {
        switch ($Case) {
            '.env' { $EnvFile = New-TestEnv @('VAULTS_ROOT=E:/Vaults') }
            'containers' { Mock Get-StackContainers { @('abc') } }
            'database volume' { Mock Test-DatabaseVolume { $true } }
        }

        Test-ExistingInstall | Should -BeTrue
    }
    It 'calls a PC with none of them a first install' {
        Test-ExistingInstall | Should -BeFalse
    }
}

Describe 'An existing install without -Vaults' {
    BeforeEach {
        $ExistingInstall = $true
        $BacklogVault = 'powerloom-backlog'
        $VaultsFolder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N')) 'Vaults'
        $Root = $VaultsFolder.Replace('\', '/')
        $EnvFile = New-TestEnv @("VAULTS_ROOT=$Root", 'POWERLOOM_PORT=5999', 'POSTGRES_USER=powerloom', 'POSTGRES_DB=powerloom', 'VAULTS_EXCLUDE=powerloom-backlog,archive')
        $script:messages = [Collections.Generic.List[string]]::new()
        Mock Write-Host { param($Object) $script:messages.Add("$Object") }
        Mock Invoke-RestMethod { throw 'connection refused' }
        Mock Get-StackContainers { @() }
        Mock Start-StackContainer {}
        Mock Invoke-VaultQuery { throw 'not asked' }
        Mock Start-Sleep {}
    }
    It 'reuses the vaults of the running PowerLoom, without its backlog vault' {
        Mock Invoke-RestMethod { New-StatusAnswer @('personal-projects', 'powerloom-backlog', 'work-projects') } -ParameterFilter { $Uri -eq 'http://127.0.0.1:5999/api/status' }

        $paths = Resolve-VaultPaths @()

        $paths | Should -Be @("$Root/personal-projects", "$Root/work-projects")
        $messages | Should -Contain 'Vaults from the running PowerLoom: personal-projects, work-projects (-Vaults changes them).'
        Should -Invoke Invoke-VaultQuery -Times 0
    }
    It 'stops at a running PowerLoom that names no vault, asking for -Vaults' {
        Mock Invoke-RestMethod { New-StatusAnswer @('powerloom-backlog') } -ParameterFilter { $Uri -eq 'http://127.0.0.1:5999/api/status' }

        { Resolve-VaultPaths @() } | Should -Throw '*No vault in the running PowerLoom*pass -Vaults*'
        Should -Invoke Invoke-VaultQuery -Times 0
    }
    It 'reuses the vaults of the database when PowerLoom isn''t running, starting its stopped container' {
        Mock Get-StackContainers { @('db1') } -ParameterFilter { $Service -eq 'db' }
        Mock Invoke-VaultQuery { , @('personal-projects', 'work-projects') }

        $paths = Resolve-VaultPaths @()

        $paths | Should -Be @("$Root/personal-projects", "$Root/work-projects")
        $messages | Should -Contain "Vaults from PowerLoom's database: personal-projects, work-projects (-Vaults changes them)."
        Should -Invoke Start-StackContainer -Times 1 -Exactly -ParameterFilter { $Container -eq 'db1' }
    }
    It 'stops at a database with no vault rows, leaving the folders of removed vaults out' {
        New-VaultFolder $VaultsFolder 'removed-vault' 'AGENTS.md'
        Mock Get-StackContainers { @('db1') } -ParameterFilter { $Service -eq 'db' }
        Mock Invoke-VaultQuery { , @() }

        { Resolve-VaultPaths @() } | Should -Throw "*No vault in PowerLoom's database*pass -Vaults*"
    }
    It 'asks the database again until Postgres answers' {
        $script:queries = 0

        Mock Get-StackContainers { @('db1') } -ParameterFilter { $Service -eq 'db' }
        Mock Invoke-VaultQuery { $script:queries++; if ($script:queries -lt 3) { return $null }; , @('work-projects') }

        $paths = Resolve-VaultPaths @()

        $paths | Should -Be @("$Root/work-projects")
        $queries | Should -Be 3
    }
    It 'skips the database, without waiting, when .env has no database user' {
        $EnvFile = New-TestEnv @("VAULTS_ROOT=$Root", 'POSTGRES_USER=')
        New-VaultFolder $VaultsFolder 'work-projects' 'AGENTS.md'
        Mock Get-StackContainers { @('db1') } -ParameterFilter { $Service -eq 'db' }

        Resolve-VaultPaths @() | Should -Be @("$Root/work-projects")
        Should -Invoke Start-StackContainer -Times 0
        Should -Invoke Invoke-VaultQuery -Times 0
        Should -Invoke Start-Sleep -Times 0
    }
    It 'reuses the folders in VAULTS_ROOT that look like vaults when neither PowerLoom nor its database answers' {
        New-VaultFolder $VaultsFolder 'work-projects' 'AGENTS.md'
        New-VaultFolder $VaultsFolder 'personal-projects' '.obsidian'
        New-VaultFolder $VaultsFolder 'photos' ''
        New-VaultFolder $VaultsFolder 'powerloom-backlog' 'AGENTS.md'
        New-VaultFolder $VaultsFolder 'archive' 'AGENTS.md'
        New-VaultFolder $VaultsFolder '.trash' 'AGENTS.md'

        $paths = Resolve-VaultPaths @()

        $paths | Should -Be @("$Root/personal-projects", "$Root/work-projects")
        $messages | Should -Contain "Vaults from the folders in ${Root}: personal-projects, work-projects (-Vaults changes them)."
    }
    It 'asks for -Vaults when no folder in VAULTS_ROOT looks like a vault' {
        New-VaultFolder $VaultsFolder 'photos' ''

        { Resolve-VaultPaths @() } | Should -Throw "*No vault in the folders in ${Root}: pass -Vaults*"
    }
    It 'asks for -Vaults when containers or the database volume remain but .env is gone' {
        $EnvFile = Join-Path $TestDrive 'gone.env'

        { Resolve-VaultPaths @() } | Should -Throw '*no VAULTS_ROOT in .env*pass -Vaults*'
    }
    It 'sends the service token to a release''s API when .env has one' {
        Add-Content -LiteralPath $EnvFile 'POWERLOOM_SERVICE_TOKEN=service'
        Mock Invoke-RestMethod { New-StatusAnswer @('work-projects') } -ParameterFilter { $Headers.Authorization -eq 'Bearer service' }

        Resolve-VaultPaths @() | Should -Be @("$Root/work-projects")
    }
}

Describe 'A first install without -Vaults' {
    BeforeEach {
        $ExistingInstall = $false
        $script:answers = [Collections.Generic.Queue[string]]::new()
        Mock Read-Host { $script:answers.Dequeue() }
        Mock Get-InstalledVaults { throw 'not asked' }
    }
    It 'asks for the vault folders until it gets one, splitting the answer on commas' {
        $answers.Enqueue('')
        $answers.Enqueue('"E:/Vaults/work-projects", E:/Vaults/personal-projects')

        $paths = Resolve-VaultPaths @()

        $paths | Should -Be @('E:/Vaults/work-projects', 'E:/Vaults/personal-projects')
        Should -Invoke Read-Host -Times 2 -Exactly
    }
}

Describe 'Handing over to the release''s install.ps1' {
    It 'passes the vaults this run settled on as two values, with the other parameters' {
        $bound = [Collections.Generic.Dictionary[string, object]]::new()
        $target = Join-Path $TestDrive 'release-install.ps1'

        $bound['Vaults'] = @('E:/Vaults/work-projects,E:/Vaults/personal-projects')
        $bound['SkipProviders'] = [switch]$true
        Set-Content -LiteralPath $target @('param([string[]]$Vaults, [switch]$SkipProviders)', '"$($Vaults.Count) $($Vaults -join ''|'') $SkipProviders"')

        $handOver = Get-HandOverParameters $bound @('E:/Vaults/work-projects', 'E:/Vaults/personal-projects')
        $result = & $target @handOver

        $result | Should -Be '2 E:/Vaults/work-projects|E:/Vaults/personal-projects True'
    }
}

Describe 'The AI providers step' {
    BeforeEach {
        $ClaudeToken = $null
        $ConnectCodex = $false
        $ChatApp = $null
        $EnvFile = New-TestEnv @('POWERLOOM_PORT=5999')
        Mock Get-ProviderConnection { 'connected' }
    }
    It 'runs on a first install' {
        $ExistingInstall = $false

        Test-ProvidersAsked 'http://api' | Should -BeTrue
    }
    It 'runs on an existing install when PowerLoom says no provider is connected' {
        $ExistingInstall = $true
        Mock Get-ProviderConnection { 'none' }

        Test-ProvidersAsked 'http://api' | Should -BeTrue
    }
    It 'is left out on an existing install when a provider is connected, or PowerLoom can''t tell' -ForEach @(@{ Connection = 'connected' }, @{ Connection = 'unknown' }) {
        $ExistingInstall = $true
        Mock Get-ProviderConnection { $Connection }

        Test-ProvidersAsked 'http://api' | Should -BeFalse
    }
    It 'runs on an existing install given a provider parameter' {
        $ExistingInstall = $true
        $ClaudeToken = 'token'

        Test-ProvidersAsked 'http://api' | Should -BeTrue
        Should -Invoke Get-ProviderConnection -Times 0
    }
}

Describe 'Whether an AI provider is connected' {
    BeforeEach {
        $EnvFile = New-TestEnv @('POWERLOOM_PORT=5999')
    }
    It 'says <Expected> for <Case>' -ForEach @(
        @{ Case = 'a connected provider'; Answer = @(@{ provider = 'anthropic'; connected = $false }, @{ provider = 'openai'; connected = $true }); Expected = 'connected' },
        @{ Case = 'none connected'; Answer = @(@{ provider = 'anthropic'; connected = $false }); Expected = 'none' }
    ) {
        Mock Invoke-RestMethod { , @($Answer | ForEach-Object { [pscustomobject]$_ }) } -ParameterFilter { $Uri -eq 'http://api/api/ai-providers' }

        Get-ProviderConnection 'http://api' | Should -Be $Expected
    }
    It 'says unknown when PowerLoom doesn''t answer' {
        Mock Invoke-RestMethod { throw 'connection refused' }

        Get-ProviderConnection 'http://api' | Should -Be 'unknown'
    }
}

Describe 'The order of install.ps1''s steps' {
    It 'gives .env the updater''s key before the stack is built, and registers the task once PowerLoom answers' {
        $text = (Get-Content -Raw (Join-Path $scripts 'install.ps1')).Replace("`r`n", "`n")
        $token = $text.IndexOf("`nAdd-UpdaterToken`n")
        $stack = $text.IndexOf("`nStart-Stack`n")
        $completion = $text.IndexOf("`nComplete-Installation ")

        $token | Should -BeGreaterThan 0
        $stack | Should -BeGreaterThan $token
        $completion | Should -BeGreaterThan $stack
    }
    It 'looks for an existing install before it settles the vaults and the branch' {
        $text = (Get-Content -Raw (Join-Path $scripts 'install.ps1')).Replace("`r`n", "`n")
        $existing = $text.IndexOf("`n`$ExistingInstall = Test-ExistingInstall`n")
        $vaults = $text.IndexOf("`n`$VaultPaths = Resolve-VaultPaths `$Vaults`n")
        $switch = $text.IndexOf("`nif (Switch-ToReleaseBranch) {")

        $existing | Should -BeGreaterThan 0
        $vaults | Should -BeGreaterThan $existing
        $switch | Should -BeGreaterThan $vaults
    }
}
