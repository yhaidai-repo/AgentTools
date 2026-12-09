BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Host.ps1')

    . (Join-Path $PSScriptRoot '..' 'Install.NextSteps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Install.Existing.ps1')
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'install.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    $script:ExampleText = Get-Content -Raw (Join-Path $PSScriptRoot '..' '..' '.env.example')
}

Describe 'Checking -Apps' {
    It 'keeps the checklist order whatever the order, case or separators' {
        $selection = Resolve-AppNames @('Mcp,flow', 'SANDBOX management')

        $selection.Problem | Should -BeNullOrEmpty
        $selection.Names | Should -Be @('management', 'flow', 'mcp', 'sandbox')
    }

    It 'accepts every app and option' {
        $selection = Resolve-AppNames @('management', 'flow', 'config', 'mcp', 'sandbox', 'browser', 'observability')

        $selection.Names.Count | Should -Be 7
    }

    It 'accepts one app alone' -ForEach @(@{ Name = 'management' }, @{ Name = 'flow' }, @{ Name = 'config' }, @{ Name = 'mcp' }) {
        (Resolve-AppNames @($Name)).Names | Should -Be @($Name)
    }

    It 'names the unknown choices and the valid ones' {
        $selection = Resolve-AppNames @('flow', 'web', 'grafana')

        $selection.Problem | Should -BeLike '*Unknown: web, grafana*management, flow, config, mcp, sandbox, browser, observability*'
        $selection.Names.Count | Should -Be 0
    }

    It 'asks for an app when only options are given' {
        (Resolve-AppNames @('sandbox', 'browser')).Problem | Should -BeLike 'Choose at least one app*'
    }

    It 'asks for an app when nothing is given' -ForEach @(@{ Values = @() }, @{ Values = @('') }, @{ Values = $null }) {
        (Resolve-AppNames $Values).Problem | Should -BeLike 'Choose at least one app*'
    }

    It 'stops the installer before it starts anything' {
        $script:AppsGiven = $true
        $script:Apps = @('flow', 'web')

        { Get-RequestedApps } | Should -Throw '-Apps: Unknown: web*'
    }

    It 'leaves the choice to the checklist when -Apps is not given' {
        $script:AppsGiven = $false

        Get-RequestedApps | Should -BeNullOrEmpty
    }
}

