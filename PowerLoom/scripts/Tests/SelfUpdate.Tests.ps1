BeforeAll {
    $scripts = Join-Path $PSScriptRoot '..'

    # The scripts' functions only, without running the scripts; dot-sourced here so the tests see them.
    function Get-ScriptFunctions([string]$Path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)

        return $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) }
    }

    . (Join-Path $scripts 'Deployment.Apps.ps1')
    . (Join-Path $scripts 'Deployment.Host.ps1')
    . (Join-Path $scripts 'Deployment.AppContainers.ps1')
    . (Join-Path $scripts 'Deployment.Release.ps1')
    . (Join-Path $scripts 'Deployment.ShippedSkills.ps1')
    . (Join-Path $scripts 'Deployment.SkillEdits.ps1')
    . (Join-Path $scripts 'Deployment.UpdateSchedule.ps1')
    . (Join-Path $scripts 'Install.Updater.ps1')
    . (Join-Path $scripts 'Deployment.Maintenance.ps1')
    . (Join-Path $scripts 'Deployment.OptionServices.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseNotes.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseVersion.ps1')
    . (Join-Path $scripts 'Deployment.UpdateChoices.ps1')

    foreach ($script in @('deploy-web.ps1', 'Update-PowerLoom.ps1', 'install.ps1', 'Register-UpdateTask.ps1')) {
        foreach ($function in Get-ScriptFunctions (Join-Path $scripts $script)) {
            . $function
        }
    }

    # The database backup runs in a container; the tests of an update take it as made (the Describe below tests it).
    Mock Invoke-DatabaseBackup { Join-Path $TestDrive 'backups/powerloom-20261201-1200.dump' }
    # A worked update registers the scheduled task again; the tests of an update leave the PC's scheduler alone.
    Mock Update-UpdateTaskRegistration {}

    $env:GIT_AUTHOR_NAME = 'test'; $env:GIT_AUTHOR_EMAIL = 'test@example.com'
    $env:GIT_COMMITTER_NAME = 'test'; $env:GIT_COMMITTER_EMAIL = 'test@example.com'
    # A skill folder named in another language: git quotes such names unless told not to.
    $script:ForeignSkill = "skills/r$([char]0xE9)vision $([char]0xFC)ber/SKILL.md"
    $script:MigrationPath = 'src/PowerLoom.Persistence/Migrations'

    function Invoke-TestGit([string]$Root, [string[]]$Arguments) {
        git -C $Root -c core.autocrlf=false @Arguments 2>&1 | Out-Null

        if ($LASTEXITCODE -ne 0) {
            throw "git $Arguments failed in $Root"
        }
    }

    function Set-TestFile([string]$Root, [string]$Path, [string]$Text) {
        $file = Join-Path $Root $Path

        New-Item -ItemType Directory -Force (Split-Path -Parent $file) | Out-Null
        [IO.File]::WriteAllText($file, $Text)
    }

    function Get-TestFile([string]$Root, [string]$Path) {
        $file = Join-Path $Root $Path

        if (-not (Test-Path -LiteralPath $file)) {
            return $null
        }

        return [IO.File]::ReadAllText($file)
    }

    function Save-TestCommit([string]$Root, [string]$Message) {
        Invoke-TestGit $Root @('add', '-A')
        Invoke-TestGit $Root @('commit', '-qm', $Message)
    }

    function New-Migration([string]$Up, [string]$Down) {
        return "public partial class M : Migration`n{`n    protected override void Up(MigrationBuilder migrationBuilder)`n    {`n        $Up`n    }`n`n    protected override void Down(MigrationBuilder migrationBuilder)`n    {`n        $Down`n    }`n}"
    }

    # origin (default branch main) with a release branch; an install on release; then a release that changes skill a, the
    # foreign-named skill and app.txt, adds skill c and two migrations (one only adds, one drops a column). Returns the
    # install's PowerLoom folder and the two commits.
    function New-ReleaseRepos([string]$Folder) {
        $origin = Join-Path $Folder 'origin.git'
        $seed = Join-Path $Folder 'seed'
        $installed = Join-Path $Folder 'installed'

        New-Item -ItemType Directory -Force $Folder | Out-Null
        Invoke-TestGit $Folder @('init', '-q', '--bare', '-b', 'main', $origin)
        Invoke-TestGit $Folder @('clone', '-q', $origin, $seed)
        Set-TestFile $seed 'PowerLoom/skills/a/SKILL.md' 'a shipped 1'
        Set-TestFile $seed 'PowerLoom/skills/b/SKILL.md' 'b shipped 1'
        Set-TestFile $seed "PowerLoom/$ForeignSkill" 'foreign shipped 1'
        Set-TestFile $seed 'PowerLoom/app.txt' 'v1'
        Save-TestCommit $seed 'first'
        Invoke-TestGit $seed @('push', '-q', 'origin', 'main', 'main:release')
        Invoke-TestGit $Folder @('clone', '-q', '-b', 'release', $origin, $installed)
        $previous = (git -C $installed rev-parse HEAD)
        Set-TestFile $seed 'PowerLoom/skills/a/SKILL.md' 'a shipped 2'
        Set-TestFile $seed 'PowerLoom/skills/c/SKILL.md' 'c shipped'
        Set-TestFile $seed "PowerLoom/$ForeignSkill" 'foreign shipped 2'
        Set-TestFile $seed 'PowerLoom/app.txt' 'v2'
        Set-TestFile $seed "PowerLoom/$MigrationPath/20270101000000_AddNotes.cs" (New-Migration 'migrationBuilder.CreateTable(name: "note");' 'migrationBuilder.DropTable(name: "note");')
        Set-TestFile $seed "PowerLoom/$MigrationPath/20270102000000_DropTitle.cs" (New-Migration 'migrationBuilder.DropColumn(name: "title", table: "pbi");' 'migrationBuilder.AddColumn<string>(name: "title", table: "pbi");')
        Save-TestCommit $seed 'second'
        Invoke-TestGit $seed @('push', '-q', 'origin', 'HEAD:release')

        return @{ Root = Join-Path $installed 'PowerLoom'; Previous = $previous; Latest = (git -C $seed rev-parse HEAD) }
    }

    # New-ReleaseRepos, plus a clone on main whose main has a commit the release branch doesn't, so main isn't its ancestor.
    function New-MainRepos([string]$Folder) {
        $release = New-ReleaseRepos $Folder
        $seed = Join-Path $Folder 'seed'
        $installed = Join-Path $Folder 'on-main'

        Invoke-TestGit $seed @('switch', '-q', '-c', 'main-work', 'origin/main')
        Set-TestFile $seed 'PowerLoom/main-only.txt' 'only on main'
        Save-TestCommit $seed 'main only'
        Invoke-TestGit $seed @('push', '-q', 'origin', 'HEAD:main')
        Invoke-TestGit $Folder @('clone', '-q', '-b', 'main', (Join-Path $Folder 'origin.git'), $installed)

        return @{ Root = Join-Path $installed 'PowerLoom'; Main = (git -C $installed rev-parse HEAD); Latest = $release.Latest }
    }

    function New-DeadProcessRecord([hashtable]$Values) {
        return ($Values + @{ pid = 999999; started = 1 }) | ConvertTo-Json
    }
}

Describe 'Waiting for agent runs before recreating' {
    BeforeEach {
        $script:WithApi = $true; $script:WithRunner = $true; $script:Force = $false
        $script:WaitForRuns = $true; $script:WaitMinutes = 5; $IdlePollSeconds = 0
        $script:BuildOnly = $false; $script:SkipBuild = $false; $script:RollbackOnFailure = $false
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        $script:events = [Collections.Generic.List[string]]::new()
        $script:busyPolls = 2
        $script:openSessions = 0
        Mock Invoke-WithShippedSkills { param($Action) & $Action }
        Mock Invoke-Compose { param($arguments) $script:events.Add(($arguments -join ' ')) }
        Mock Show-RunningRuns {}
        Mock Get-ServicesWithoutContainer { @() }
        Mock Get-OpenOptionSessions { if ($script:openSessions -gt 0) { $script:openSessions--; return @('sandbox chat-1, until later') }; return @() }
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }
        Mock Get-InstalledOptionServices { @() }
        Mock Get-EnabledOptionValues { @() }
        Mock Remove-UninstalledAppContainers {}
        Mock Test-RunnerHasServiceToken { $true }
        Mock Show-OpenOptionSessions {}
        Mock Build-OptionImages { $script:events.Add('build options') }
        Mock Restart-OptionServices { $script:events.Add('restart options') }
        Mock Write-Host {}
        Mock Get-RunningRuns { if ($script:busyPolls -gt 0) { $script:busyPolls--; return @('7 design') }; return @() }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 200; body = @{ owner = $Owner; running = $null } } }
    }
    It 'polls until the runs have finished, then recreates and releases the lease' {
        Invoke-Deployment

        # The lease, then a renewal per poll: two busy, one idle.
        @($events | Where-Object { $_ -eq 'PUT' }).Count | Should -Be 4
        $events | Should -Contain 'up -d --no-deps --wait agent-runner'
        $events[-1] | Should -Be 'DELETE'
    }
    It 'also waits for open chat sandboxes and browser sessions' {
        $script:busyPolls = 0; $script:openSessions = 2

        Invoke-Deployment

        @($events | Where-Object { $_ -eq 'PUT' }).Count | Should -Be 4
        $events | Should -Contain 'restart options'
    }
    It 'gives up after the wait without recreating anything' {
        $script:WaitMinutes = 0; $script:busyPolls = 100

        { Invoke-Deployment } | Should -Throw '*still open after 0 minutes*'
        @($events | Where-Object { $_ -like 'up *' }).Count | Should -Be 0
        $events[-1] | Should -Be 'DELETE'
    }
}

