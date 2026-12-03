BeforeAll {
    $scripts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
    $script:PublishFiles = @('Publish-Release.ps1', 'Deployment.Release.ps1', 'Deployment.ReleaseNotes.ps1', 'Deployment.ReleaseVersion.ps1')

    $env:GIT_AUTHOR_NAME = 'test'; $env:GIT_AUTHOR_EMAIL = 'test@example.com'
    $env:GIT_COMMITTER_NAME = 'test'; $env:GIT_COMMITTER_EMAIL = 'test@example.com'

    function Invoke-TestGit([string]$Root, [string[]]$Arguments) {
        $output = git -C $Root -c core.autocrlf=false @Arguments 2>&1

        if ($LASTEXITCODE -ne 0) {
            throw "git $Arguments failed in ${Root}: $output"
        }

        return @($output | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] } | ForEach-Object { "$_" })
    }

    function Save-RepoFile([string]$Root, [string]$Name, [string]$Text) {
        $path = Join-Path $Root $Name

        New-Item -ItemType Directory -Force (Split-Path -Parent $path) | Out-Null
        [IO.File]::WriteAllText($path, $Text, [Text.UTF8Encoding]::new($false))
        Invoke-TestGit $Root @('add', '-A') | Out-Null
        Invoke-TestGit $Root @('commit', '-q', '--allow-empty', '-m', "change $Name") | Out-Null
    }

    # A bare "GitHub" with a release branch, and a clone on powerloom-flow one commit ahead of it that holds the scripts.
    # $Shipped / $Ahead: the notes the release branch has, and the notes of the commit on top.
    function New-PublishRepo([string]$Folder, [string]$Shipped, [string]$Ahead) {
        $origin = Join-Path $Folder 'origin.git'
        $work = Join-Path $Folder 'work'

        New-Item -ItemType Directory -Force $Folder | Out-Null
        Invoke-TestGit $Folder @('init', '-q', '--bare', '-b', 'release', $origin) | Out-Null
        Invoke-TestGit $Folder @('init', '-q', '-b', 'release', $work) | Out-Null

        foreach ($file in $PublishFiles) {
            Save-RepoFile $work "PowerLoom/scripts/$file" ([IO.File]::ReadAllText((Join-Path $scripts $file)))
        }

        Save-RepoFile $work 'PowerLoom/RELEASE-NOTES.md' $Shipped
        Invoke-TestGit $work @('push', '-q', $origin, 'release') | Out-Null
        Invoke-TestGit $work @('remote', 'add', 'origin', $origin) | Out-Null
        Invoke-TestGit $work @('checkout', '-q', '-b', 'powerloom-flow') | Out-Null
        Save-RepoFile $work 'PowerLoom/RELEASE-NOTES.md' $Ahead

        return @{ Origin = $origin; Work = $work; Script = Join-Path $work 'PowerLoom/scripts/Publish-Release.ps1' }
    }

    # The script as its own process, as the developer runs it; the output and the exit code.
    function Invoke-Publish($Repo, [string[]]$Arguments) {
        $output = & pwsh -NoProfile -File $Repo.Script -ReleaseUrl $Repo.Origin @Arguments 2>&1 | ForEach-Object { "$_" }

        return @{ Output = ($output -join "`n"); ExitCode = $LASTEXITCODE }
    }

    function Get-RepoState($Repo) {
        $head = Invoke-TestGit $Repo.Work @('rev-parse', 'HEAD')
        $status = Invoke-TestGit $Repo.Work @('status', '--porcelain')
        $branches = Invoke-TestGit $Repo.Origin @('branch', '--list')
        $release = Invoke-TestGit $Repo.Origin @('rev-parse', 'release')

        return @($head, $status, $branches, $release) -join '|'
    }

    $script:Shipped = "## 2026-12-02 - Shipped`n- Old.`n"
    $script:Fresh = "## 2026-12-03 - Fresh`n- New.`n`n## 2026-12-02 - Shipped`n- Old.`n"
    $script:Month = "$((Get-Date).Year).$((Get-Date).Month)"
}