Describe 'The checklist' {
    BeforeEach {
        $script:current = @('management', 'flow', 'config', 'mcp', 'browser')
    }

    It 'keeps the marked choice on Enter' -ForEach @(@{ Answer = '' }, @{ Answer = '   ' }) {
        (Resolve-ChecklistAnswer $Answer $current).Names | Should -Be $current
    }

    It 'takes the numbers as the whole choice' -ForEach @(
        @{ Answer = '2'; Expected = @('flow') }
        @{ Answer = '1,3'; Expected = @('management', 'config') }
        @{ Answer = '4 5 7'; Expected = @('mcp', 'sandbox', 'observability') }
        @{ Answer = '3, 1,3'; Expected = @('management', 'config') }
    ) {
        $selection = Resolve-ChecklistAnswer $Answer $current

        $selection.Problem | Should -BeNullOrEmpty
        $selection.Names | Should -Be $Expected
    }

    It 'refuses a number that is not on the list' -ForEach @(@{ Answer = '10' }, @{ Answer = '0' }, @{ Answer = '1,x' }, @{ Answer = '99999999999' }) {
        (Resolve-ChecklistAnswer $Answer $current).Problem | Should -BeLike 'Not on the list*'
    }

    It 'refuses a choice without an app' {
        (Resolve-ChecklistAnswer '5,6' $current).Problem | Should -BeLike 'Choose at least one app*'
    }

    It 'marks the current choice and numbers every line' {
        Mock Write-Host { $script:lines.Add($Object) }
        $script:lines = [Collections.Generic.List[string]]::new()

        Show-AppChecklist @('flow', 'sandbox')

        $lines[1] | Should -Match '\[ \] 1  management'
        $lines[2] | Should -Match '\[x\] 2  flow'
        $lines[5] | Should -Match '\[x\] 5  sandbox'
        $lines[8] | Should -Match '\[ \] 8  searxng'
        $lines[9] | Should -Match '\[ \] 9  devhub'
        $lines.Count | Should -Be 10
    }

    It 'marks the choices that are new, and only those' {
        Mock Write-Host { $script:lines.Add($Object) }
        $script:lines = [Collections.Generic.List[string]]::new()

        Show-AppChecklist @('flow') @('devhub')

        $lines[9] | Should -Match '9  devhub .*\(new\)$'
        @($lines | Where-Object { $_ -like '*(new)' }).Count | Should -Be 1
    }

    It 'asks again until the answer is valid' {
        $script:answers = [Collections.Generic.Queue[string]]::new([string[]]@('10', '5', '2,3'))
        Mock Read-Host { $script:answers.Dequeue() }
        Mock Write-Host {}

        $names = Read-AppChecklist $current

        $names | Should -Be @('flow', 'config')
        Should -Invoke Read-Host -Times 3 -Exactly
    }

    It 'preselects every app for an .env from before the choice' {
        $script:AppsGiven = $false
        $script:ExistingInstall = $false
        $script:EnvFile = Join-Path $TestDrive 'preselect.env'
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=sandbox`n" -NoNewline
        Mock Read-AppChecklist { param($Current) $Current }

        Get-ChosenApps | Should -Be @('management', 'flow', 'config', 'mcp', 'sandbox', 'searxng')
    }

    It 'keeps an existing install''s saved choice without asking, once it has been offered everything' {
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $false
        $script:EnvFile = Join-Path $TestDrive 'saved.env'
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow,mcp,sandbox`nINSTALL_CHOICES_OFFERED=$((Get-ChoiceNames) -join ',')`n" -NoNewline
        Mock Read-AppChecklist {}
        Mock Read-Host {}
        Mock Test-AnswerPossible { $true }

        Get-ChosenApps | Should -Be @('flow', 'mcp', 'sandbox')
        Should -Invoke Read-AppChecklist -Times 0
        Should -Invoke Read-Host -Times 0
    }

    It 'asks an existing install again for -ChooseApps, with its choice marked and nothing flagged new' {
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $true
        $script:EnvFile = Join-Path $TestDrive 'again.env'
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow,mcp`nINSTALL_CHOICES_OFFERED=$((Get-ChoiceNames) -join ',')`n" -NoNewline
        Mock Read-AppChecklist { param($Current) $Current + 'config' }
        Mock Test-AnswerPossible { $true }

        Get-ChosenApps | Should -Be @('flow', 'mcp', 'config')
        Should -Invoke Read-AppChecklist -Times 1 -ParameterFilter { ($Current -join ',') -eq 'flow,mcp' -and $New.Count -eq 0 }
    }

    It 'asks an existing install only about the choices that are new to it, marking them' {
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $false
        $script:EnvFile = Join-Path $TestDrive 'new.env'
        $offered = (Get-ChoiceNames) | Where-Object { $_ -ne 'devhub' }
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow,mcp`nINSTALL_CHOICES_OFFERED=$($offered -join ',')`n" -NoNewline
        Mock Read-AppChecklist { param($Current) $Current }
        Mock Test-AnswerPossible { $true }

        Get-ChosenApps | Should -Be @('flow', 'mcp')
        Should -Invoke Read-AppChecklist -Times 1 -ParameterFilter { ($New -join ',') -eq 'devhub' }
    }

    It 'keeps an existing install''s choice and asks nothing when nobody can answer' {
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $false
        $script:EnvFile = Join-Path $TestDrive 'nobody.env'
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow,mcp`nINSTALL_CHOICES_OFFERED=management`n" -NoNewline
        Mock Read-AppChecklist {}
        Mock Test-AnswerPossible { $false }

        Get-ChosenApps | Should -Be @('flow', 'mcp')
        Should -Invoke Read-AppChecklist -Times 0
    }

    It 'gives an existing install whose .env is from before the choice every app, and keeps SearXNG' -ForEach @(@{ Text = "COMPOSE_PROFILES=`n" }, @{ Text = "A=1`n" }) {
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $false
        $script:EnvFile = Join-Path $TestDrive 'before-choice.env'

        Set-Content -Path $EnvFile -Value $Text -NoNewline
        Mock Read-AppChecklist {}
        Mock Test-AnswerPossible { $false }

        Get-ChosenApps | Should -Be @('management', 'flow', 'config', 'mcp', 'searxng')
        Should -Invoke Read-AppChecklist -Times 0
    }

    It 'takes -Apps without asking or reading .env' {
        $script:AppsGiven = $true
        $script:RequestedApps = @('flow')
        $script:EnvFile = Join-Path $TestDrive 'not-there.env'
        Mock Read-AppChecklist {}

        Get-ChosenApps | Should -Be @('flow')
        Should -Invoke Read-AppChecklist -Times 0
    }
}

Describe 'An .env from before the apps were chosen' {
    It 'gets every app and keeps its options' -ForEach @(
        @{ Text = "COMPOSE_PROFILES=`n"; Expected = 'management,flow,config,mcp' }
        @{ Text = "COMPOSE_PROFILES=sandbox,browser`n"; Expected = 'management,flow,config,mcp,sandbox,browser' }
        @{ Text = "A=1`n"; Expected = 'management,flow,config,mcp' }
    ) {
        Get-ProfileList (Add-LegacyAppProfiles $Text) | Should -Be ($Expected -split ',')
    }

    It 'is left as it is once it names an app' {
        $text = "COMPOSE_PROFILES=flow`nWEB_URL=`n"

        Add-LegacyAppProfiles $text | Should -BeExactly $text
    }

    It 'adds the missing line with the file''s own line endings' -ForEach @(@{ Newline = "`r`n" }, @{ Newline = "`n" }) {
        $text = "A=1$Newline"

        Add-LegacyAppProfiles $text | Should -BeExactly "A=1${Newline}COMPOSE_PROFILES=management,flow,config,mcp$Newline"
    }

    It 'is rewritten in the file once, and a second run changes nothing' {
        Mock Write-Host {}
        $file = Join-Path $TestDrive 'legacy.env'
        Set-Content -Path $file -Value (Set-EnvLine $ExampleText 'COMPOSE_PROFILES' '') -NoNewline

        Update-LegacyAppProfiles $file
        $first = Get-Content -Raw $file
        Update-LegacyAppProfiles $file

        Get-EnvLineValue $first 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp'
        Get-Content -Raw $file | Should -BeExactly $first
        Should -Invoke Write-Host -Times 1 -Exactly
    }

    It 'does nothing without an .env' {
        { Update-LegacyAppProfiles (Join-Path $TestDrive 'missing.env') } | Should -Not -Throw
    }

    It 'installs every app for the installer''s next steps' {
        Get-InstalledChoices "COMPOSE_PROFILES=observability`n" | Should -Be @('management', 'flow', 'config', 'mcp', 'observability', 'searxng')
    }
}