Describe 'The runner lease file' {
    BeforeEach {
        $script:WithApi = $true; $script:WithRunner = $true; $script:Force = $false; $script:WaitForRuns = $false
        $script:BuildOnly = $false; $script:SkipBuild = $false; $script:RollbackOnFailure = $false
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        $script:calls = [Collections.Generic.List[string]]::new()
        $script:events = [Collections.Generic.List[string]]::new()
        Mock Invoke-WithShippedSkills { param($Action) & $Action }
        Mock Invoke-Compose {}
        Mock Show-RunningRuns {}
        Mock Get-RunningRuns { @() }
        Mock Get-ServicesWithoutContainer { @() }
        Mock Get-OpenOptionSessions { @() }
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }
        Mock Get-InstalledOptionServices { @() }
        Mock Get-EnabledOptionValues { @() }
        Mock Remove-UninstalledAppContainers {}
        Mock Test-RunnerHasServiceToken { $true }
        Mock Show-OpenOptionSessions {}
        Mock Build-OptionImages { $script:events.Add('build options') }
        Mock Restart-OptionServices { $script:events.Add('restart options') }
        Mock Write-Host {}
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:calls.Add("$Method $Owner"); @{ status = 200; body = @{ owner = $Owner; running = $null } } }
    }
    It 'of a killed deployment is released before the next deployment takes its own' {
        Set-Content $DeploymentLeaseFile (New-DeadProcessRecord @{ owner = 'dead-owner' })

        Invoke-Deployment -WarningAction SilentlyContinue

        $calls[0] | Should -Be 'DELETE dead-owner'
        $calls[1] | Should -BeLike 'PUT *'
        Test-Path $DeploymentLeaseFile | Should -BeFalse
    }
    It 'of a deployment that still runs makes this one refuse without touching the runner' {
        $started = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks
        @{ owner = 'live-owner'; pid = $PID; started = $started } | ConvertTo-Json | Set-Content $DeploymentLeaseFile

        { Invoke-Deployment } | Should -Throw "*holds the runner's lease: process $PID*close that window*"

        @($calls | Where-Object { $_ -like 'PUT *' }).Count | Should -Be 0
        (Get-Content -Raw $DeploymentLeaseFile | ConvertFrom-Json).owner | Should -Be 'live-owner'
    }
    It 'is written only once the lease is held' {
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:calls.Add("$Method $Owner"); @{ status = 409; body = @{} } }

        { Invoke-Deployment } | Should -Throw '*maintenance was not acquired*'

        Test-Path $DeploymentLeaseFile | Should -BeFalse
    }
    It 'stays recorded when its release fails, for the next deployment' {
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) if ($Method -eq 'DELETE') { throw 'runner gone' }; @{ status = 200; body = @{ owner = $Owner } } }

        { Invoke-Deployment } | Should -Throw '*runner gone*'

        (Get-Content -Raw $DeploymentLeaseFile | ConvertFrom-Json).pid | Should -Be $PID
    }
    It 'is dropped without claiming a release when another owner holds the lease' {
        Set-Content $DeploymentLeaseFile (New-DeadProcessRecord @{ owner = 'dead-owner' })
        Mock Invoke-RunnerMaintenance { @{ status = 409; body = @{} } }

        $warnings = Clear-StaleDeploymentLease 3>&1

        @($warnings | Where-Object { "$_" -like '*released*' }).Count | Should -Be 0
        Test-Path $DeploymentLeaseFile | Should -BeFalse
    }
    It 'treats a process whose start time can''t be read as another one' {
        $denied = [pscustomobject]@{} | Add-Member -PassThru ScriptProperty StartTime { throw [ComponentModel.Win32Exception]::new(5) }
        Mock Get-Process { $denied }

        Test-ProcessAlive 4 1 | Should -BeFalse
    }
}

Describe 'Going back to the previous images' {
    BeforeEach {
        $script:WithApi = $true; $script:WithRunner = $true; $script:Force = $false; $script:WaitForRuns = $false
        $script:BuildOnly = $false; $script:SkipBuild = $false; $script:RollbackOnFailure = $true
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        $PreviousImagesFile = Join-Path $TestDrive 'previous-images.json'
        Remove-Item -LiteralPath $PreviousImagesFile -ErrorAction SilentlyContinue
        $script:events = [Collections.Generic.List[string]]::new()
        $script:failures = @{}
        Mock Invoke-WithShippedSkills { param($Action) $script:events.Add('shipped skills from git'); & $Action }
        Mock Get-ComposeServices { @('powerloom', 'web', 'flow', 'config', 'mcp', 'agent-runner', 'db') }
        Mock Invoke-Compose { param($arguments) $line = $arguments -join ' '; $script:events.Add($line); if ($script:failures[$line]) { $script:failures.Remove($line); throw "$line failed" } }
        Mock Show-RunningRuns {}
        Mock Get-RunningRuns { @() }
        Mock Get-ServicesWithoutContainer { @() }
        Mock Get-OpenOptionSessions { @() }
        Mock Get-InstalledAppServices { @('web', 'flow', 'config', 'mcp') }
        Mock Get-InstalledOptionServices { @() }
        Mock Get-EnabledOptionValues { @() }
        Mock Remove-UninstalledAppContainers {}
        Mock Test-RunnerHasServiceToken { $true }
        Mock Show-OpenOptionSessions {}
        Mock Build-OptionImages { $script:events.Add('build options') }
        Mock Restart-OptionServices { $script:events.Add('restart options') }
        Mock Write-Host {}
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 200; body = @{ owner = $Owner; running = $null } } }
    }
    It 'keeps the running images before building and restores them when a build fails' {
        Mock Save-RunningImages { $script:events.Add('save images') }
        Mock Restore-SavedImages { $script:events.Add('restore images'); $true }
        $script:failures['build agent-runner'] = $true

        { Invoke-Deployment } | Should -Throw '*build agent-runner failed*'

        $events[0] | Should -Be 'save images'
        $events[-1] | Should -Be 'restore images'
        $events | Should -Not -Contain 'PUT'
    }
    It 'recreates what it had recreated on the previous images, inside the lease' {
        Mock Restore-SavedImages { $script:events.Add('restore images'); $true }
        Mock Save-RunningImages {}
        $script:failures['up -d --no-deps --wait agent-runner'] = $true

        { Invoke-Deployment -WarningAction SilentlyContinue } | Should -Throw '*agent-runner failed*'

        $restore = $events.IndexOf('restore images')
        $restore | Should -BeGreaterThan $events.IndexOf('up -d --no-deps --wait agent-runner')
        $events[$restore + 1] | Should -Be 'up -d --no-deps --wait powerloom web flow config mcp agent-runner'
        $events[-1] | Should -Be 'DELETE'
    }
    It 'builds the API with the skills from git, only with -BuildOnly, and recreates only with -SkipBuild' {
        Mock Save-RunningImages { $script:events.Add('save images') }
        $script:BuildOnly = $true
        Invoke-Deployment
        $built = @($events)

        $events.Clear(); $script:BuildOnly = $false; $script:SkipBuild = $true; $script:RollbackOnFailure = $false
        Invoke-Deployment

        $built | Should -Be @('save images', 'shipped skills from git', 'build powerloom', 'build agent-runner', 'build options')
        @($events | Where-Object { $_ -like 'build *' }).Count | Should -Be 0
        $events | Should -Contain 'up -d --no-deps --wait powerloom'
    }
    It 'saves and restores only the services that had a container' {
        $script:tags = [Collections.Generic.List[string]]::new()
        Mock Get-RunningImage { param($Service) if ($Service -eq 'powerloom') { @{ Service = 'powerloom'; Name = 'powerloom-powerloom'; Id = 'sha256:old-api' } } }
        Mock Invoke-Docker { param($Arguments) $script:tags.Add(($Arguments -join ' ')) }
        Mock Get-ImageId { 'sha256:new' }

        Save-RunningImages -WarningAction SilentlyContinue
        $moved = Restore-SavedImages

        $moved | Should -BeTrue
        $tags | Should -Be @('image tag sha256:old-api powerloom-powerloom:previous', 'image tag sha256:old-api powerloom-powerloom')
    }
    It 'asks compose to match the old configuration even when no image moved' {
        Mock Restore-SavedImages { $false }

        Restore-PreviousDeployment

        $events | Should -Contain 'up -d --no-deps --wait powerloom web flow config mcp agent-runner'
    }
    It 'recreates the deployment''s services when an image went back' {
        Mock Restore-SavedImages { $true }
        Set-Content $PreviousImagesFile '[]'

        Restore-PreviousDeployment

        $events | Should -Contain 'up -d --no-deps --wait powerloom web flow config mcp agent-runner'
        Test-Path $PreviousImagesFile | Should -BeFalse
    }
    It 'keeps the images of the option services built from their own Dockerfile too' {
        Mock Get-EnabledOptionValues { param($Property) if ($Property -eq 'Build') { @('browser') } }

        Get-RollbackServices | Should -Be @('powerloom', 'agent-runner', 'browser')
    }
    It 'goes back at once when the runner''s job runs on the image it had' {
        Mock Restore-SavedImages { $true }
        Mock Get-RunningImage { @{ Service = 'agent-runner'; Name = 'powerloom-app'; Id = 'sha256:old' } }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 200; body = @{ owner = $Owner; running = 'AT-1' } } }
        Set-Content $PreviousImagesFile '[{"Service":"agent-runner","Name":"powerloom-app","Id":"sha256:old"}]'

        $busy = @(Restore-PreviousDeploymentSafely)

        $busy.Count | Should -Be 0
        $events | Should -Contain 'up -d --no-deps --wait powerloom web flow config mcp agent-runner'
        $events[-1] | Should -Be 'DELETE'
        Test-Path $DeploymentLeaseFile | Should -BeFalse
    }
    It 'lets a changed runner finish its job under a kept, recorded lease, with the services the runs need' {
        Mock Restore-SavedImages { $true }
        Mock Get-RunningImage { @{ Service = 'agent-runner'; Name = 'powerloom-app'; Id = 'sha256:new' } }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 200; body = @{ owner = $Owner; running = 'AT-1' } } }
        Set-Content $PreviousImagesFile '[{"Service":"agent-runner","Name":"powerloom-app","Id":"sha256:old"}]'

        $busy = Restore-PreviousDeploymentSafely

        $busy | Should -Be (Get-RunServices)
        $events | Should -Contain 'up -d --no-deps --wait web flow config mcp'
        $events | Should -Not -Contain 'DELETE'
        (Get-Content -Raw $DeploymentLeaseFile | ConvertFrom-Json).pid | Should -Be $PID
        Test-Path $PreviousImagesFile | Should -BeTrue
    }
    It 'stops waiting for a changed runner when told to: the runner stays as it is and its lease is released' {
        Mock Restore-SavedImages { $true }
        Mock Get-RunningImage { @{ Service = 'agent-runner'; Name = 'powerloom-app'; Id = 'sha256:new' } }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 200; body = @{ owner = $Owner; running = 'AT-1' } } }
        Set-Content $PreviousImagesFile '[{"Service":"agent-runner","Name":"powerloom-app","Id":"sha256:old"}]'

        $busy = Restore-PreviousDeploymentSafely -StopWaiting

        $busy | Should -Be (Get-RunServices)
        $events | Should -Contain 'up -d --no-deps --wait web flow config mcp'
        $events[-1] | Should -Be 'DELETE'
        Test-Path $DeploymentLeaseFile | Should -BeFalse
        Test-Path $PreviousImagesFile | Should -BeTrue
    }
    It 'takes over the lease a rollback or deployment that has ended left behind' {
        Mock Restore-SavedImages { $false }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add("$Method $Owner"); @{ status = 200; body = @{ owner = $Owner; running = $null } } }
        Set-Content $DeploymentLeaseFile (New-DeadProcessRecord @{ owner = 'kept-owner' })

        Restore-PreviousDeploymentSafely | Out-Null

        $events | Should -Contain 'PUT kept-owner'
        $events | Should -Contain 'DELETE kept-owner'
        Test-Path $DeploymentLeaseFile | Should -BeFalse
    }
    It 'only warns when its lease can''t be released, keeping its result' {
        Mock Restore-SavedImages { $true }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) if ($Method -eq 'DELETE') { throw 'runner restarting' }; @{ status = 200; body = @{ owner = $Owner; running = $null } } }

        $warnings = @(Restore-PreviousDeploymentSafely 3>&1 | Where-Object { $_ -is [Management.Automation.WarningRecord] })

        "$warnings" | Should -BeLike '*not released*runner restarting*'
        Test-Path $DeploymentLeaseFile | Should -BeTrue
    }
    It 'asks the runner for its job when another owner holds the lease' {
        Mock Restore-SavedImages { $true }
        Mock Get-RunnerJob { 'AT-2' }
        Mock Get-RunningImage { @{ Service = 'agent-runner'; Name = 'powerloom-app'; Id = 'sha256:new' } }
        Mock Invoke-RunnerMaintenance { param($Method, $Owner) $script:events.Add($Method); @{ status = 409; body = @{} } }
        Set-Content $PreviousImagesFile '[{"Service":"agent-runner","Name":"powerloom-app","Id":"sha256:old"}]'

        $busy = Restore-PreviousDeploymentSafely

        $busy | Should -Be (Get-RunServices)
        $events | Should -Contain 'up -d --no-deps --wait web flow config mcp'
        $events | Should -Not -Contain 'DELETE'
    }
    It 'goes back when the runner can''t be asked at all' {
        Mock Restore-SavedImages { $true }
        Mock Get-RunnerJob { $null }
        Mock Invoke-RunnerMaintenance { throw 'runner down' }

        Restore-PreviousDeploymentSafely -WarningAction SilentlyContinue | Out-Null

        $events | Should -Contain 'up -d --no-deps --wait powerloom web flow config mcp agent-runner'
    }
    It 'recreates only the services the checkout''s compose file defines' {
        Mock Restore-SavedImages { $false }
        Mock Get-ComposeServices { @('powerloom', 'agent-runner', 'db') }

        Restore-PreviousDeployment

        $events | Should -Contain 'up -d --no-deps --wait powerloom agent-runner'
    }
    It 'removes the release''s leftover containers going back to another branch, unless the runner keeps it waiting' {
        Mock Restore-SavedImages { $false }

        Restore-PreviousDeployment -RemoveOrphans | Out-Null
        Restore-PreviousDeployment @('agent-runner') -RemoveOrphans | Out-Null

        $events[0] | Should -Be 'up -d --no-deps --wait --remove-orphans powerloom web flow config mcp agent-runner'
        $events[1] | Should -Not -BeLike '*--remove-orphans*'
    }
    It 'names the previous image after the running image without its tag' -ForEach @(
        @{ Image = 'powerloom-app'; Previous = 'powerloom-app:previous' },
        @{ Image = 'powerloom-app:live'; Previous = 'powerloom-app:previous' },
        @{ Image = 'registry:5000/team/api:1.2'; Previous = 'registry:5000/team/api:previous' }
    ) {
        Get-PreviousTag $Image | Should -Be $Previous
    }
}

