BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.AppContainers.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Host.ps1')

    . (Join-Path $PSScriptRoot '..' 'Install.NextSteps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Install.Existing.ps1')
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'install.ps1'), [ref]$null, [ref]$null)
    foreach ($definition in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
        . ([scriptblock]::Create($definition.Extent.Text))
    }

    $script:ExampleText = Get-Content -Raw (Join-Path $PSScriptRoot '..' '..' '.env.example')
    $script:AllNames = (Get-ChoiceNames) -join ','

    # The .env of an install made before the record of offered choices: chosen apps and options, nothing else.
    function New-LegacyText([string]$Profiles) {
        return "POSTGRES_USER=adoa`nCOMPOSE_PROFILES=$Profiles`n"
    }
}

Describe 'The choices data file' {
    It 'lists every choice once, with a kind and a title' {
        $choices = Get-InstallChoices

        $choices.Count | Should -Be 9
        @($choices | Select-Object -ExpandProperty Name -Unique).Count | Should -Be $choices.Count
        @($choices | Where-Object { $_.Kind -notin 'app', 'option', 'host' -or -not $_.Title }).Count | Should -Be 0
    }

    It 'is read the same from a release''s text as from the checkout' {
        $text = Get-Content -Raw (Join-Path $PSScriptRoot '..' 'install-choices.json')

        (ConvertFrom-ChoicesJson $text | ForEach-Object Name) | Should -Be (Get-ChoiceNames)
    }

    It 'makes SearXNG an option and DevHub a host choice, the two this release adds' {
        (Get-InstallChoices | Where-Object Name -eq 'searxng').Kind | Should -Be 'option'
        (Get-InstallChoices | Where-Object Name -eq 'devhub').Kind | Should -Be 'host'
        (Get-InstallChoices | Where-Object IntroducedWithRecord | ForEach-Object Name) | Should -Be @('searxng', 'devhub')
    }

    It 'gives a fresh .env a record, so it is not mistaken for one from before it' {
        Test-OfferedRecorded $ExampleText | Should -BeTrue
        Get-OfferedChoices $ExampleText | Should -BeNullOrEmpty
    }
}

Describe 'The offered choices of an .env from before the record' {
    It 'counts nothing as offered: the install was never asked' {
        $text = New-LegacyText 'management,flow,sandbox'

        Get-OfferedChoices $text | Should -BeNullOrEmpty
    }

    It 'keeps SearXNG on, which ran before it was a choice, and offers it as new and installed' {
        $text = New-LegacyText 'management,flow,config,mcp'

        Get-InstalledChoices $text | Should -Contain 'searxng'
        (Add-LegacyChoices $text) | Should -Match '(?m)^COMPOSE_PROFILES=management,flow,config,mcp,searxng?$'
        $searxng = Get-NewChoices (Get-InstallChoices) $text | Where-Object Name -eq 'searxng'

        $searxng.Installed | Should -BeTrue
    }

    It 'offers every choice, ticked where the install has it' {
        $text = New-LegacyText 'management,flow,config,mcp,sandbox'
        $new = @(Get-NewChoices (Get-InstallChoices) $text)

        ($new | ForEach-Object Name) | Should -Be (Get-ChoiceNames)
        ($new | Where-Object Installed | ForEach-Object Name) | Should -Be @('management', 'flow', 'config', 'mcp', 'sandbox', 'searxng')
    }

    It 'offers every app ticked when the .env names no app' {
        $new = @(Get-NewChoices (Get-InstallChoices) "POSTGRES_USER=adoa`n")

        ($new | Where-Object { $_.Kind -eq 'app' } | ForEach-Object Installed) | Should -Be @($true, $true, $true, $true)
        ($new | Where-Object { $_.Kind -eq 'option' -and $_.Name -ne 'searxng' } | ForEach-Object Installed) | Should -Be @($false, $false, $false)
    }

    It 'offers DevHub ticked when the install already has it' {
        $text = (New-LegacyText 'management') + "DEVHUB_INSTALLED=true`n"

        Get-OfferedChoices $text | Should -Not -Contain 'devhub'
        (Get-NewChoices (Get-InstallChoices) $text | Where-Object Name -eq 'devhub').Installed | Should -BeTrue
    }

    It 'is migrated once, and a second run changes nothing' {
        Mock Write-Host {}
        $file = Join-Path $TestDrive 'legacy.env'
        Set-Content -Path $file -Value (New-LegacyText 'management,flow') -NoNewline

        Update-LegacyChoices $file
        $first = Get-Content -Raw $file
        Update-LegacyChoices $file

        Get-Content -Raw $file | Should -BeExactly $first
        Test-OfferedRecorded $first | Should -BeTrue
        Get-OfferedChoices $first | Should -BeNullOrEmpty
        Get-EnvLineValue $first 'COMPOSE_PROFILES' | Should -Be 'management,flow,searxng'
        Should -Invoke Write-Host -Times 1 -Exactly
    }

    It 'leaves an .env that has the record alone, SearXNG off included' {
        $text = "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=$AllNames`n"

        Add-LegacyChoices $text | Should -BeExactly $text
        Get-InstalledChoices $text | Should -Not -Contain 'searxng'
    }

    It 'does nothing without an .env' {
        { Update-LegacyChoices (Join-Path $TestDrive 'missing.env') } | Should -Not -Throw
    }
}