Describe 'Saving the choice in .env' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive 'choice.env'
        Set-Content -Path $EnvFile -Value $ExampleText -NoNewline
        Mock New-Secret { 'generated-secret' }
    }

    It 'writes the apps and options as COMPOSE_PROFILES in the checklist order' {
        Save-AppChoice @('sandbox', 'flow', 'management')

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'COMPOSE_PROFILES' | Should -Be 'management,flow,sandbox'
    }

    It 'keeps a profile the installer does not know' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=custom,flow`n" -NoNewline

        Save-AppChoice @('mcp')

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'COMPOSE_PROFILES' | Should -Be 'mcp,custom'
    }

    It 'empties the address of every app that is not installed' {
        Save-AppChoice @('flow')

        $text = Get-Content -Raw $EnvFile
        $text | Should -Match '(?m)^WEB_URL=\r?$'
        $text | Should -Match '(?m)^CONFIG_URL=\r?$'
        $text | Should -Match '(?m)^MCP_URL=\r?$'
        $text | Should -Not -Match '(?m)^FLOW_URL='
    }

    It 'removes the empty addresses again when the apps come back' {
        Save-AppChoice @('flow')
        Save-AppChoice @('management', 'flow', 'config', 'mcp')

        $text = Get-Content -Raw $EnvFile
        $text | Should -Not -Match '(?m)^(WEB|FLOW|CONFIG|MCP)_URL='
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp'
    }

    It 'keeps an address someone set for an installed app' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow`nWEB_URL=http://pc.local:3100`n" -NoNewline

        Save-AppChoice @('management', 'flow')

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'WEB_URL' | Should -Be 'http://pc.local:3100'
    }

    It 'turns an existing install into all apps without any address line' {
        Set-Content -Path $EnvFile -Value "WEB_PORT=3100`nCOMPOSE_PROFILES=sandbox`n" -NoNewline

        Save-AppChoice (Get-InstalledChoices (Get-Content -Raw $EnvFile))

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp,sandbox,searxng'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -Be 'http://searxng:8080'
        $text | Should -Not -Match '(?m)^(WEB|FLOW|CONFIG|MCP)_URL='
    }

    It 'keeps the line endings of the file' -ForEach @(@{ Newline = "`r`n" }, @{ Newline = "`n" }) {
        Set-Content -Path $EnvFile -Value "POSTGRES_DB=d$($Newline)COMPOSE_PROFILES=$Newline" -NoNewline

        Save-AppChoice @('mcp')

        $text = Get-Content -Raw $EnvFile
        $offered = (Get-ChoiceNames) -join ','

        $text | Should -BeExactly "POSTGRES_DB=d${Newline}COMPOSE_PROFILES=mcp${Newline}INSTALL_CHOICES_OFFERED=$offered${Newline}WEB_URL=${Newline}FLOW_URL=${Newline}CONFIG_URL=${Newline}SEARXNG_URL=$Newline"
    }

    It 'fills an option''s address and generates its tokens once' {
        Save-AppChoice @('flow', 'sandbox')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'SANDBOX_URL' | Should -Be 'http://sandbox:3300'
        Get-EnvLineValue $text 'SANDBOX_TOKEN' | Should -Be 'generated-secret'
        Get-EnvLineValue $text 'SANDBOX_PROXY_SECRET' | Should -Be 'generated-secret'
        Get-EnvLineValue $text 'BROWSER_URL' | Should -BeNullOrEmpty
    }

    It 'keeps the values an option already has' {
        Set-Content -Path $EnvFile -Value "SANDBOX_URL=http://elsewhere:1`nSANDBOX_TOKEN=mine`n" -NoNewline

        Save-AppChoice @('flow', 'sandbox')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'SANDBOX_URL' | Should -Be 'http://elsewhere:1'
        Get-EnvLineValue $text 'SANDBOX_TOKEN' | Should -Be 'mine'
    }

    It 'clears the address it set when the option is dropped, and leaves one it did not set' {
        Set-Content -Path $EnvFile -Value "SANDBOX_URL=http://sandbox:3300`nBROWSER_URL=http://my-browser:1`nOTEL_EXPORTER_OTLP_ENDPOINT=http://telemetry:4317`n" -NoNewline

        Save-AppChoice @('flow')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'SANDBOX_URL' | Should -BeNullOrEmpty
        Get-EnvLineValue $text 'OTEL_EXPORTER_OTLP_ENDPOINT' | Should -BeNullOrEmpty
        Get-EnvLineValue $text 'BROWSER_URL' | Should -Be 'http://my-browser:1'
    }

    It 'does not touch a value it does not own' {
        Save-AppChoice @('management', 'flow', 'config', 'mcp')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'POSTGRES_USER' | Should -Be 'adoa'
        Get-EnvLineValue $text 'WEB_PORT' | Should -Be '3100'
    }
}