Describe 'Building with the skills from git' {
    It 'puts back a SHIPPED_SKILLS_CONTEXT the caller had set' {
        $exported = Join-Path $TestDrive 'exported'
        New-Item -ItemType Directory -Force $exported | Out-Null
        Mock Export-ShippedSkills { $exported }
        $env:SHIPPED_SKILLS_CONTEXT = 'C:/callers/skills'

        try {
            $inside = Invoke-WithShippedSkills { $env:SHIPPED_SKILLS_CONTEXT }
            $after = $env:SHIPPED_SKILLS_CONTEXT
        }
        finally {
            Remove-Item Env:SHIPPED_SKILLS_CONTEXT -ErrorAction SilentlyContinue
        }

        $inside | Should -Be $exported
        $after | Should -Be 'C:/callers/skills'
    }
    It 'falls back to the skills folder in an install without git' {
        $script:PowerLoomRoot = Join-Path $TestDrive 'no-git'
        New-Item -ItemType Directory -Force $PowerLoomRoot | Out-Null
        Mock Invoke-WithShippedSkills {}
        Mock docker {}

        Invoke-StackBuild -WarningAction SilentlyContinue

        Test-GitCheckout $PowerLoomRoot | Should -BeFalse
        Should -Invoke Invoke-WithShippedSkills -Times 0
        Should -Invoke docker -Times 1 -ParameterFilter { ($args -join ' ') -eq 'compose up -d --build' }
    }
}

Describe 'The skills an image ships' {
    It 'come from the commit in git: no edit, no new skill and every file name as it is' {
        $repos = New-ReleaseRepos (Join-Path $TestDrive 'export')
        Set-TestFile $repos.Root 'skills/a/SKILL.md' 'a edited'
        Set-TestFile $repos.Root 'skills/new/SKILL.md' 'made on the Skills page'

        $folder = Export-ShippedSkills $repos.Root

        try {
            Get-TestFile $folder 'a/SKILL.md' | Should -Be 'a shipped 1'
            Get-TestFile $folder ($ForeignSkill -replace '^skills/', '') | Should -Be 'foreign shipped 1'
            Test-Path (Join-Path $folder 'new') | Should -BeFalse
            Get-Content -Raw (Join-Path $folder '.shipped-from-git') | Should -BeLike "$(git -C $repos.Root rev-parse HEAD)*"
        }
        finally {
            Remove-Item -Recurse -Force $folder
        }
    }
    It 'leave nothing behind when git can''t export them' {
        $repos = New-ReleaseRepos (Join-Path $TestDrive 'export-fails')
        Invoke-TestGit (Split-Path -Parent $repos.Root) @('rm', '-rq', 'PowerLoom/skills')
        Invoke-TestGit (Split-Path -Parent $repos.Root) @('commit', '-qm', 'no skills')
        $before = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'powerloom-shipped-skills-*').Count

        { Export-ShippedSkills $repos.Root } | Should -Throw '*git archive*'

        @(Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'powerloom-shipped-skills-*').Count | Should -Be $before
    }
}