Describe 'Publishing a release' {
    It 'writes VERSION, stamps the new heading, commits, and pushes the version branch and the release pointer' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'publish') $Shipped $Fresh
        $version = "$Month.1"

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Be 0 -Because $run.Output
        (Invoke-TestGit $repo.Work @('log', '-1', '--format=%s')) | Should -Be "PowerLoom: release $version"
        (Invoke-TestGit $repo.Origin @('show', 'release:PowerLoom/VERSION')) | Should -Be $version
        (Invoke-TestGit $repo.Origin @('show', 'release:PowerLoom/RELEASE-NOTES.md')) | Should -Contain "## $version - 2026-12-03 - Fresh"
        (Invoke-TestGit $repo.Origin @('show', "releases/${version}:PowerLoom/VERSION")) | Should -Be $version
        (Invoke-TestGit $repo.Origin @('rev-parse', "releases/$version")) | Should -Be (Invoke-TestGit $repo.Work @('rev-parse', 'HEAD'))
        (Invoke-TestGit $repo.Origin @('tag')) | Should -BeNullOrEmpty
        (Invoke-TestGit $repo.Origin @('rev-parse', 'release')) | Should -Be (Invoke-TestGit $repo.Work @('rev-parse', 'HEAD'))
    }
    It 'numbers the next release of the month after the version branches it finds on the remote' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'second') $Shipped $Fresh
        Invoke-TestGit $repo.Origin @('branch', "releases/$Month.4", 'release') | Out-Null

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Be 0 -Because $run.Output
        (Invoke-TestGit $repo.Origin @('show', 'release:PowerLoom/VERSION')) | Should -Be "$Month.5"
    }
    It 'leaves the notes alone when their newest heading is on the release branch already, and says so' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'nonotes') $Shipped $Shipped
        Save-RepoFile $repo.Work 'PowerLoom/app.txt' 'a change'

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Be 0 -Because $run.Output
        $run.Output | Should -Match 'release notes were left alone'
        (Invoke-TestGit $repo.Origin @('show', 'release:PowerLoom/RELEASE-NOTES.md')) -join "`n" | Should -Be $Shipped.TrimEnd("`n")
        (Invoke-TestGit $repo.Origin @('show', 'release:PowerLoom/VERSION')) | Should -Be "$Month.1"
    }
    It 'takes its commit back when the push fails' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'pushfail') $Shipped $Fresh
        $before = Invoke-TestGit $repo.Work @('rev-parse', 'HEAD')
        Set-Content (Join-Path $repo.Origin 'hooks/pre-receive') "#!/bin/sh`nexit 1`n"

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match 'taken back'
        Invoke-TestGit $repo.Work @('rev-parse', 'HEAD') | Should -Be $before
    }
}

Describe 'Dry run' {
    It 'prints the version, the files and the push command, and changes nothing' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'dry') $Shipped $Fresh
        $before = Get-RepoState $repo

        $run = Invoke-Publish $repo @('-DryRun')

        $run.ExitCode | Should -Be 0 -Because $run.Output
        $run.Output | Should -Match "Version: $([regex]::Escape($Month))\.1"
        $run.Output | Should -Match 'PowerLoom/VERSION'
        $run.Output | Should -Match 'RELEASE-NOTES.md \(the newest heading gets the version\)'
        $run.Output | Should -Match 'git push --atomic .* HEAD:refs/heads/releases/\d{4}\.\d{1,2}\.1 HEAD:refs/heads/release'
        Get-RepoState $repo | Should -Be $before
        Test-Path (Join-Path $repo.Work 'PowerLoom/VERSION') | Should -BeFalse
    }
    It 'is also called -WhatIf, and says when the notes would be left alone' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'whatif') $Shipped $Shipped
        Save-RepoFile $repo.Work 'PowerLoom/app.txt' 'a change'
        $before = Get-RepoState $repo

        $run = Invoke-Publish $repo @('-WhatIf')

        $run.ExitCode | Should -Be 0 -Because $run.Output
        $run.Output | Should -Match 'release notes are left alone'
        Get-RepoState $repo | Should -Be $before
    }
}