Describe 'The deployment and the install migrate an .env from before the record' {
    It 'deploy-web.ps1 does it right after the apps, before anything reads the profiles' {
        $text = (Get-Content -Raw (Join-Path $PSScriptRoot '..' 'deploy-web.ps1')).Replace("`r`n", "`n")

        $text | Should -Match '(?s)Update-LegacyAppProfiles \(Join-Path \(Get-Location\) "\.env"\)\n[^\n]*\n\s*Update-LegacyChoices \(Join-Path \(Get-Location\) "\.env"\)\n\s*Assert-DeploymentCheckout'
    }

    It 'install.ps1 does it first when it selects the apps' {
        $text = (Get-Content -Raw (Join-Path $PSScriptRoot '..' 'install.ps1')).Replace("`r`n", "`n")

        $text | Should -Match '(?s)function Select-Apps \{\n\s*Update-LegacyChoices \$EnvFile'
    }

    It 'names SearXNG in the installer''s next steps only when it is installed' {
        $script:EnvFile = Join-Path $TestDrive 'steps.env'
        $script:said = [Collections.Generic.List[string]]::new()
        Mock Write-Host { $script:said.Add([string]$Object) }
        Mock Get-ProviderConnection { 'connected' }

        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=config,searxng`nINSTALL_CHOICES_OFFERED=$AllNames`n" -NoNewline
        Show-NextSteps 'http://api'
        ($said -join "`n") | Should -BeLike '*SearXNG: switch it on for agents in Configuration -> Agents -> Web search*'

        $said.Clear()
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=config`nINSTALL_CHOICES_OFFERED=$AllNames`n" -NoNewline
        Show-NextSteps 'http://api'
        ($said -join "`n") | Should -Not -BeLike '*SearXNG*'
    }
}

Describe 'Recording the offered choices' {
    It 'adds names in the checklist order and keeps the ones of a later release' {
        $text = "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=management,future`n"

        $updated = Add-OfferedChoices $text @('devhub', 'flow')

        Get-EnvLineValue $updated 'INSTALL_CHOICES_OFFERED' | Should -Be 'management,flow,devhub,future'
    }

    It 'never lists a name twice' {
        $updated = Add-OfferedChoices "INSTALL_CHOICES_OFFERED=flow`n" @('flow', 'flow')

        Get-EnvLineValue $updated 'INSTALL_CHOICES_OFFERED' | Should -Be 'flow'
    }

    It 'writes the file only when something changed' {
        $file = Join-Path $TestDrive 'offered.env'
        Set-Content -Path $file -Value "INSTALL_CHOICES_OFFERED=flow`n" -NoNewline

        Save-OfferedChoices $file @('flow')
        (Get-Item $file).LastWriteTimeUtc | Should -BeLessThan ([DateTime]::UtcNow.AddMilliseconds(1))
        Save-OfferedChoices $file @('devhub')

        Get-EnvLineValue (Get-Content -Raw $file) 'INSTALL_CHOICES_OFFERED' | Should -Be 'flow,devhub'
    }
}

Describe 'The choices an update would ask about' {
    BeforeEach {
        $script:release = ConvertFrom-ChoicesJson '[
            { "Name": "management", "Kind": "app", "Title": "Management" },
            { "Name": "devhub", "Kind": "host", "Title": "DevHub" },
            { "Name": "newtool", "Kind": "option", "Title": "A tool the release adds" }
        ]'
    }

    It 'are the release''s choices the install was never asked about, not installed' {
        $text = "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=management,devhub`n"
        $new = @(Get-NewChoices $release $text)

        ($new | ForEach-Object Name) | Should -Be @('newtool')
        $new[0].Installed | Should -BeFalse
    }

    It 'never include a choice that was offered and declined' {
        $text = "COMPOSE_PROFILES=management`nINSTALL_CHOICES_OFFERED=$AllNames,newtool`n"

        Get-NewChoices $release $text | Should -BeNullOrEmpty
    }

    It 'include a choice the install has, not yet offered, marked installed' {
        $text = "COMPOSE_PROFILES=management,newtool`nINSTALL_CHOICES_OFFERED=management`n"
        $new = @(Get-NewChoices $release $text)

        ($new | ForEach-Object Name) | Should -Be @('devhub', 'newtool')
        ($new | ForEach-Object Installed) | Should -Be @($false, $true)
    }
}