Describe 'Updating a release checkout' {
    BeforeEach {
        $repos = New-ReleaseRepos (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
        $script:PowerLoomRoot = $repos.Root
        $script:Branch = 'release'; $script:VerifySignatures = $false
        $script:LogFolder = Join-Path $repos.Root 'logs'
        $script:PendingFile = Join-Path $LogFolder 'update-pending.json'
        $script:MaxPendingAge = New-TimeSpan -Hours 7
        $script:WaitMinutes = 240
        $PreviousImagesFile = Join-Path $LogFolder 'previous-images.json'
        $script:ReportAttempts = 3; $script:ReportRetrySeconds = 0; $script:UpdaterToken = 'token'
        $script:reports = [Collections.Generic.List[string]]::new()
        Mock Send-Report { param($path, $body) $script:reports.Add("$path $($body.phase) $($body.message)") }
        Mock Invoke-Build {}
        Mock Invoke-Recreate {}
        Mock Restore-PreviousDeploymentSafely { $script:reports.Add('images restored') }
        Mock Write-Host {}
    }
    It 'keeps the Skills page''s edits the release doesn''t touch, without moving them' {
        Set-TestFile $repos.Root 'skills/b/SKILL.md' 'b edited'
        Set-TestFile $repos.Root 'skills/new/SKILL.md' 'made on the Skills page'

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Latest
        Get-TestFile $PowerLoomRoot 'skills/a/SKILL.md' | Should -Be 'a shipped 2'
        Get-TestFile $PowerLoomRoot 'skills/b/SKILL.md' | Should -Be 'b edited'
        Get-TestFile $PowerLoomRoot 'skills/new/SKILL.md' | Should -Be 'made on the Skills page'
        $reports | Should -Contain "/api/update/progress idle Updated to $($repos.Latest.Substring(0, 7))."
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'stops with nothing changed when an edit collides with the release' -ForEach @(
        @{ Case = 'edited'; Path = 'skills/a/SKILL.md' },
        @{ Case = 'deleted'; Path = 'skills/a/SKILL.md' },
        @{ Case = 'new where the release adds one'; Path = 'skills/c/SKILL.md' }
    ) {
        if ($Case -eq 'deleted') {
            Remove-Item (Join-Path $repos.Root $Path)
        }
        else {
            Set-TestFile $repos.Root $Path 'edited here'
        }

        $before = Get-TestFile $repos.Root $Path

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        Get-TestFile $PowerLoomRoot $Path | Should -Be $before
        Get-TestFile $PowerLoomRoot 'app.txt' | Should -Be 'v1'
        Should -Invoke Invoke-Build -Times 0
        Should -Invoke Restore-PreviousDeploymentSafely -Times 0
        $reports[-1] | Should -BeLike "*failed*stopped before changing anything*$($Path -replace '^skills/', '')*"
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'names a colliding skill file in another language as it is' {
        Set-TestFile $repos.Root $ForeignSkill 'edited here'

        Invoke-Update (Get-ReleaseCheck)

        $reports[-1].Contains(($ForeignSkill -replace '^skills/', '')) | Should -BeTrue
        Get-TestFile $PowerLoomRoot $ForeignSkill | Should -Be 'edited here'
    }
    It 'counts an edit of a file the release renames as a collision' {
        $seed = Join-Path (Split-Path -Parent (Split-Path -Parent $repos.Root)) 'seed'
        Invoke-TestGit $seed @('mv', 'PowerLoom/skills/b/SKILL.md', 'PowerLoom/skills/b2.md')
        Invoke-TestGit $seed @('commit', '-qm', 'rename b')
        Invoke-TestGit $seed @('push', '-q', 'origin', 'HEAD:release')
        Set-TestFile $repos.Root 'skills/b/SKILL.md' 'b edited'
        $check = Get-ReleaseCheck

        Get-SkillCollisions $PowerLoomRoot $check.latestCommit | Should -Contain 'skills/b/SKILL.md'
    }
    It 'keeps the marker and says what to do when the checkout can''t go back' {
        $check = Get-ReleaseCheck
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $check.currentCommit; target = $check.latestCommit; written = [DateTime]::UtcNow.Ticks })
        Merge-Release $check.latestCommit
        Set-TestFile $repos.Root 'skills/a/SKILL.md' 'edited during the wait'

        $goOn = Resume-CutOffUpdate

        $goOn | Should -BeFalse
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Latest
        Get-TestFile $PowerLoomRoot 'skills/a/SKILL.md' | Should -Be 'edited during the wait'
        Should -Invoke Restore-PreviousDeploymentSafely -Times 0
        $reports[-1] | Should -BeLike "*could not move its checkout back*skills/a/SKILL.md*git reset --keep $($check.currentCommit)*"
        Test-Path $PendingFile | Should -BeTrue
    }
    It 'keeps the marker when a git command left its lock behind' {
        $check = Get-ReleaseCheck
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $check.currentCommit; target = $check.latestCommit; written = [DateTime]::UtcNow.Ticks })
        $lock = Join-Path $PowerLoomRoot (git -C $PowerLoomRoot rev-parse --git-path index.lock)
        Set-Content -LiteralPath $lock ''

        try {
            Resume-CutOffUpdate | Should -BeFalse
        }
        finally {
            Remove-Item -LiteralPath $lock
        }

        $reports[-1] | Should -BeLike '*left its lock behind*'
        Test-Path $PendingFile | Should -BeTrue
    }
    It 'counts an updater alive past the longest update as cut off' {
        $started = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks
        $written = [DateTime]::UtcNow.AddHours(-8).Ticks
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (@{ previous = $repos.Previous; target = $repos.Latest; pid = $PID; started = $started; written = $written } | ConvertTo-Json)

        Resume-CutOffUpdate | Should -BeTrue

        $reports[-1] | Should -BeLike '*was cut off*Try again.'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'moves the checkout back, restores the images and keeps the edits when the recreation fails' {
        Set-TestFile $repos.Root 'skills/b/SKILL.md' 'b edited'
        Mock Invoke-Recreate { throw 'up powerloom failed' }

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        Get-TestFile $PowerLoomRoot 'app.txt' | Should -Be 'v1'
        Get-TestFile $PowerLoomRoot 'skills/b/SKILL.md' | Should -Be 'b edited'
        $reports | Should -Contain 'images restored'
        $reports[-1] | Should -BeLike '/api/update/progress failed up powerloom failed*DropTitle*backup*'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'undoes an update that was cut off, at the next check, and says so' {
        $check = Get-ReleaseCheck
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $check.currentCommit; target = $check.latestCommit; written = [DateTime]::UtcNow.Ticks })
        Merge-Release $check.latestCommit

        $goOn = Resume-CutOffUpdate

        $goOn | Should -BeTrue
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        $reports | Should -Contain 'images restored'
        $reports[-1] | Should -BeLike '*failed*was cut off*Try again.'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'keeps the marker and says what to do when the images can''t go back' {
        $check = Get-ReleaseCheck
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $check.currentCommit; target = $check.latestCommit; written = [DateTime]::UtcNow.Ticks })
        Merge-Release $check.latestCommit
        Mock Restore-PreviousDeploymentSafely { throw 'docker compose up -d --no-deps --wait powerloom failed.' }

        Resume-CutOffUpdate | Should -BeFalse

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        $reports[-1] | Should -BeLike '*could not put the previous images back*powerloom failed*docker compose up -d --no-deps --wait*'
        $reports[-1] | Should -Not -BeLike '*went back to*Try again.'
        Test-Path $PendingFile | Should -BeTrue
    }
    It 'finishes going back from a failed update once the runner''s job has ended' {
        Set-TestFile $repos.Root 'skills/b/SKILL.md' 'b edited'
        Mock Invoke-Recreate { throw 'up agent-runner failed' }
        Mock Restore-PreviousDeploymentSafely { @('agent-runner') }

        Invoke-Update (Get-ReleaseCheck)
        $first = $reports[-1]
        $pending = Get-Content -Raw $PendingFile | ConvertFrom-Json -AsHashtable
        $pending.pid = 999999
        Set-Content -LiteralPath $PendingFile ($pending | ConvertTo-Json)
        Mock Restore-PreviousDeploymentSafely {}
        $goOn = Resume-CutOffUpdate

        $first | Should -BeLike '*up agent-runner failed*except agent-runner, which wait while the agent-runner finishes its job*'
        $goOn | Should -BeTrue
        $reports[-1] | Should -BeLike '*failed earlier (up agent-runner failed)*went back to*Try again.'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'records once since when it waits for the runner''s job' {
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $repos.Previous; target = $repos.Latest; written = [DateTime]::UtcNow.Ticks })
        Mock Restore-PreviousDeploymentSafely { @('powerloom', 'agent-runner') }

        Resume-CutOffUpdate | Should -BeFalse
        $first = (Get-Content -Raw $PendingFile | ConvertFrom-Json).runnerWaitSince
        Resume-CutOffUpdate | Should -BeFalse

        $first | Should -Not -BeNullOrEmpty
        (Get-Content -Raw $PendingFile | ConvertFrom-Json).runnerWaitSince | Should -Be $first
        $reports[-1] | Should -BeLike '*wait while the agent-runner finishes its job*'
    }
    It 'stops waiting for the runner after -WaitMinutes and says what to do by hand' {
        $since = [DateTime]::UtcNow.AddHours(-5).Ticks
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $repos.Previous; target = $repos.Latest; written = [DateTime]::UtcNow.Ticks; runnerWaitSince = $since })
        Mock Restore-PreviousDeploymentSafely { param([switch]$StopWaiting) $script:stopWaiting = [bool]$StopWaiting; @('powerloom', 'agent-runner') }

        Resume-CutOffUpdate | Should -BeFalse

        $stopWaiting | Should -BeTrue
        $reports[-1] | Should -BeLike '*needs a hand*over 240 minutes*docker compose up -d --no-deps --wait powerloom agent-runner*'
        Test-Path $PendingFile | Should -BeTrue
    }
    It 'only releases a rollback''s lease when the checkout left the release branch or the key is missing' -ForEach @(@{ Case = 'branch' }, @{ Case = 'key' }) {
        Mock Clear-StaleLease {}
        Mock Resume-CutOffUpdate { $true }

        if ($Case -eq 'branch') {
            Mock Get-CheckoutBranch { 'feature/x' }
        }
        else {
            $script:UpdaterToken = ''
        }

        Invoke-UpdateCheck -WarningAction SilentlyContinue

        Should -Invoke Clear-StaleLease -Times 1 -Exactly
        Should -Invoke Resume-CutOffUpdate -Times 0
        Should -Invoke Send-Report -Times 0
    }
    It 'leaves an update alone while the updater that started it still runs' {
        $started = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (@{ previous = $repos.Previous; target = $repos.Latest; pid = $PID; started = $started; written = [DateTime]::UtcNow.Ticks } | ConvertTo-Json)

        Resume-CutOffUpdate | Should -BeFalse

        Should -Invoke Restore-PreviousDeploymentSafely -Times 0
        Test-Path $PendingFile | Should -BeTrue
    }
    It 'tries the failure report again while the API comes back, and never throws when it doesn''t' {
        Mock Invoke-Recreate { throw 'up failed' }
        $script:refusals = 1
        Mock Send-Report { param($path, $body) if ($body.phase -eq 'failed' -and $script:refusals-- -gt 0) { throw 'API restarting' }; $script:reports.Add("$path $($body.phase)") }

        Invoke-Update (Get-ReleaseCheck) -WarningAction SilentlyContinue
        $script:refusals = 100
        { Invoke-Update (Get-ReleaseCheck) -WarningAction SilentlyContinue } | Should -Not -Throw

        $reports | Should -Contain '/api/update/progress failed'
        Should -Invoke Send-Report -ParameterFilter { $body.phase -eq 'failed' } -Times 5 -Exactly
    }
    It 'reports the check after the update and logs what it found' {
        $script:log = [Collections.Generic.List[string]]::new()
        Mock Write-Host { param($Object) $script:log.Add("$Object") }

        Invoke-Update (Get-ReleaseCheck)

        $short = $repos.Latest.Substring(0, 7)
        $reports[-1] | Should -BeLike '/api/update/check*'
        $log | Should -Contain "Final check reported: $short -> $short, 0 behind."
    }
    It 'logs the edits the update replaced, one line each, after the final check' {
        $script:log = [Collections.Generic.List[string]]::new()
        $script:Api = 'http://api.test'; $script:EnvFile = Join-Path $TestDrive '.env'
        Mock Write-Host { param($Object) $script:log.Add("$Object") }
        Mock Get-ServiceTokenHeaders { @{} }
        Mock Invoke-RestMethod { [pscustomobject]@{ replacedEdits = @(
            [pscustomobject]@{ label = 'Coordinator prompt'; kept = 'saved in history'; href = '/agents/coordinator/config' },
            [pscustomobject]@{ label = 'skill powerloom-coordination'; kept = 'saved as a revision'; href = '/skills/powerloom-coordination' }) } }

        Invoke-Update (Get-ReleaseCheck)

        $lines = @($log | Where-Object { $_ -like 'Replaced your edit of*' })
        $lines | Should -Be @(
            'Replaced your edit of Coordinator prompt (saved in history): /agents/coordinator/config',
            'Replaced your edit of skill powerloom-coordination (saved as a revision): /skills/powerloom-coordination')
        $log.IndexOf($lines[0]) | Should -BeGreaterThan ($log.FindIndex({ param($line) $line -like 'Final check reported*' }))
        Should -Invoke Invoke-RestMethod -ParameterFilter { $Uri -eq 'http://api.test/api/update' -and $Method -eq 'Get' } -Times 1 -Exactly
    }
    It 'logs no replaced-edit line when the update replaced nothing or the list can''t be read' -ForEach @(
        @{ Case = 'nothing replaced'; Fails = $false },
        @{ Case = 'the API does not answer'; Fails = $true }
    ) {
        $script:log = [Collections.Generic.List[string]]::new()
        $script:Api = 'http://api.test'; $script:EnvFile = Join-Path $TestDrive '.env'
        $script:fails = $Fails
        Mock Write-Host { param($Object) $script:log.Add("$Object") }
        Mock Get-ServiceTokenHeaders { @{} }
        Mock Invoke-RestMethod { if ($script:fails) { throw 'API restarting' }; [pscustomobject]@{ replacedEdits = @() } }

        { Invoke-Update (Get-ReleaseCheck) } | Should -Not -Throw

        $log | Where-Object { $_ -like 'Replaced your edit of*' } | Should -BeNullOrEmpty
        $reports | Should -Contain "/api/update/progress idle Updated to $($repos.Latest.Substring(0, 7))."
    }
    It 'logs the final check''s warning instead of a report when PowerLoom never takes it' {
        $script:log = [Collections.Generic.List[string]]::new()
        Mock Write-Host { param($Object) $script:log.Add("$Object") }
        Mock Send-Report { param($path) if ($path -eq '/api/update/check') { throw 'API restarting' } }
        Mock Write-Warning {}

        Invoke-Update (Get-ReleaseCheck)

        Should -Invoke Write-Warning -ParameterFilter { $Message -like "*didn't take the report to /api/update/check*" } -Times 1 -Exactly
        $log | Should -Not -BeLike 'Final check reported*'
    }
    It 'refuses local changes outside skills/ before touching anything' {
        Set-TestFile $PowerLoomRoot 'app.txt' 'changed here'

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        Should -Invoke Invoke-Build -Times 0
        $reports[-1] | Should -BeLike '*failed*local changes*'
    }
    It 'takes only signed commits with -VerifySignatures' {
        $script:VerifySignatures = $true

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        $reports[-1] | Should -BeLike '*failed*signature*'
    }
    It 'names the release''s migrations that remove or change data, not the ones that only add' {
        $check = Get-ReleaseCheck

        Get-UnsafeMigrations $check.latestCommit | Should -Be @('20270102000000_DropTitle')
    }
    It 'reports a check that can''t fetch' {
        Invoke-TestGit $PowerLoomRoot @('remote', 'set-url', 'origin', (Join-Path $TestDrive 'missing.git'))

        $check = Get-CheckReport

        $check.problem | Should -BeLike 'git fetch*failed*'
    }
    It 'reports nothing without the updater token' {
        $script:UpdaterToken = ''

        Invoke-UpdateCheck -WarningAction SilentlyContinue

        Should -Invoke Send-Report -Times 0
    }
}