Describe 'Refusing to publish' {
    It 'refuses a dirty tree' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'dirty') $Shipped $Fresh
        Add-Content (Join-Path $repo.Work 'PowerLoom/RELEASE-NOTES.md') 'edit'

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match 'uncommitted changes'
    }
    It 'refuses another branch' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'branch') $Shipped $Fresh
        Invoke-TestGit $repo.Work @('checkout', '-q', '-b', 'feature/x') | Out-Null

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match 'Publish from powerloom-flow; this checkout is on feature/x'
    }
    It 'refuses a release branch that is not an ancestor, and pushes nothing' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'diverged') $Shipped $Fresh
        $other = Join-Path $TestDrive 'diverged-other'
        Invoke-TestGit $TestDrive @('clone', '-q', '-b', 'release', $repo.Origin, $other) | Out-Null
        Save-RepoFile $other 'PowerLoom/elsewhere.txt' 'someone else'
        Invoke-TestGit $other @('push', '-q', 'origin', 'release') | Out-Null
        $released = Invoke-TestGit $repo.Origin @('rev-parse', 'release')

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match 'not an ancestor'
        Invoke-TestGit $repo.Origin @('rev-parse', 'release') | Should -Be $released
        Invoke-TestGit $repo.Origin @('branch', '--list', 'releases/*') | Should -BeNullOrEmpty
    }
    It 'refuses a HEAD that is the release already' {
        $repo = New-PublishRepo (Join-Path $TestDrive 'same') $Shipped $Shipped
        Invoke-TestGit $repo.Work @('reset', '-q', '--hard', 'release') | Out-Null

        $run = Invoke-Publish $repo @()

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match 'nothing new to publish'
    }
}

Describe 'Moving the release pointer to a published version' {
    BeforeAll {
        # Two published versions; the pointer is on the second.
        function New-TwoVersionRepo([string]$Name) {
            $repo = New-PublishRepo (Join-Path $TestDrive $Name) $Shipped $Fresh

            (Invoke-Publish $repo @()).ExitCode | Should -Be 0
            Save-RepoFile $repo.Work 'PowerLoom/app.txt' 'second'
            (Invoke-Publish $repo @()).ExitCode | Should -Be 0

            return $repo
        }
    }

    It 'moves the pointer back to an earlier version with a lease on the current commit' {
        $repo = New-TwoVersionRepo 'back'
        $first = Invoke-TestGit $repo.Origin @('rev-parse', "releases/$Month.1")

        $run = Invoke-Publish $repo @('-Version', "$Month.1")

        $run.ExitCode | Should -Be 0 -Because $run.Output
        Invoke-TestGit $repo.Origin @('rev-parse', 'release') | Should -Be $first
        Invoke-TestGit $repo.Origin @('rev-parse', "releases/$Month.2") | Should -Not -Be $first
    }
    It 'moves it forward again' {
        $repo = New-TwoVersionRepo 'forward'
        (Invoke-Publish $repo @('-Version', "$Month.1")).ExitCode | Should -Be 0

        $run = Invoke-Publish $repo @('-Version', "$Month.2")

        $run.ExitCode | Should -Be 0 -Because $run.Output
        Invoke-TestGit $repo.Origin @('rev-parse', 'release') | Should -Be (Invoke-TestGit $repo.Origin @('rev-parse', "releases/$Month.2"))
    }
    It 'refuses a version that has no branch on the remote and names the ones there are' {
        $repo = New-TwoVersionRepo 'unknown'
        $before = Get-RepoState $repo

        $run = Invoke-Publish $repo @('-Version', "$Month.9")

        $run.ExitCode | Should -Not -Be 0
        $run.Output | Should -Match "releases/$([regex]::Escape($Month)).9 doesn't exist"
        Get-RepoState $repo | Should -Be $before
    }
    It 'prints the force-with-lease push and changes nothing in a dry run' {
        $repo = New-TwoVersionRepo 'drymove'
        $before = Get-RepoState $repo

        $run = Invoke-Publish $repo @('-Version', "$Month.1", '-DryRun')

        $run.ExitCode | Should -Be 0 -Because $run.Output
        $run.Output | Should -Match 'git push --force-with-lease=refs/heads/release:[0-9a-f]{40} '
        Get-RepoState $repo | Should -Be $before
    }
}
