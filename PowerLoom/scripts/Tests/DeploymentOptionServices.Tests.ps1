BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.AppContainers.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.Checkout.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.OptionServices.ps1')
}

Describe 'The option services a deploy recreates with the runner' {
    BeforeEach {
        $script:calls = [Collections.Generic.List[string]]::new()
        Mock Invoke-Compose { param($arguments) $script:calls.Add(($arguments -join ' ')) }
        Mock Write-Host {}
    }
    It 'names the sandbox and browser services the profiles enable, in the order they are recreated' {
        Mock Get-ComposeServices { @('db', 'sandbox', 'browser', 'sandbox-egress', 'browser-egress', 'docker-proxy', 'agent-runner') }

        Get-InstalledOptionServices | Should -Be @('sandbox-egress', 'sandbox', 'browser-egress', 'browser')
    }
    It 'names nothing for an option that is not installed' {
        Mock Get-ComposeServices { @('db', 'sandbox', 'sandbox-egress', 'docker-proxy', 'agent-runner') }

        Get-InstalledOptionServices | Should -Be @('sandbox-egress', 'sandbox')
    }
    It 'names nothing when no option is installed' {
        Mock Get-ComposeServices { @('db', 'web', 'agent-runner') }

        Get-InstalledOptionServices | Should -BeNullOrEmpty
    }
    It 'recreates them in one command, without their dependencies, waiting for them' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress', 'browser', 'browser-egress') }

        Restart-OptionServices

        $calls | Should -Be @('up -d --no-deps --wait sandbox-egress sandbox browser-egress browser')
    }
    It 'runs no compose command when no option is installed' {
        Mock Get-ComposeServices { @('db', 'web') }

        Restart-OptionServices

        $calls.Count | Should -Be 0
    }
    It 'builds the browser image, which has a Dockerfile of its own, and no other service' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress', 'browser', 'browser-egress') }
        Mock Build-MissingSandboxImage {}

        Build-OptionImages

        $calls | Should -Be @('build browser')
    }
    It 'builds the sandbox image only when the sandbox is installed' {
        Mock Get-ComposeServices { @('browser', 'browser-egress') }
        Mock Build-MissingSandboxImage {}

        Build-OptionImages

        Should -Invoke Build-MissingSandboxImage -Times 0
        $calls | Should -Be @('build browser')
    }
    It 'asks for the sandbox image when the sandbox is installed' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress') }
        Mock Build-MissingSandboxImage {}

        Build-OptionImages

        Should -Invoke Build-MissingSandboxImage -Times 1
        $calls.Count | Should -Be 0
    }
}
Describe 'The sandbox image of a stack' {
    BeforeEach {
        Mock Read-DeploymentJson { @{ name = 'powerloom'; services = @{ sandbox = @{ environment = @{ IMAGE_TAG = 'live' } } } } }
        Mock Write-Host {}
    }
    It 'is named after the compose project and the tag, as sandbox-images.json names it' {
        Get-SandboxImageName | Should -Be 'powerloom-sandbox:live'
    }
    It 'is left alone when it exists' {
        Mock docker { $global:LASTEXITCODE = 0 }
        Mock cmd { throw 'must not build' }

        Build-MissingSandboxImage

        Should -Invoke cmd -Times 0
    }
    It 'is built from Dockerfile.sandbox when it does not exist' {
        Mock docker { $global:LASTEXITCODE = 1 }
        Mock cmd { $script:build = "$args"; $global:LASTEXITCODE = 0 }

        Build-MissingSandboxImage

        $script:build | Should -BeLike '*docker build -t powerloom-sandbox:live - < *Dockerfile.sandbox*'
    }
    It 'fails the deployment when the build fails' {
        Mock docker { $global:LASTEXITCODE = 1 }
        Mock cmd { $global:LASTEXITCODE = 1 }

        { Build-MissingSandboxImage } | Should -Throw '*failed*'
    }
}
Describe 'The open chat sandboxes and browser sessions' {
    BeforeEach {
        $script:running = $true
        $script:execExit = 0
        $script:answers = @{}
        $script:execCalls = [Collections.Generic.List[string]]::new()
        Mock Test-ServiceRunning { $script:running }
        Mock docker {
            $script:execCalls.Add(($args -join ' '))
            $global:LASTEXITCODE = $script:execExit
            $service = $args[3]

            return $script:answers[$service]
        }
    }
    It 'lists the sandboxes and browser cases that have not expired' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress', 'browser', 'browser-egress') }
        $future = [DateTimeOffset]::UtcNow.AddMinutes(30).ToString('o')
        $past = [DateTimeOffset]::UtcNow.AddMinutes(-30).ToString('o')
        $script:answers['sandbox'] = ConvertTo-Json -Compress @(@{ id = 'a'; owner = 'powerloom-chat-1'; expiresAt = $future }, @{ id = 'b'; owner = 'powerloom-run-2'; expiresAt = $past })
        $script:answers['browser'] = ConvertTo-Json -Compress @(, @{ owner = 'powerloom-chat-3'; case = 'x'; expiresAt = $future })

        $sessions = Get-OpenOptionSessions

        $sessions.Count | Should -Be 2
        $sessions[0] | Should -BeLike 'sandbox powerloom-chat-1, until *'
        $sessions[1] | Should -BeLike 'browser case powerloom-chat-3, until *'
    }
    It 'lists nothing for a service that is not running and does not exec into it' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress') }
        $script:running = $false

        Get-OpenOptionSessions | Should -BeNullOrEmpty

        $execCalls.Count | Should -Be 0
    }
    It 'asks nothing of an option that is not installed' {
        Mock Get-ComposeServices { @('db') }

        Get-OpenOptionSessions | Should -BeNullOrEmpty
        $execCalls.Count | Should -Be 0
    }
    It 'stops the deployment when a running service cannot answer, rather than guess that nothing is open' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress') }
        $script:execExit = 1

        { Get-OpenOptionSessions } | Should -Throw '*no safe restart*'
    }
    It 'lists an empty registry as no sessions' {
        Mock Get-ComposeServices { @('sandbox', 'sandbox-egress') }
        $script:answers['sandbox'] = '[]'

        Get-OpenOptionSessions | Should -BeNullOrEmpty
    }
}