Describe 'The updater''s own files' {
    It 'define every command its rollback and its lease clearing call' {
        $check = {
            param($Scripts)
            $updater = [Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts 'Update-PowerLoom.ps1'), [ref]$null, [ref]$null)
            $dotSourced = $updater.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.InvocationOperator -eq 'Dot' }, $false)

            foreach ($file in $dotSourced | ForEach-Object { $_.CommandElements[0].Extent.Text.Trim('"').Replace('$PSScriptRoot', $Scripts) }) {
                . $file
            }

            foreach ($function in $updater.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
                . ([scriptblock]::Create($function.Extent.Text))
            }

            # A PowerShell command is Verb-Noun; a name without a dash is a program (git, docker), whatever PATH holds.
            function Find-MissingCommands([string]$Name, [Collections.Generic.HashSet[string]]$Seen) {
                if ($Name -notmatch '-' -or -not $Seen.Add($Name)) {
                    return
                }

                $command = Get-Command $Name -ErrorAction SilentlyContinue

                if (-not $command) {
                    return $Name
                }

                Get-CalledCommands $command | ForEach-Object { Find-MissingCommands $_ $Seen }
            }

            function Get-CalledCommands($Command) {
                if ($Command.CommandType -ne 'Function') {
                    return
                }

                $Command.ScriptBlock.Ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.GetCommandName() } | Where-Object { $_ }
            }

            $seen = [Collections.Generic.HashSet[string]]::new()
            @('Undo-Update', 'Resume-CutOffUpdate', 'Clear-StaleLease', 'Restore-PreviousDeploymentSafely', 'Clear-StaleDeploymentLease') | ForEach-Object { Find-MissingCommands $_ $seen }
        }
        $shell = [powershell]::Create()

        try {
            $missing = @($shell.AddScript($check).AddArgument((Resolve-Path $scripts).Path).Invoke())
        }
        finally {
            $shell.Dispose()
        }

        $missing | Should -BeNullOrEmpty
    }
}

