BeforeAll {
    $scripts = Join-Path $PSScriptRoot '..'

    # The scripts' functions only, without running the scripts; dot-sourced here so the tests see them.
    function Get-ScriptFunctions([string]$Path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)

        return $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false) | ForEach-Object { [scriptblock]::Create($_.Extent.Text) }
    }

    . (Join-Path $scripts 'Deployment.Apps.ps1')
    . (Join-Path $scripts 'Deployment.Release.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseNotes.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseVersion.ps1')
    . (Join-Path $scripts 'Deployment.UpdateChoices.ps1')

    foreach ($function in Get-ScriptFunctions (Join-Path $scripts 'Update-PowerLoom.ps1')) {
        . $function
    }

    $env:GIT_AUTHOR_NAME = 'test'; $env:GIT_AUTHOR_EMAIL = 'test@example.com'
    $env:GIT_COMMITTER_NAME = 'test'; $env:GIT_COMMITTER_EMAIL = 'test@example.com'

    function Invoke-TestGit([string]$Root, [string[]]$Arguments) {
        git -C $Root -c core.autocrlf=false @Arguments 2>&1 | Out-Null

        if ($LASTEXITCODE -ne 0) {
            throw "git $Arguments failed in $Root"
        }
    }

    function Save-SeedNotes([string]$Seed, [string]$Text) {
        $file = Join-Path $Seed 'PowerLoom/RELEASE-NOTES.md'

        New-Item -ItemType Directory -Force (Split-Path -Parent $file) | Out-Null

        if ($null -eq $Text) {
            Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
        }
        else {
            [IO.File]::WriteAllText($file, $Text, [Text.UTF8Encoding]::new($false))
        }

        Set-Content (Join-Path $Seed 'PowerLoom/app.txt') ([guid]::NewGuid().ToString())
        Invoke-TestGit $Seed @('add', '-A')
        Invoke-TestGit $Seed @('commit', '-qm', 'change')
    }

    # origin with a release branch at $Before (its notes text) and an install cloned from it; then $After is pushed to
    # release and fetched. Returns the install's PowerLoom folder.
    function New-NotesInstall([string]$Folder, [string]$Before, [string]$After) {
        $origin = Join-Path $Folder 'origin.git'
        $seed = Join-Path $Folder 'seed'
        $installed = Join-Path $Folder 'installed'

        New-Item -ItemType Directory -Force $Folder | Out-Null
        Invoke-TestGit $Folder @('init', '-q', '--bare', '-b', 'release', $origin)
        Invoke-TestGit $Folder @('clone', '-q', $origin, $seed)
        Invoke-TestGit $seed @('symbolic-ref', 'HEAD', 'refs/heads/release')
        Save-SeedNotes $seed $Before
        Invoke-TestGit $seed @('push', '-q', 'origin', 'release')
        Invoke-TestGit $Folder @('clone', '-q', '-b', 'release', $origin, $installed)
        Save-SeedNotes $seed $After
        Invoke-TestGit $seed @('push', '-q', 'origin', 'release')
        Invoke-TestGit $installed @('fetch', '-q', 'origin', 'release')

        return Join-Path $installed 'PowerLoom'
    }

    function New-Section([string]$Heading, [int]$Points) {
        return @{ heading = $Heading; items = @(1..$Points | ForEach-Object { "Point $_ of $Heading" }) }
    }
}

Describe 'Reading RELEASE-NOTES.md' {
    It 'reads each "## " section with its "- " points, in file order' {
        $text = "## 2026-12-01 - Faster backlog`n`n- The backlog opens faster.`n- Vault reviews keep their place.`n`n## 2026-11-20`n- Notes show what is new.`n"

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections.Count | Should -Be 2
        $sections[0].heading | Should -Be '2026-12-01 - Faster backlog'
        $sections[0].items | Should -Be @('The backlog opens faster.', 'Vault reviews keep their place.')
        $sections[1].heading | Should -Be '2026-11-20'
        $sections[1].items | Should -Be @('Notes show what is new.')
    }
    It 'ignores the header comment and the text before the first section, even a "## " line and points inside the comment' {
        $text = "# Release notes`n<!--`nFormat:`n## 2020-01-01`n- not a point`n-->`n- also not a point`n## 2026-12-01`n- A point.`n"

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections.Count | Should -Be 1
        $sections[0].heading | Should -Be '2026-12-01'
        $sections[0].items | Should -Be @('A point.')
    }
    It 'reads a file with Windows line endings, and a heading with a dash in its title' {
        $text = "## 2026-12-01 $([char]0x2014) Faster`r`n- One.`r`n- Two.`r`n"

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections[0].heading | Should -Be "2026-12-01 $([char]0x2014) Faster"
        $sections[0].items | Should -Be @('One.', 'Two.')
    }
    It 'leaves out a section without points, lines that are not points and deeper headings' {
        $text = "## 2026-12-01`nSome prose.`n### Sub heading`n## 2026-11-30`n- Kept.`nprose again`n"

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections.Count | Should -Be 1
        $sections[0].heading | Should -Be '2026-11-30'
        $sections[0].items | Should -Be @('Kept.')
    }
    It 'reads "* " lines as points like "- " lines' {
        $sections = @(ConvertFrom-ReleaseNotes "## 2026-12-01`n* Star point.`n- Dash point.`n**Bold prose, not a point.**`n")

        $sections[0].items | Should -Be @('Star point.', 'Dash point.')
    }
    It 'folds indented lines under a point into that point, and not after a blank line or prose' {
        $text = "## 2026-12-01`r`n- A long point`r`n    that goes on`r`n  and on.`r`n- Next point.`r`n`r`n    indented after a blank line`r`n  indented before any point`n"

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections[0].items | Should -Be @('A long point that goes on and on.', 'Next point.')
    }
    It 'keeps a single point as a list' {
        $sections = @(ConvertFrom-ReleaseNotes "## 2026-12-01`n- Only one.`n")

        $json = ConvertTo-Json @{ releaseNotes = @($sections) } -Depth 4 -Compress

        $json | Should -Match '"releaseNotes":\[\{'
        $json | Should -Match '"items":\["Only one\."\]'
    }
    It 'finds no sections in an empty text' {
        @(ConvertFrom-ReleaseNotes '').Count | Should -Be 0
    }
}

