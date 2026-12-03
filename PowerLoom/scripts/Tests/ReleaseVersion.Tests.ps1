BeforeAll {
    $scripts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

    . (Join-Path $scripts 'Deployment.Release.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseNotes.ps1')
    . (Join-Path $scripts 'Deployment.ReleaseVersion.ps1')

    $env:GIT_AUTHOR_NAME = 'test'; $env:GIT_AUTHOR_EMAIL = 'test@example.com'
    $env:GIT_COMMITTER_NAME = 'test'; $env:GIT_COMMITTER_EMAIL = 'test@example.com'

    $script:NewestUnshipped = "## 2026-12-03 - New thing`n`n- One.`n- Two.`n`n## 2026-12-02 - Shipped`n`n- Old.`n"
}

Describe 'Getting the next release version' {
    It 'starts at 1 when the month has no version branch' {
        Get-NextReleaseVersion @() ([datetime]'2026-12-03') | Should -Be '2026.12.1'
    }
    It 'counts on from the highest version branch of the month' {
        Get-NextReleaseVersion @('releases/2026.12.1', 'releases/2026.12.3', 'releases/2026.12.2') ([datetime]'2026-12-20') | Should -Be '2026.12.4'
    }
    It 'compares numbers, not text, so 10 comes after 9' {
        Get-NextReleaseVersion @('releases/2026.12.9', 'releases/2026.12.10') ([datetime]'2026-12-20') | Should -Be '2026.12.11'
    }
    It 'starts at 1 again in a new month and a new year' {
        Get-NextReleaseVersion @('releases/2026.12.5') ([datetime]'2027-01-02') | Should -Be '2027.1.1'
        Get-NextReleaseVersion @('releases/2026.11.7', 'releases/2026.12.5') ([datetime]'2026-12-31') | Should -Be '2026.12.6'
        Get-NextReleaseVersion @('releases/2026.11.7') ([datetime]'2026-12-01') | Should -Be '2026.12.1'
    }
    It 'writes the month without a leading zero and ignores the other months and other branches' {
        Get-NextReleaseVersion @('releases/2026.1.4', 'releases/2026.10.9', 'releases/2026.12.2', 'releases/2025.1.8', 'releases/2026.1.x', 'release-2026.1.9') ([datetime]'2026-01-15') | Should -Be '2026.1.5'
    }
}

Describe 'Stamping the version into the release notes' {
    It 'puts the version in front of the newest heading when the release branch lacks it' {
        $stamped = Add-VersionToNewestNotes $NewestUnshipped '2026.12.3' @('2026-12-02 - Shipped')

        $stamped | Should -Be "## 2026.12.3 - 2026-12-03 - New thing`n`n- One.`n- Two.`n`n## 2026-12-02 - Shipped`n`n- Old.`n"
    }
    It 'leaves a heading that already shipped alone and returns nothing' {
        Add-VersionToNewestNotes $NewestUnshipped '2026.12.3' @('2026-12-03 - New thing', '2026-12-02 - Shipped') | Should -BeNullOrEmpty
    }
    It 'returns nothing for a file without sections' {
        Add-VersionToNewestNotes "<!-- header -->`n" '2026.12.3' @() | Should -BeNullOrEmpty
    }
    It 'keeps Windows line endings and the header comment, whose example heading is not the newest' {
        $text = "<!--`n## 2020-01-01 - Example`n-->`r`n`r`n## 2026-12-03 - New`r`n- One.`r`n"

        $stamped = Add-VersionToNewestNotes $text '2026.12.3' @()

        $stamped | Should -Be "<!--`n## 2020-01-01 - Example`n-->`r`n`r`n## 2026.12.3 - 2026-12-03 - New`r`n- One.`r`n"
    }
    It 'replaces a version an earlier unpublished run left on the heading' {
        $stamped = Add-VersionToNewestNotes "## 2026.12.2 - 2026-12-03 - New`n- One.`n" '2026.12.3' @()

        $stamped | Should -Be "## 2026.12.3 - 2026-12-03 - New`n- One.`n"
    }
    It 'is read by the notes parser with the version in the heading' {
        $sections = @(ConvertFrom-ReleaseNotes (Add-VersionToNewestNotes $NewestUnshipped '2026.12.3' @()))

        $sections[0].heading | Should -Be '2026.12.3 - 2026-12-03 - New thing'
        $sections[0].items | Should -Be @('One.', 'Two.')
    }
}

Describe 'Reading the version of a release' {
    BeforeAll {
        $repo = Join-Path $TestDrive 'repo'
        New-Item -ItemType Directory -Force (Join-Path $repo 'PowerLoom') | Out-Null
        git -C $repo init -q -b main
        Set-Content (Join-Path $repo 'PowerLoom/other.txt') 'x'
        git -C $repo add -A
        git -C $repo commit -qm 'without version'
        [IO.File]::WriteAllText((Join-Path $repo 'PowerLoom/VERSION'), "2026.12.3`n")
        git -C $repo add -A
        git -C $repo commit -qm 'with version'
        $script:Root = Join-Path $repo 'PowerLoom'
    }

    It 'reads the one line of VERSION' {
        Read-ReleaseVersion $Root 'HEAD' | Should -Be '2026.12.3'
    }
    It 'is null, without an error, for a release without the file' {
        Read-ReleaseVersion $Root 'HEAD~1' | Should -BeNullOrEmpty
    }
    It 'is null for a revision that does not exist' {
        Read-ReleaseVersion $Root 'origin/release' | Should -BeNullOrEmpty
    }
    It 'is null when the file holds something else' {
        [IO.File]::WriteAllText((Join-Path $Root 'VERSION'), "not a version`n")
        git -C $Root add -A
        git -C $Root commit -qm 'garbage'

        Read-ReleaseVersion $Root 'HEAD' | Should -BeNullOrEmpty
    }
}