Describe 'Updating a checkout on main' {
    BeforeEach {
        $repos = New-MainRepos (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
        $script:PowerLoomRoot = $repos.Root
        $script:Branch = 'release'; $script:MainBranch = 'main'; $script:VerifySignatures = $false
        $script:LogFolder = Join-Path $repos.Root 'logs'
        $script:PendingFile = Join-Path $LogFolder 'update-pending.json'
        $PreviousImagesFile = Join-Path $LogFolder 'previous-images.json'
        $script:ReportAttempts = 3; $script:ReportRetrySeconds = 0; $script:UpdaterToken = 'token'
        $script:MaxPendingAge = New-TimeSpan -Hours 7
        $script:WaitMinutes = 240
        $script:reports = [Collections.Generic.List[string]]::new()
        $script:checks = [Collections.Generic.List[hashtable]]::new()
        Mock Send-Report { param($path, $body) if ($path -eq '/api/update/check') { $script:checks.Add($body) }; $script:reports.Add("$path $($body.phase) $($body.message)"); @{ update = $false } }
        Mock Invoke-Build {}
        Mock Invoke-Recreate {}
        Mock Restore-PreviousDeploymentSafely { param([switch]$StopWaiting, [switch]$RemoveOrphans) $script:removeOrphans = [bool]$RemoveOrphans; $script:reports.Add('images restored') }
        Mock Clear-StaleLease {}
        Mock Write-Host {}
    }
    It 'offers the release to a checkout on main' {
        Invoke-UpdateCheck

        $checks.Count | Should -Be 1
        $checks[0].currentCommit | Should -Be $repos.Main
        $checks[0].latestCommit | Should -Be $repos.Latest
        $checks[0].commitsBehind | Should -BeGreaterThan 0
    }
    It 'switches a main checkout to a local release branch tracking origin/release, and redeploys' {
        Set-TestFile $repos.Root 'skills/b/SKILL.md' 'b edited'

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'release'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Latest
        git -C $PowerLoomRoot rev-parse --abbrev-ref 'release@{upstream}' | Should -Be 'origin/release'
        git -C $PowerLoomRoot rev-parse main | Should -Be $repos.Main
        Get-TestFile $PowerLoomRoot 'skills/b/SKILL.md' | Should -Be 'b edited'
        Should -Invoke Invoke-Build -Times 1 -Exactly
        Should -Invoke Invoke-Recreate -Times 1 -Exactly
        $reports | Should -Contain "/api/update/progress idle Updated to $($repos.Latest.Substring(0, 7))."
    }
    It 'refuses a main checkout with local changes, before changing anything' {
        Set-TestFile $PowerLoomRoot 'app.txt' 'changed here'

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Main
        Should -Invoke Invoke-Build -Times 0
        $reports[-1] | Should -BeLike '*failed*local changes*'
    }
    It 'refuses a main checkout whose skill edit the switch would overwrite' {
        Set-TestFile $PowerLoomRoot 'skills/a/SKILL.md' 'a edited'

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        Get-TestFile $PowerLoomRoot 'skills/a/SKILL.md' | Should -Be 'a edited'
        $reports[-1] | Should -BeLike '*stopped before changing anything*a/SKILL.md*'
    }
    It 'goes back to main at its commit when the update fails' {
        Mock Invoke-Recreate { throw 'up powerloom failed' }

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Main
        Get-TestFile $PowerLoomRoot 'main-only.txt' | Should -Be 'only on main'
        $reports | Should -Contain 'images restored'
        $removeOrphans | Should -BeTrue
        $reports[-1] | Should -BeLike '/api/update/progress failed up powerloom failed*'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'goes back to main when an update from main was cut off' {
        $check = Get-ReleaseCheck
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (New-DeadProcessRecord @{ previous = $check.currentCommit; previousBranch = 'main'; target = $check.latestCommit; written = [DateTime]::UtcNow.Ticks })
        Switch-ToRelease $check.latestCommit

        Resume-CutOffUpdate | Should -BeTrue

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Main
        $reports[-1] | Should -BeLike "*went back to $($repos.Main.Substring(0, 7)) on main. Try again."
    }
    It 'tells the release''s deploy-web.ps1 that the checkout switched branches' {
        Set-Content -LiteralPath (New-Item -ItemType File -Force $PendingFile) (@{ previousBranch = 'main' } | ConvertTo-Json)
        $switched = Get-DeployOptions
        Set-Content -LiteralPath $PendingFile (@{ previousBranch = 'release' } | ConvertTo-Json)
        $same = Get-DeployOptions

        $switched.BranchSwitch | Should -BeTrue
        $same.ContainsKey('BranchSwitch') | Should -BeFalse
    }
    It 'lands on origin/release past a stale local release branch' {
        Invoke-TestGit $PowerLoomRoot @('branch', 'release', 'origin/release~1')

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'release'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Latest
    }
    It 'refuses a local release branch with commits of its own, changing nothing' {
        Invoke-TestGit $PowerLoomRoot @('switch', '-q', '-c', 'release', 'origin/release')
        Set-TestFile $PowerLoomRoot 'own.txt' 'own'
        Save-TestCommit $PowerLoomRoot 'own commit'
        $own = git -C $PowerLoomRoot rev-parse release
        Invoke-TestGit $PowerLoomRoot @('switch', '-q', 'main')

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        git -C $PowerLoomRoot rev-parse release | Should -Be $own
        Should -Invoke Invoke-Build -Times 0
        $reports[-1] | Should -BeLike '*failed*local release branch has 1 commit*'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'refuses an untracked file the release tracks, changing nothing' {
        $path = "$MigrationPath/20270101000000_AddNotes.cs"
        Set-TestFile $PowerLoomRoot $path 'mine'

        Invoke-Update (Get-ReleaseCheck)

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Main
        Get-TestFile $PowerLoomRoot $path | Should -Be 'mine'
        Should -Invoke Invoke-Build -Times 0
        $reports[-1] | Should -BeLike '*failed*untracked*'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'ignores a checkout on any other branch' {
        Invoke-TestGit $PowerLoomRoot @('switch', '-q', '-c', 'feature/x')

        Invoke-UpdateCheck

        $checks.Count | Should -Be 0
        Should -Invoke Clear-StaleLease -Times 1 -Exactly
    }
}

Describe 'The window of an update someone asked for' {
    BeforeEach {
        $script:LogFolder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        Mock Invoke-Update {}
        Mock Write-Host {}
    }
    It 'opens on the update''s own log, once the log is being written' {
        Mock Open-UpdateLogWindow { param($log) $script:windowLog = $log; $script:logThere = Test-Path -LiteralPath $log }

        Invoke-LoggedUpdate @{}

        Should -Invoke Open-UpdateLogWindow -Times 1 -Exactly
        $windowLog | Should -BeLike (Join-Path $LogFolder 'update-*.log')
        $logThere | Should -BeTrue
    }
    It 'leaves the update running when no window can open' {
        Mock Start-Process { throw 'no desktop' }

        Invoke-LoggedUpdate @{}

        Should -Invoke Invoke-Update -Times 1 -Exactly
    }
    It 'stays shut on a check that updates nothing' {
        Mock Test-UpdaterReady { $true }
        Mock Resume-CutOffUpdate { $true }
        Mock Clear-StaleLease {}
        Mock Get-CheckReport { @{ problem = $null } }
        Mock Send-Report { @{ update = $false } }
        Mock Open-UpdateLogWindow {}

        Invoke-UpdateCheck

        Should -Invoke Open-UpdateLogWindow -Times 0
    }
}

Describe 'The update log window' {
    BeforeAll {
        foreach ($function in Get-ScriptFunctions (Join-Path $scripts 'Show-UpdateLog.ps1')) {
            . $function
        }

        $script:OutcomePattern = '^Update (idle|failed): (.*)$'
    }
    BeforeEach {
        $script:LogPath = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).log"
        $script:shown = [Text.StringBuilder]::new()
        Mock Write-Host { param($Object) $script:shown.Append([string]$Object) | Out-Null }
    }
    It 'shows only what was written since the last read, while the updater keeps the log open' {
        $writer = [IO.StreamWriter]::new([IO.File]::Open($LogPath, 'Create', 'Write', 'ReadWrite'))
        $writer.AutoFlush = $true

        try {
            $writer.Write("Updating to 2222222.`n")
            $position = Write-NewLogText 0
            $writer.Write("Building images.`n")
            Write-NewLogText $position | Out-Null
        }
        finally {
            $writer.Dispose()
        }

        $shown.ToString() | Should -Be "Updating to 2222222.`nBuilding images.`n"
    }
    It 'says how the update went from the updater''s last report' -ForEach @(
        @{ Lines = @('Update updating: x', 'Update idle: Updated to 2222222.'); Text = 'Update finished: Updated to 2222222.'; Color = 'Green' },
        @{ Lines = @('Update failed: the build failed'); Text = 'Update failed: the build failed'; Color = 'Red' },
        @{ Lines = @('Building images.'); Text = 'The updater ended without saying*'; Color = 'Yellow' }
    ) {
        Set-Content -LiteralPath $LogPath $Lines

        $outcome = Get-UpdateOutcome

        $outcome.text | Should -BeLike $Text
        $outcome.color | Should -Be $Color
    }
}

Describe 'Reports to PowerLoom' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive '.env'
        $script:UpdaterToken = 'updater'
        $script:Api = 'http://127.0.0.1:5180'
        Mock Invoke-RestMethod { param($Headers) $script:headers = $Headers }
    }
    It 'carry the service token a release''s API asks for when .env has one, read at each report' {
        Set-Content $EnvFile @('POWERLOOM_SERVICE_TOKEN=service')

        Send-Report '/api/update/check' @{} | Out-Null

        $headers.Authorization | Should -Be 'Bearer service'
        $headers['X-PowerLoom-Updater-Token'] | Should -Be 'updater'
    }
    It 'carry only the updater''s key without one' {
        Set-Content $EnvFile @('MCP_TOKEN=abc')

        Send-Report '/api/update/check' @{} | Out-Null

        $headers.ContainsKey('Authorization') | Should -BeFalse
        $headers['X-PowerLoom-Updater-Token'] | Should -Be 'updater'
    }
}

Describe 'Local changes the update checks' {
    It 'ignores the Skills page''s edits and sees any other tracked change' {
        $repos = New-ReleaseRepos (Join-Path $TestDrive 'changes')

        Set-TestFile $repos.Root 'skills/a/SKILL.md' 'edited'
        $skillsOnly = Test-TrackedChanges $repos.Root
        Set-TestFile (Split-Path -Parent $repos.Root) 'README.md' 'outside PowerLoom'
        Invoke-TestGit (Split-Path -Parent $repos.Root) @('add', 'README.md')

        $skillsOnly | Should -BeFalse
        Test-TrackedChanges $repos.Root | Should -BeTrue
    }
}

Describe 'Installing on the release branch' {
    BeforeEach {
        $script:ReleaseBranch = 'release'; $script:SkipUpdateTask = $false; $script:ExistingInstall = $false
        Mock Write-Host {}
    }
    It 'switches a fresh clone and reports it' {
        $folder = Join-Path $TestDrive 'fresh'
        $repos = New-ReleaseRepos $folder
        Invoke-TestGit $folder @('clone', '-q', (Join-Path $folder 'origin.git'), 'clone')
        $script:PowerLoomRoot = Join-Path $folder 'clone/PowerLoom'

        Switch-ToReleaseBranch | Should -BeTrue
        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'release'
    }
    It 'lands a fresh clone on origin/release past a stale local release branch' {
        $folder = Join-Path $TestDrive 'stale-release'
        $repos = New-ReleaseRepos $folder
        Invoke-TestGit $folder @('clone', '-q', (Join-Path $folder 'origin.git'), 'clone')
        $script:PowerLoomRoot = Join-Path $folder 'clone/PowerLoom'
        Invoke-TestGit $PowerLoomRoot @('branch', 'release', 'origin/release~1')

        Switch-ToReleaseBranch | Should -BeTrue

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Latest
        git -C $PowerLoomRoot rev-parse --abbrev-ref 'release@{upstream}' | Should -Be 'origin/release'
    }
    It 'keeps a fresh clone on its branch when the local release branch has commits of its own' {
        $folder = Join-Path $TestDrive 'own-release'
        $repos = New-ReleaseRepos $folder
        Invoke-TestGit $folder @('clone', '-q', (Join-Path $folder 'origin.git'), 'clone')
        $script:PowerLoomRoot = Join-Path $folder 'clone/PowerLoom'
        Invoke-TestGit $PowerLoomRoot @('switch', '-q', '-c', 'release', 'origin/release')
        Set-TestFile $PowerLoomRoot 'own.txt' 'own'
        Save-TestCommit $PowerLoomRoot 'own commit'
        Invoke-TestGit $PowerLoomRoot @('switch', '-q', 'main')

        Switch-ToReleaseBranch -WarningAction SilentlyContinue | Should -BeFalse

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
    }
    It 'keeps an existing install on main, and registers its missing updater task' {
        $folder = Join-Path $TestDrive 'existing-main'
        $repos = New-ReleaseRepos $folder
        Invoke-TestGit $folder @('clone', '-q', (Join-Path $folder 'origin.git'), 'clone')
        $script:PowerLoomRoot = Join-Path $folder 'clone/PowerLoom'
        $script:ExistingInstall = $true
        Mock Get-UpdaterTaskScript { '' }
        Mock Add-UpdaterTask {}

        Switch-ToReleaseBranch | Should -BeFalse
        Register-Updater

        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'main'
        Should -Invoke Add-UpdaterTask -Times 1 -Exactly
    }
    It 'keeps an updater task that runs this checkout''s script, with its settings' {
        $ours = (Join-Path $scripts 'Update-PowerLoom.ps1').Replace('\', '/')
        Mock Get-UpdaterTaskScript { $ours }
        Mock Add-UpdaterTask {}
        Mock Test-UpdateScheduleStale { $false }

        Register-Updater

        Should -Invoke Add-UpdaterTask -Times 0
    }
    It 'replaces an updater task that runs another checkout''s script, and says so' {
        $script:said = [Collections.Generic.List[string]]::new()
        Mock Get-UpdaterTaskScript { 'D:/old-checkout/PowerLoom/scripts/Update-PowerLoom.ps1' }
        Mock Add-UpdaterTask {}
        Mock Write-Host { $script:said.Add("$Object") }

        Register-Updater

        Should -Invoke Add-UpdaterTask -Times 1 -Exactly
        $said | Should -Contain "PowerLoom Updater task ran D:/old-checkout/PowerLoom/scripts/Update-PowerLoom.ps1: replaced with this checkout's."
    }
    It 'keeps a developer''s branch or local changes' -ForEach @(@{ Case = 'branch' }, @{ Case = 'changes' }) {
        $folder = Join-Path $TestDrive "keep-$Case"
        $repos = New-ReleaseRepos $folder
        Invoke-TestGit $folder @('clone', '-q', (Join-Path $folder 'origin.git'), 'clone')
        $script:PowerLoomRoot = Join-Path $folder 'clone/PowerLoom'

        if ($Case -eq 'branch') {
            Invoke-TestGit $PowerLoomRoot @('switch', '-q', '-c', 'feature/x')
        }
        else {
            Set-TestFile $PowerLoomRoot 'app.txt' 'changed here'
        }

        Switch-ToReleaseBranch | Should -BeFalse
        Get-CheckoutBranch $PowerLoomRoot | Should -Not -Be 'release'
    }
    It 'leaves out the updater, with one warning, when git is missing or the copy has no .git' -ForEach @(@{ Case = 'no git' }, @{ Case = 'no .git' }) {
        $script:PowerLoomRoot = Join-Path $TestDrive "copy-$($Case -replace '\W', '')"
        New-Item -ItemType Directory -Force $PowerLoomRoot | Out-Null

        if ($Case -eq 'no git') {
            Mock Get-Command { $null } -ParameterFilter { $Name -eq 'git' }
        }

        $warnings = @(Test-UpdaterGitClone 3>&1 | Where-Object { $_ -is [Management.Automation.WarningRecord] })
        $answer = Test-UpdaterGitClone -WarningAction SilentlyContinue

        $answer | Should -BeFalse
        $warnings.Count | Should -Be 1
        "$warnings" | Should -BeLike '*needs a git clone*'
    }
    It 'warns that the updater skips a checkout on another branch' {
        $script:Branch = 'release'
        Mock Get-CheckoutBranch { 'feature/x' }

        Show-CheckoutWarning 3>&1 | Should -BeLike '*on feature/x, so the updater skips it*'
    }
    It 'says nothing about a checkout on main, which the updater checks' {
        $script:Branch = 'release'
        Mock Get-CheckoutBranch { 'main' }

        Show-CheckoutWarning 3>&1 | Should -BeNullOrEmpty
    }
}

Describe 'Removing the updater task' {
    BeforeEach {
        $script:TaskName = 'PowerLoom Updater'
        $script:PowerLoomRoot = Join-Path $PSScriptRoot '..' '..'
        $DeploymentLeaseFile = Join-Path $TestDrive 'deployment-lease.json'
        Remove-Item -LiteralPath $DeploymentLeaseFile -ErrorAction SilentlyContinue
        Mock Get-ScheduledTask { $null }
        Mock Clear-StaleDeploymentLease {}
        Mock Write-Host {}
    }
    It 'releases a rollback''s recorded lease, which no check would release any more' {
        Set-Content $DeploymentLeaseFile (New-DeadProcessRecord @{ owner = 'kept-owner' })

        Remove-UpdateTask

        Should -Invoke Clear-StaleDeploymentLease -Times 1 -Exactly
    }
    It 'asks the runner nothing when no lease is recorded' {
        Remove-UpdateTask

        Should -Invoke Clear-StaleDeploymentLease -Times 0
    }
}

Describe 'The updater token in .env' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive '.env'
        $script:RotateToken = $false
        Set-Content $EnvFile @('POWERLOOM_SERVICE_TOKEN=service', 'UPDATER_TOKEN=')
    }
    It 'is generated when .env has none, kept when it has one, and is not the service token' {
        $added = Initialize-UpdaterToken $EnvFile
        $token = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'UPDATER_TOKEN'
        $again = Initialize-UpdaterToken $EnvFile

        $added | Should -BeTrue
        $token | Should -Match '^[0-9a-f]{64}$'
        $again | Should -BeFalse
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'UPDATER_TOKEN' | Should -Be $token
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN' | Should -Be 'service'
        @(Get-Content $EnvFile | Where-Object { $_ -like 'UPDATER_TOKEN=*' }).Count | Should -Be 1
    }
    It 'is not written without an .env' {
        Initialize-UpdaterToken (Join-Path $TestDrive 'missing.env') | Should -BeFalse
    }
    It 'keeps the line endings of the env file when it is replaced' {
        [IO.File]::WriteAllText($EnvFile, "POWERLOOM_SERVICE_TOKEN=service`nUPDATER_TOKEN=old`n")
        $script:RotateToken = $true

        Set-UpdaterToken -WarningAction SilentlyContinue

        [IO.File]::ReadAllText($EnvFile) | Should -Match "^POWERLOOM_SERVICE_TOKEN=service`nUPDATER_TOKEN=[0-9a-f]{64}`n$"
    }
    It 'is replaced by -RotateToken' {
        Initialize-UpdaterToken $EnvFile | Out-Null
        $old = Get-EnvLineValue (Get-Content -Raw $EnvFile) 'UPDATER_TOKEN'
        $script:RotateToken = $true

        Set-UpdaterToken -WarningAction SilentlyContinue

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'UPDATER_TOKEN' | Should -Not -Be $old
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'POWERLOOM_SERVICE_TOKEN' | Should -Be 'service'
        @(Get-Content $EnvFile)[1] | Should -BeLike 'UPDATER_TOKEN=*'
        @(Get-Content $EnvFile | Where-Object { $_ -like 'UPDATER_TOKEN=*' }).Count | Should -Be 1
        Test-Path "$EnvFile.$PID.tmp" | Should -BeFalse
    }
}