Describe 'The next steps' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive 'steps.env'
        Mock Write-Host { $script:said.Add([string]$Object) }
        Mock Get-ProviderConnection { 'unknown' }
        $script:said = [Collections.Generic.List[string]]::new()
    }

    It 'says plainly that no AI provider is connected, <Case>' -ForEach @(@{ Case = 'with Configuration'; Profiles = 'config'; Where = '*set one in Configuration -> AI providers*' }, @{ Case = 'without it'; Profiles = 'mcp'; Where = '*set one with pwsh scripts/Set-AiProviders.ps1*' }) {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=$Profiles`n" -NoNewline

        Show-NextSteps 'http://api'

        ($said -join "`n") | Should -BeLike "*No AI provider is connected yet: $($Where.TrimStart('*'))"
        ($said -join "`n") | Should -Not -BeLike '*what you skipped above*'
    }

    It 'leaves the AI providers out once one is connected' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=config,mcp`n" -NoNewline
        Mock Get-ProviderConnection { 'connected' }

        Show-NextSteps 'http://api'

        ($said -join "`n") | Should -Not -BeLike '*AI provider*'
    }

    It 'names every installed app with its address and the Configuration steps' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,config,mcp`nFLOW_PORT=3170`n" -NoNewline

        Show-NextSteps

        $said | Should -Contain '  Management: http://127.0.0.1:3100'
        $said | Should -Contain '  Flow: http://127.0.0.1:3170'
        $said | Should -Contain '  Configuration: http://127.0.0.1:3130/settings'
        $said | Should -Contain '  MCP server: http://127.0.0.1:3110/mcp'
        ($said -join "`n") | Should -BeLike '*Configuration -> per vault*Configure with Claude*Management*'
        ($said -join "`n") | Should -Not -BeLike '*isn''t installed*'
    }

    It 'names only the installed apps' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=flow`n" -NoNewline

        Show-NextSteps

        $text = $said -join "`n"
        $text | Should -BeLike '*Flow: http://127.0.0.1:3120*'
        $text | Should -Not -BeLike '*Management*'
        $text | Should -Not -BeLike '*MCP server*'
        $text | Should -Not -BeLike '*Configuration: http*'
    }

    It 'points to Set-AiProviders and a rerun when Configuration is not installed' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow`n" -NoNewline

        Show-NextSteps

        $text = $said -join "`n"
        $text | Should -BeLike '*Configuration isn''t installed*Set-AiProviders.ps1*install.ps1 again with config in -Apps*'
        $text | Should -Not -BeLike '*MCP tools*'
    }

    It 'adds the MCP tools as a way to change the settings when MCP is installed' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=mcp`n" -NoNewline

        Show-NextSteps

        ($said -join "`n") | Should -BeLike '*Set-AiProviders.ps1*the MCP tools, settings_get lists them*'
    }

    It 'says what the sandbox needs' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=config,sandbox`n" -NoNewline

        Show-NextSteps

        ($said -join "`n") | Should -BeLike '*docker build -t powerloom-sandbox*'
    }
}