Describe 'Choosing the new release notes' {
    It 'takes the remote sections whose heading the local file lacks, newest first' {
        $remote = @((New-Section '2026-12-03' 1), (New-Section '2026-12-02' 1), (New-Section '2026-12-01' 1))
        $local = @((New-Section '2026-12-01' 1))

        $new = Select-NewReleaseNotes $remote $local

        $new.heading | Should -Be @('2026-12-03', '2026-12-02')
    }
    It 'finds nothing new when the local file has every heading, or the remote has none' {
        @(Select-NewReleaseNotes @((New-Section '2026-12-01' 2)) @((New-Section '2026-12-01' 1))).Count | Should -Be 0
        @(Select-NewReleaseNotes @() @((New-Section '2026-12-01' 1))).Count | Should -Be 0
    }
    It 'takes every remote section when the local file has none' {
        @(Select-NewReleaseNotes @((New-Section '2026-12-02' 1), (New-Section '2026-12-01' 1)) @()).Count | Should -Be 2
    }
    It 'sends at most three sections' {
        $remote = @(5..1 | ForEach-Object { New-Section "2026-12-0$_" 1 })

        $new = Select-NewReleaseNotes $remote @()

        $new.heading | Should -Be @('2026-12-05', '2026-12-04', '2026-12-03')
    }
    It 'sends at most twenty points in all, cutting the section that crosses the limit and dropping the rest' {
        $remote = @((New-Section '2026-12-03' 12), (New-Section '2026-12-02' 12), (New-Section '2026-12-01' 12))

        $new = Select-NewReleaseNotes $remote @()

        $new.heading | Should -Be @('2026-12-03', '2026-12-02')
        $new[0].items.Count | Should -Be 12
        $new[1].items.Count | Should -Be 8
        $new[1].items[7] | Should -Be 'Point 8 of 2026-12-02'
    }
}

Describe 'The release notes a check reports' {
    BeforeEach {
        $script:Branch = 'release'
    }
    It 'are the sections origin/release has and the checkout lacks' {
        $before = "## 2026-11-01`n- Old.`n"
        $after = "## 2026-12-01 - New`n- First new.`n- Second new.`n`n## 2026-11-01`n- Old.`n"
        $script:PowerLoomRoot = New-NotesInstall (Join-Path $TestDrive 'new') $before $after

        $notes = @(Get-NewReleaseNotes $PowerLoomRoot $Branch)

        $notes.Count | Should -Be 1
        $notes[0].heading | Should -Be '2026-12-01 - New'
        $notes[0].items | Should -Be @('First new.', 'Second new.')
    }
    It 'read a heading in another language as it is' {
        $heading = "2026-12-01 $([char]0x2014) $([char]0xFC)ber"
        $script:PowerLoomRoot = New-NotesInstall (Join-Path $TestDrive 'utf8') $null "## $heading`n- Point.`n"

        $notes = @(Get-NewReleaseNotes $PowerLoomRoot $Branch)

        $notes[0].heading | Should -Be $heading
    }
    It 'are every section of the release when the checkout has no notes file yet (a checkout on main)' {
        $after = "## 2026-12-02`n- B.`n## 2026-12-01`n- A.`n"
        $script:PowerLoomRoot = New-NotesInstall (Join-Path $TestDrive 'nolocal') $null $after

        $notes = @(Get-NewReleaseNotes $PowerLoomRoot $Branch)

        $notes.heading | Should -Be @('2026-12-02', '2026-12-01')
    }
    It 'are empty when the release has no notes file, or no new section' -ForEach @(
        @{ Case = 'no file'; Before = $null; After = $null },
        @{ Case = 'no new section'; Before = "## 2026-12-01`n- A.`n"; After = "## 2026-12-01`n- A, reworded.`n" }
    ) {
        $script:PowerLoomRoot = New-NotesInstall (Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))) $Before $After

        @(Get-NewReleaseNotes $PowerLoomRoot $Branch).Count | Should -Be 0
    }
    It 'go in the report instead of commit subjects, as lists even for one section with one point' {
        $script:PowerLoomRoot = New-NotesInstall (Join-Path $TestDrive 'report') $null "## 2026-12-01`n- Only one.`n"

        $check = Get-ReleaseCheck

        $check.ContainsKey('changes') | Should -BeFalse
        $check.commitsBehind | Should -Be 1
        $json = ConvertTo-Json $check -Depth 4 -Compress
        $json | Should -Match '"releaseNotes":\[\{'
        $json | Should -Match '"items":\["Only one\."\]'
        $json | Should -Not -Match '"changes"'
    }
}

Describe 'The release notes file of PowerLoom' {
    It 'has the format the updater reads: a placeholder section with points' {
        $text = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../../RELEASE-NOTES.md'))

        $sections = @(ConvertFrom-ReleaseNotes $text)

        $sections.Count | Should -BeGreaterThan 0
        $sections[0].heading | Should -Match '^\d{4}-\d{2}-\d{2}'
        $sections[0].items.Count | Should -BeGreaterThan 0
    }
}