Describe 'The choices an update offers' {
    BeforeEach {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        $repos = New-ReleaseRepos $folder
        $script:Seed = Join-Path $folder 'seed'
        $script:PowerLoomRoot = $repos.Root
        $script:Branch = 'release'; $script:VerifySignatures = $false
        $script:LogFolder = Join-Path $repos.Root 'logs'
        $script:PendingFile = Join-Path $LogFolder 'update-pending.json'
        $script:MaxPendingAge = New-TimeSpan -Hours 7
        $script:WaitMinutes = 240
        $PreviousImagesFile = Join-Path $LogFolder 'previous-images.json'
        $script:ReportAttempts = 3; $script:ReportRetrySeconds = 0; $script:UpdaterToken = 'token'
        # An install that was offered everything but DevHub: the one choice that is new to it.
        $script:Offered = (Get-ChoiceNames | Where-Object { $_ -ne 'devhub' }) -join ','
        $script:EnvFile = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).env"
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow`nINSTALL_CHOICES_OFFERED=$Offered`n" -NoNewline
        $script:events = [Collections.Generic.List[string]]::new()
        $script:reports = [Collections.Generic.List[string]]::new()
        $script:bodies = [Collections.Generic.List[hashtable]]::new()
        $script:applied = $null
        Mock Send-Report { param($path, $body) $script:bodies.Add($body); $script:reports.Add("$path $($body.phase) $($body.message)") }
        Mock Invoke-Build { $script:events.Add('build') }
        Mock Invoke-Recreate { $script:events.Add('recreate') }
        Mock Restore-PreviousDeploymentSafely { $script:events.Add('images restored') }
        Mock Invoke-ApplyChoicesScript {
            param($chosen, $removed)
            $script:events.Add('apply')
            $script:removed = $removed
            $script:applied = @{ Names = $chosen; Head = (git -C $PowerLoomRoot rev-parse HEAD) }
            return @('Chosen in the update.')
        }
        Mock Write-Host {}
    }

    BeforeAll {
        # The release gets a list of choices: the two the install knows, DevHub (new to it) and a tool of its own.
        function Publish-ReleaseChoices([string]$Json = $null) {
            $text = $Json ? $Json : '[
                { "Name": "management", "Kind": "app", "Title": "Management" },
                { "Name": "devhub", "Kind": "host", "Title": "DevHub: agents run local app stacks" },
                { "Name": "newtool", "Kind": "option", "Title": "A tool the release adds" }
            ]'

            Set-TestFile $script:Seed 'PowerLoom/scripts/install-choices.json' $text
            Save-TestCommit $script:Seed 'choices'
            Invoke-TestGit $script:Seed @('push', '-q', 'origin', 'HEAD:release')
        }
    }

    It 'reports what the release lists and the install was never asked about, with name, title and kind' {
        Publish-ReleaseChoices

        $check = Get-ReleaseCheck

        @($check.newChoices | ForEach-Object { $_.name }) | Should -Be @('devhub', 'newtool')
        $check.newChoices[0].title | Should -Be 'DevHub: agents run local app stacks'
        $check.newChoices[1].kind | Should -Be 'option'
    }

    It 'says which ones the install already has, so their boxes start ticked' {
        Publish-ReleaseChoices '[
            { "Name": "management", "Kind": "app", "Title": "Management" },
            { "Name": "newtool", "Kind": "option", "Title": "A tool the release adds" }
        ]'
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,newtool`nINSTALL_CHOICES_OFFERED=$Offered`n" -NoNewline

        $check = Get-ReleaseCheck

        $check.newChoices.Count | Should -Be 1
        $check.newChoices[0].installed | Should -BeTrue
    }

    It 'says a choice the install lacks is not installed' {
        Publish-ReleaseChoices

        $check = Get-ReleaseCheck

        $check.newChoices[0].installed | Should -BeFalse
    }

    It 'applies the removal of an installed choice left unticked, even when nothing is ticked' {
        Publish-ReleaseChoices
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow,newtool`nINSTALL_CHOICES_OFFERED=$Offered`n" -NoNewline
        $check = Get-ReleaseCheck
        $check.install = @()

        Invoke-Update $check

        $events | Should -Be @('apply', 'build', 'recreate')
        $removed | Should -Be @('newtool')
    }

    It 'never lists a core app as unticked: only the options and host choices can be removed' {
        $check = @{ newChoices = @(@{ name = 'flow'; kind = 'app'; installed = $true }, @{ name = 'searxng'; kind = 'option'; installed = $true }) }

        Get-UntickedInstalled $check @() | Should -Be @('searxng')
    }

    It 'reads them from the fetched release commit, not from this checkout' {
        Publish-ReleaseChoices

        $check = Get-ReleaseCheck

        Test-Path (Join-Path $PowerLoomRoot 'scripts/install-choices.json') | Should -BeFalse
        $check.newChoices.Count | Should -Be 2
    }

    It 'sends them with the check, as the API reads them' {
        Publish-ReleaseChoices
        Mock Test-UpdaterReady { $true }
        Mock Resume-CutOffUpdate { $true }
        Mock Clear-StaleLease {}
        Mock Send-Report { param($path, $body) $script:json = ConvertTo-Json $body -Depth 4 -Compress; @{ update = $false } }

        Invoke-UpdateCheck

        $sent = $json | ConvertFrom-Json

        $sent.newChoices.Count | Should -Be 2
        $sent.newChoices[0].name | Should -Be 'devhub'
        $sent.newChoices[0].title | Should -Be 'DevHub: agents run local app stacks'
        $sent.newChoices[0].kind | Should -Be 'host'
        $sent.newChoices[1].name | Should -Be 'newtool'
    }

    It 'sends an empty list when the release lists nothing the install lacks' {
        Publish-ReleaseChoices '[{ "Name": "management", "Kind": "app", "Title": "Management" }]'

        (Get-ReleaseCheck).newChoices.Count | Should -Be 0
    }

    It 'offers nothing from a release that has no list, an older one, and the update itself goes on' {
        $check = Get-ReleaseCheck

        $check.newChoices.Count | Should -Be 0
        $check.commitsBehind | Should -BeGreaterThan 0
    }

    It 'offers nothing from a list that is not valid, and still reports the update' {
        Publish-ReleaseChoices 'not json'

        $check = Get-ReleaseCheck

        $check.newChoices.Count | Should -Be 0
        $check.latestCommit | Should -Be (git -C $Seed rev-parse HEAD)
    }

    It 'does not look for choices while there is no newer release' {
        Publish-ReleaseChoices
        Merge-Release (Get-ReleaseCheck).latestCommit

        $check = Get-ReleaseCheck

        $check.commitsBehind | Should -Be 0
        $check.newChoices.Count | Should -Be 0
    }

    It 'records the offered choices, so a later release does not offer them again' {
        Publish-ReleaseChoices
        Save-OfferedNewChoices (Get-ReleaseCheck)

        Set-TestFile $Seed 'PowerLoom/app.txt' 'v3'
        Save-TestCommit $Seed 'third'
        Invoke-TestGit $Seed @('push', '-q', 'origin', 'HEAD:release')

        $check = Get-ReleaseCheck

        $check.commitsBehind | Should -BeGreaterThan 0
        $check.newChoices.Count | Should -Be 0
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'INSTALL_CHOICES_OFFERED' | Should -Be "$Offered,devhub,newtool"
    }

    It 'applies the names ticked after the checkout moved to the release and before the build, then records every offered choice, ticked or not' {
        Publish-ReleaseChoices
        $check = Get-ReleaseCheck
        $check.install = @('newtool')

        Invoke-Update $check

        $events | Should -Be @('apply', 'build', 'recreate')
        $applied.Names | Should -Be @('newtool')
        $applied.Head | Should -Be $check.latestCommit
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'INSTALL_CHOICES_OFFERED' | Should -Be "$Offered,devhub,newtool"
        $reports | Should -Contain "/api/update/progress idle Updated to $($check.latestCommit.Substring(0, 7))."
    }

    It 'applies nothing when nothing was ticked, and still records what was offered' {
        Publish-ReleaseChoices
        $check = Get-ReleaseCheck
        $check.install = @()

        Invoke-Update $check

        $events | Should -Be @('build', 'recreate')
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'INSTALL_CHOICES_OFFERED' | Should -Be "$Offered,devhub,newtool"
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'COMPOSE_PROFILES' | Should -Be 'management,flow'
    }

    It 'leaves the .env of an update with nothing new as it was' {
        $before = Get-Content -Raw $EnvFile
        $check = Get-ReleaseCheck

        Invoke-Update $check

        Get-Content -Raw $EnvFile | Should -BeExactly $before
        Should -Invoke Invoke-ApplyChoicesScript -Times 0 -Exactly
    }

    It 'records nothing when the update fails, so the next one asks again' {
        Publish-ReleaseChoices
        Mock Invoke-Recreate { throw 'up powerloom failed' }
        $check = Get-ReleaseCheck
        $check.install = @('newtool')

        Invoke-Update $check

        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'INSTALL_CHOICES_OFFERED' | Should -Be $Offered
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        $reports[-1] | Should -BeLike '*failed up powerloom failed*'
    }

    It 'fails the update, and goes back, when the chosen apps can''t be applied' {
        Publish-ReleaseChoices
        Mock Invoke-ApplyChoicesScript { throw 'Installing the chosen apps (newtool) failed: boom' }
        $check = Get-ReleaseCheck
        $check.install = @('newtool')

        Invoke-Update $check

        $events | Should -Not -Contain 'build'
        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        $reports[-1] | Should -BeLike '*failed*Installing the chosen apps (newtool) failed: boom*'
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'INSTALL_CHOICES_OFFERED' | Should -Be $Offered
    }

    It 'ends the update''s message with what the script said is left for the user' {
        Publish-ReleaseChoices
        Mock Invoke-ApplyChoicesScript { @('Chosen in the update: devhub.', 'NOTICE: DevHub was not installed: it needs a dev-secrets store.') }
        $check = Get-ReleaseCheck
        $check.install = @('devhub')

        Invoke-Update $check

        $reports | Should -Contain "/api/update/progress idle Updated to $($check.latestCommit.Substring(0, 7)). DevHub was not installed: it needs a dev-secrets store."
    }

    It 'applies only what the check offered, whatever the API sends back' {
        Publish-ReleaseChoices
        Mock Test-UpdaterReady { $true }
        Mock Resume-CutOffUpdate { $true }
        Mock Clear-StaleLease {}
        Mock Send-Report { @{ update = $true; install = @('newtool', 'evil', 'management') } }
        Mock Invoke-LoggedUpdate { param($check) $script:ticked = $check.install }

        Invoke-UpdateCheck

        $ticked | Should -Be @('newtool')
    }

    It 'applies nothing when the API sends no install list, as an older API does' {
        Publish-ReleaseChoices
        Mock Test-UpdaterReady { $true }
        Mock Resume-CutOffUpdate { $true }
        Mock Clear-StaleLease {}
        Mock Send-Report { @{ update = $true } }
        Mock Invoke-LoggedUpdate { param($check) $script:ticked = @($check.install) }

        Invoke-UpdateCheck

        $ticked.Count | Should -Be 0
    }
}