Describe 'The service token' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive 'token.env'
    }

    It 'is generated into an empty line and kept on the next run' {
        Set-Content -Path $EnvFile -Value "MCP_TOKEN=x`nPOWERLOOM_SERVICE_TOKEN=   # the callers' key`n" -NoNewline

        Initialize-ServiceToken $EnvFile | Out-Null
        $first = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN'
        Initialize-ServiceToken $EnvFile | Out-Null

        $first | Should -Match '^[0-9a-f]{64}$'
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN' | Should -Be $first
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'MCP_TOKEN' | Should -Be 'x'
    }

    It 'is added to an .env from before it existed, and never printed' {
        Set-Content -Path $EnvFile -Value "MCP_TOKEN=x`n" -NoNewline

        $output = Initialize-ServiceToken $EnvFile 6>&1 | Out-String

        $token = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN'
        $token | Should -Match '^[0-9a-f]{64}$'
        $output | Should -Not -BeLike "*$token*"
    }

    It 'gives the person token its own generated value, kept on the next run and never printed' {
        Set-Content -Path $EnvFile -Value "POWERLOOM_SERVICE_TOKEN=service`nPOWERLOOM_PERSON_TOKEN=   # the apps' key`n" -NoNewline

        $output = Initialize-PersonToken $EnvFile 6>&1 | Out-String
        $first = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_PERSON_TOKEN'
        Initialize-PersonToken $EnvFile | Out-Null

        $first | Should -Match '^[0-9a-f]{64}$'
        $first | Should -Not -Be 'service'
        $output | Should -Not -BeLike "*$first*"
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_PERSON_TOKEN' | Should -Be $first
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN' | Should -Be 'service'
    }

    It 'adds the person token to an .env from before it existed' {
        Set-Content -Path $EnvFile -Value "POWERLOOM_SERVICE_TOKEN=service`n" -NoNewline

        Initialize-PersonToken $EnvFile | Out-Null

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_PERSON_TOKEN' | Should -Match '^[0-9a-f]{64}$'
    }

    It 'becomes the bearer header of a script, none without a token' {
        Set-Content -Path $EnvFile -Value "POWERLOOM_SERVICE_TOKEN=abc`n" -NoNewline
        (Get-ServiceTokenHeaders $EnvFile).Authorization | Should -Be 'Bearer abc'

        Set-Content -Path $EnvFile -Value "POWERLOOM_SERVICE_TOKEN=`n" -NoNewline
        (Get-ServiceTokenHeaders $EnvFile).Count | Should -Be 0
    }

    It 'reads the first env file of COMPOSE_ENV_FILES for a deployment' {
        $env:COMPOSE_ENV_FILES = (Join-Path $TestDrive 'flowdev.env') + ',other.env'

        try {
            Get-DeploymentEnvFile | Should -Be (Join-Path $TestDrive 'flowdev.env')
        }
        finally {
            Remove-Item Env:COMPOSE_ENV_FILES
        }
    }
}