Describe 'The SearXNG option' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive 'searxng.env'
        Set-Content -Path $EnvFile -Value $ExampleText -NoNewline
    }

    It 'is off in a fresh .env: no profile and an empty address' {
        Save-AppChoice @('management', 'flow')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow'
        $text | Should -Match '(?m)^SEARXNG_URL=\r?$'
    }

    It 'switches on with its profile and its address, when the checklist ticks it' {
        Save-AppChoice @('management', 'searxng')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,searxng'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -Be 'http://searxng:8080'
    }

    It 'switches off again, with an empty address the agent-runner reads as not installed' {
        Save-AppChoice @('management', 'searxng')
        Save-AppChoice @('management')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management'
        $text | Should -Match '(?m)^SEARXNG_URL=\r?$'
    }

    It 'is switched off in an .env from before it was a choice by writing the empty address, since unset means on' {
        Set-Content -Path $EnvFile -Value (New-LegacyText 'management,flow') -NoNewline

        Save-AppChoice @('management', 'flow')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow'
        $text | Should -Match '(?m)^SEARXNG_URL=\r?$'
    }

    It 'keeps an address someone else set when it is dropped' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,searxng`nSEARXNG_URL=http://my-searx:8080`nINSTALL_CHOICES_OFFERED=$AllNames`n" -NoNewline

        Save-AppChoice @('management')

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'SEARXNG_URL' | Should -Be 'http://my-searx:8080'
    }

    It 'has its container removed when it is off, and only then' {
        Mock Get-ComposeServices {
            param($arguments)
            if ($arguments -contains 'ps') { return @('db', 'web', 'searxng') }
            return @('db', 'web')
        }

        Get-UninstalledAppServicesWithContainer | Should -Be @('searxng')
    }

    It 'keeps its container while the profile is on' {
        Mock Get-ComposeServices {
            param($arguments)
            if ($arguments -contains 'ps') { return @('db', 'web', 'searxng') }
            return @('db', 'web', 'searxng')
        }

        Get-UninstalledAppServicesWithContainer | Should -BeNullOrEmpty
    }
}

Describe 'Adding and removing an app later with install.ps1' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive 'later.env'
        $script:AppsGiven = $false
        $script:ExistingInstall = $true
        $script:ChooseApps = $false
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,config,mcp,searxng`nSEARXNG_URL=http://searxng:8080`nINSTALL_CHOICES_OFFERED=$AllNames`n" -NoNewline
        Mock Write-Host {}
        Mock Test-AnswerPossible { $true }
        Mock Read-Host { '' }
    }

    It 'asks nothing of an install that was offered everything' {
        Mock Read-AppChecklist {}

        $names = Select-Apps

        $names | Should -Be @('management', 'flow', 'config', 'mcp', 'searxng')
        Should -Invoke Read-AppChecklist -Times 0
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp,searxng'
    }

    It 'shows the checklist with -ChooseApps and applies what was removed and what was added, with no flags' {
        $script:ChooseApps = $true
        Mock Read-AppChecklist { @('management', 'flow', 'config', 'mcp', 'sandbox', 'devhub') }

        $names = Select-Apps

        $text = Get-Content -Raw $EnvFile
        $names | Should -Be @('management', 'flow', 'config', 'mcp', 'sandbox', 'devhub')
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow,config,mcp,sandbox'
        $text | Should -Match '(?m)^SEARXNG_URL=\r?$'
        Get-EnvLineValue $text 'SANDBOX_URL' | Should -Be 'http://sandbox:3300'
    }

    It 'offers the checklist once for a choice that is new, then records it so it is never asked again' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,config,mcp`nINSTALL_CHOICES_OFFERED=management,flow,config,mcp,sandbox,browser,observability,searxng`n" -NoNewline
        Mock Read-AppChecklist { param($Current) $Current }

        Select-Apps | Out-Null
        Select-Apps | Out-Null

        Should -Invoke Read-AppChecklist -Times 1 -Exactly -ParameterFilter { ($New -join ',') -eq 'devhub' }
        Get-OfferedChoices (Get-Content -Raw $EnvFile) | Should -Be (Get-ChoiceNames)
    }

    It 'records nothing as offered when nobody could answer, so the next run asks' {
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,config,mcp`nINSTALL_CHOICES_OFFERED=management,flow,config,mcp,sandbox,browser,observability,searxng`n" -NoNewline
        Mock Test-AnswerPossible { $false }
        Mock Read-AppChecklist {}

        Select-Apps | Out-Null

        Should -Invoke Read-AppChecklist -Times 0
        Get-OfferedChoices (Get-Content -Raw $EnvFile) | Should -Not -Contain 'devhub'
    }

    It 'takes -Apps as the whole choice and records every choice as offered' {
        $script:AppsGiven = $true
        $script:RequestedApps = @('management', 'devhub')
        Mock Read-AppChecklist {}

        Select-Apps | Out-Null

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management'
        Get-OfferedChoices $text | Should -Be (Get-ChoiceNames)
    }

    It 'migrates an .env from before the record first, so SearXNG stays unless the user removes it' {
        Set-Content -Path $EnvFile -Value (New-LegacyText 'management,flow,config,mcp') -NoNewline
        Mock Read-AppChecklist { param($Current) $Current }

        $names = Select-Apps

        $names | Should -Be @('management', 'flow', 'config', 'mcp', 'searxng')
        Should -Invoke Read-AppChecklist -Times 1 -Exactly -ParameterFilter { ($New -join ',') -eq ((Get-ChoiceNames) -join ',') -and ($Current -join ',') -eq 'management,flow,config,mcp,searxng' }
    }
}