Describe 'The script that applies the chosen apps' {
    BeforeEach {
        $script:EnvFile = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).env"
        Set-Content -Path $EnvFile -Value "COMPOSE_PROFILES=management,flow`nINSTALL_CHOICES_OFFERED=management`n" -NoNewline
        $script:ApplyChoicesScript = Join-Path $PSScriptRoot '..' 'Apply-InstallChoices.ps1'
    }

    It 'runs on its own, headless, against the .env it is given, and reports nothing as left over' {
        $lines = Invoke-ApplyChoicesScript @('searxng')

        $text = Get-Content -Raw $EnvFile
        Get-EnvLineValue $text 'COMPOSE_PROFILES' | Should -Be 'management,flow,searxng'
        Get-EnvLineValue $text 'SEARXNG_URL' | Should -Be 'http://searxng:8080'
        @($lines | Where-Object { $_ -like 'NOTICE*' }).Count | Should -Be 0
    }

    It 'fails the update, with its own words, for a name that is not a choice' {
        { Invoke-ApplyChoicesScript @('nonsense') } | Should -Throw '*Installing the chosen apps (nonsense) failed*Unknown: nonsense*'
        Get-EnvLineValue (Get-Content -Raw $EnvFile) 'COMPOSE_PROFILES' | Should -Be 'management,flow'
    }

    It 'fails the update when the release has no such script' {
        $script:ApplyChoicesScript = Join-Path $TestDrive 'missing.ps1'

        { Invoke-ApplyChoicesScript @('searxng') } | Should -Throw '*has no Apply-InstallChoices.ps1*'
    }
}

Describe 'The database backup before an update' {
    BeforeEach {
        $repos = New-ReleaseRepos (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
        $script:PowerLoomRoot = $repos.Root
        $script:Branch = 'release'; $script:VerifySignatures = $false
        $script:LogFolder = Join-Path $repos.Root 'logs'
        $script:PendingFile = Join-Path $LogFolder 'update-pending.json'
        $script:MaxPendingAge = New-TimeSpan -Hours 7
        $script:WaitMinutes = 240
        $PreviousImagesFile = Join-Path $LogFolder 'previous-images.json'
        $script:ReportAttempts = 3; $script:ReportRetrySeconds = 0; $script:UpdaterToken = 'token'
        $script:reports = [Collections.Generic.List[string]]::new()
        $script:log = [Collections.Generic.List[string]]::new()
        Mock Send-Report { param($path, $body) $script:reports.Add("$path $($body.phase) $($body.message)") }
        Mock Invoke-Build {}
        Mock Invoke-Recreate {}
        Mock Restore-PreviousDeploymentSafely {}
        Mock Write-Host { param($Object) $script:log.Add("$Object") }
    }
    It 'stops with nothing changed, and says why, when the backup fails' {
        Mock Invoke-DatabaseBackup { throw 'the database is not running' }

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        Should -Invoke Invoke-Build -Times 0
        Should -Invoke Invoke-Recreate -Times 0
        Should -Invoke Restore-PreviousDeploymentSafely -Times 0
        Test-Path $PendingFile | Should -BeFalse
        $reports[-1] | Should -BeLike '*failed*stopped before changing anything*database backup*the database is not running*'
    }
    It 'takes the backup before the checkout moves and logs its path' {
        Mock Invoke-DatabaseBackup { $script:headAtBackup = git -C $PowerLoomRoot rev-parse HEAD; 'D:/backups/powerloom-20261201-1200.dump' }

        Invoke-Update (Get-ReleaseCheck)

        $headAtBackup | Should -Be $repos.Previous
        Should -Invoke Invoke-DatabaseBackup -Times 1 -Exactly
        $log | Should -Contain 'Database backup before the update: D:/backups/powerloom-20261201-1200.dump'
    }
    It 'names the backup in the failure of an update that went on to fail, for a manual database restore' {
        Mock Invoke-DatabaseBackup { 'D:/backups/powerloom-20261201-1200.dump' }
        Mock Invoke-Recreate { throw 'up failed' }

        Invoke-Update (Get-ReleaseCheck)

        $reports[-1] | Should -BeLike '*up failed*D:/backups/powerloom-20261201-1200.dump*manual restore*'
    }
    It 'reads the file name backup.sh reports' -ForEach @(
        @{ Lines = @('Dumping...', 'backup written: /backups/powerloom-20261201-1200.dump'); Name = 'powerloom-20261201-1200.dump' },
        @{ Lines = @('backup written: /backups/powerloom-20261201-1200.dump  '); Name = 'powerloom-20261201-1200.dump' },
        @{ Lines = @('pg_dump: error: connection refused'); Name = $null },
        @{ Lines = @(); Name = $null }
    ) {
        Get-BackupFileName $Lines | Should -Be $Name
    }
    It 'puts the dump in BACKUP_PATH of .env, ./backups of the PowerLoom folder when it is not set' -ForEach @(
        @{ Env = "BACKUP_PATH=D:/pl-backups`n"; Folder = 'D:/pl-backups' },
        @{ Env = "POSTGRES_USER=x`n"; Folder = $null }
    ) {
        $script:EnvFile = Join-Path $TestDrive "$([guid]::NewGuid().ToString('N')).env"
        [IO.File]::WriteAllText($EnvFile, $Env)

        $expected = if ($Folder) { $Folder } else { Join-Path $PowerLoomRoot 'backups' }
        $file = Resolve-BackupFile @('backup written: /backups/powerloom-20261201-1200.dump')

        [IO.Path]::GetFullPath($file) | Should -Be ([IO.Path]::GetFullPath((Join-Path $expected 'powerloom-20261201-1200.dump')))
    }
    It 'fails when the backup container reports no file' {
        { Resolve-BackupFile @('nothing useful') } | Should -Throw '*did not report a file*'
    }
}

Describe 'Updating when the release pointer moved back' {
    BeforeEach {
        $repos = New-ReleaseRepos (Join-Path $TestDrive ([guid]::NewGuid().ToString('N')))
        $script:PowerLoomRoot = $repos.Root
        $origin = Join-Path (Split-Path -Parent (Split-Path -Parent $repos.Root)) 'origin.git'
        $script:Branch = 'release'; $script:VerifySignatures = $false
        $script:LogFolder = Join-Path $repos.Root 'logs'
        $script:PendingFile = Join-Path $LogFolder 'update-pending.json'
        $script:MaxPendingAge = New-TimeSpan -Hours 7
        $script:WaitMinutes = 240
        $script:ReportAttempts = 3; $script:ReportRetrySeconds = 0; $script:UpdaterToken = 'token'
        $script:reports = [Collections.Generic.List[string]]::new()
        Mock Send-Report { param($path, $body) $script:reports.Add("$path $($body.phase) $($body.message)") }
        Mock Invoke-Build {}
        Mock Invoke-Recreate {}
        Mock Restore-PreviousDeploymentSafely { $script:reports.Add('images restored') }
        Mock Write-Host {}
        Invoke-TestGit $origin @('branch', 'releases/2026.12.1', $repos.Previous)
        Invoke-TestGit $origin @('branch', 'releases/2026.12.2', $repos.Latest)
        Invoke-Update (Get-ReleaseCheck)
        $reports.Clear()
        Invoke-TestGit $origin @('branch', '-f', 'release', $repos.Previous)
    }
    It 'offers the move back as one update' {
        $check = Get-ReleaseCheck

        $check.latestCommit | Should -Be $repos.Previous
        $check.commitsBehind | Should -Be 1
    }
    It 'switches the checkout to the earlier release and redeploys' {
        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $repos.Previous
        Get-CheckoutBranch $PowerLoomRoot | Should -Be 'release'
        Get-TestFile $PowerLoomRoot 'app.txt' | Should -Be 'v1'
        Should -Invoke Invoke-Build -Times 2 -Exactly
        $reports | Should -Contain "/api/update/progress idle Updated to $($repos.Previous.Substring(0, 7))."
    }
    It 'refuses a move back that would leave a commit on no remote branch, changing nothing' {
        Set-TestFile $PowerLoomRoot 'own.txt' 'own'
        Save-TestCommit $PowerLoomRoot 'own commit'
        $own = git -C $PowerLoomRoot rev-parse HEAD

        Invoke-Update (Get-ReleaseCheck)

        git -C $PowerLoomRoot rev-parse HEAD | Should -Be $own
        Should -Invoke Invoke-Build -Times 1 -Exactly
        $reports[-1] | Should -BeLike '*failed*local release branch has 1 commit*'
        Test-Path $PendingFile | Should -BeFalse
    }
    It 'leaves a checkout that is not on a published release alone when nothing moved back' {
        Invoke-TestGit $origin @('branch', '-f', 'release', $repos.Latest)
        Invoke-Update (Get-ReleaseCheck)
        Set-TestFile $PowerLoomRoot 'own.txt' 'own'
        Save-TestCommit $PowerLoomRoot 'own commit'

        (Get-ReleaseCheck).commitsBehind | Should -Be 0
    }
}
