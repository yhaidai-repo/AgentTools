BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')

    # The functions of the script only, so it does not run.
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'Apply-InstallChoices.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    function Install-DevHubWhenChosen([string]$EnvFile, [string]$RepoRoot) {}

    function New-TestEnv([string]$Text) {
        $file = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).env"
        Set-Content -Path $file -Value $Text -NoNewline

        return $file
    }

    $script:AllOffered = "INSTALL_CHOICES_OFFERED=management,flow,config,mcp,sandbox,browser,observability`n"
}

Describe 'Applying the choices ticked in an update' {
    BeforeEach {
        $script:PowerLoomRoot = Join-Path $TestDrive 'AgentTools/PowerLoom'
        $script:said = [Collections.Generic.List[string]]::new()
        Mock Write-Host { $script:said.Add([string]$Object) }
        Mock New-Secret { 'generated' }
        Mock Install-DevHubWhenChosen { $null }
    }

    It 'switches an option on with its profile, address and tokens, and keeps what is installed' {
        $file = New-TestEnv "COMPOSE_PROFILES=management,flow,searxng`nSEARXNG_URL=http://searxng:8080`nWEB_URL=`n$AllOffered"

        Invoke-ApplyChoices $file @('sandbox')

        $text = Get-Content -Raw $file
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow,sandbox,searxng'
        Get-EnvLineValue $text 'SANDBOX_URL' | Should -Be 'http://sandbox:3300'
        Get-EnvLineValue $text 'SANDBOX_TOKEN' | Should -Be 'generated'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -Be 'http://searxng:8080'
        Should -Invoke Install-DevHubWhenChosen -Times 0 -Exactly
    }

    It 'removes an installed app the user unticked, and keeps the rest' {
        $file = New-TestEnv "COMPOSE_PROFILES=management,flow,searxng`nSEARXNG_URL=http://searxng:8080`n$AllOffered"

        Invoke-ApplyChoices $file @() @('searxng')

        $text = Get-Content -Raw $file
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow'
        $text | Should -Match '(?m)^SEARXNG_URL=\r?$'
    }

    It 'adds SearXNG to an .env that switched it off' {
        $file = New-TestEnv "COMPOSE_PROFILES=management`nSEARXNG_URL=`n$AllOffered"

        Invoke-ApplyChoices $file @('searxng')

        $text = Get-Content -Raw $file
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,searxng'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -Be 'http://searxng:8080'
    }

    It 'changes nothing in the profiles when nothing is chosen' {
        $file = New-TestEnv "COMPOSE_PROFILES=management,flow`nSEARXNG_URL=`n$AllOffered"

        Invoke-ApplyChoices $file @()

        $text = Get-Content -Raw $file
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -BeNullOrEmpty
    }

    It 'records nothing as offered: the updater does that once the update worked' {
        $file = New-TestEnv "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=management`n"

        Invoke-ApplyChoices $file @('searxng')

        Get-EnvLineValue (Get-Content -Raw $file) 'INSTALL_CHOICES_OFFERED' | Should -Be 'management'
    }

    It 'refuses a name the release does not list, and writes nothing' {
        $text = "COMPOSE_PROFILES=management`n$AllOffered"
        $file = New-TestEnv $text

        { Invoke-ApplyChoices $file @('nonsense') } | Should -Throw '*Unknown: nonsense*'

        Get-Content -Raw $file | Should -BeExactly $text
    }

    It 'installs DevHub, which is not a profile, only when it is chosen' {
        $file = New-TestEnv "COMPOSE_PROFILES=management`n$AllOffered"

        Invoke-ApplyChoices $file @('devhub')

        Should -Invoke Install-DevHubWhenChosen -Times 1 -Exactly -ParameterFilter { $EnvFile -eq $file -and $RepoRoot -eq (Split-Path -Parent $PowerLoomRoot) }
        Get-EnvLineValue (Get-Content -Raw $file) 'COMPOSE_PROFILES' | Should -Be 'management'
    }

    It 'never removes a core app, whatever the update lists as unticked' {
        $file = New-TestEnv "COMPOSE_PROFILES=management,flow,config,mcp,searxng`n$AllOffered"

        Invoke-ApplyChoices $file @() @('flow', 'mcp', 'searxng')

        Get-EnvLineValue (Get-Content -Raw $file) 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp'
    }

    It 'says what is left for the user as a NOTICE line, and does not fail' {
        $file = New-TestEnv "COMPOSE_PROFILES=management`n$AllOffered"
        Mock Install-DevHubWhenChosen { 'DevHub was not installed: it needs a dev-secrets store.' }

        { Invoke-ApplyChoices $file @('devhub') } | Should -Not -Throw

        $said | Should -Contain 'NOTICE: DevHub was not installed: it needs a dev-secrets store.'
    }

    It 'says nothing of DevHub when it installed' {
        $file = New-TestEnv "COMPOSE_PROFILES=management`n$AllOffered"

        Invoke-ApplyChoices $file @('devhub')

        @($said | Where-Object { $_ -like 'NOTICE*' }).Count | Should -Be 0
    }
}
