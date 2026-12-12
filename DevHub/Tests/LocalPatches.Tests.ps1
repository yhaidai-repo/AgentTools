BeforeAll {
    $script:Patcher = Join-Path (Split-Path -Parent $PSScriptRoot) 'Use-LocalPatches.ps1'

    function New-Repo() {
        $repo = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Path $repo | Out-Null
        & git -C $repo init -b main --quiet
        Set-Content -LiteralPath (Join-Path $repo 'source.txt') -Value 'one'
        & git -C $repo add source.txt
        & git -C $repo -c user.name=Tests -c user.email=tests@example.invalid commit -m fixture --quiet --no-gpg-sign

        return $repo
    }

    function New-ProjectFolder([switch] $WithPatch) {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))

        New-Item -ItemType Directory -Force -Path $folder | Out-Null

        if ($WithPatch) {
            New-Item -ItemType Directory -Path (Join-Path $folder 'patches') | Out-Null
            $patch = "diff --git a/source.txt b/source.txt`n--- a/source.txt`n+++ b/source.txt`n@@ -1 +1 @@`n-one`n+patched`n"
            Set-Content -LiteralPath (Join-Path $folder 'patches' 'test.patch') -Value $patch -NoNewline
        }

        return $folder
    }

    function Invoke-Patcher([string] $ProjectFolder, [string[]] $Arguments) {
        $saved = $env:DEV_SECRETS_STORE_DIR
        $env:DEV_SECRETS_STORE_DIR = $ProjectFolder

        try {
            $output = & pwsh -NoProfile -File $script:Patcher @Arguments 2>&1

            return @{ Output = ($output | Out-String); ExitCode = $LASTEXITCODE }
        }
        finally {
            $env:DEV_SECRETS_STORE_DIR = $saved
        }
    }
}

Describe 'Use-LocalPatches' {
    It 'applies the patches of the project folder when no folder is named' {
        $repo = New-Repo

        $result = Invoke-Patcher (New-ProjectFolder -WithPatch) @('-Repo', $repo)

        $result.ExitCode | Should -Be 0
        Get-Content -LiteralPath (Join-Path $repo 'source.txt') | Should -Be 'patched'
    }

    It 'does nothing for a project without patches' {
        $result = Invoke-Patcher (New-ProjectFolder) @('-Repo', (New-Repo))

        $result.ExitCode | Should -Be 0
        $result.Output | Should -Match 'No patches'
    }

    It 'refuses a project name without a project folder' {
        $saved = @{ DEV_SECRETS_PROJECT = $env:DEV_SECRETS_PROJECT; DEV_SECRETS_VALUES_DIR = $env:DEV_SECRETS_VALUES_DIR }
        $env:DEV_SECRETS_PROJECT = 'mistyped'
        $env:DEV_SECRETS_VALUES_DIR = Join-Path $TestDrive 'values'

        try {
            $result = Invoke-Patcher $null @('-Repo', (New-Repo))
        }
        finally {
            $env:DEV_SECRETS_PROJECT = $saved.DEV_SECRETS_PROJECT
            $env:DEV_SECRETS_VALUES_DIR = $saved.DEV_SECRETS_VALUES_DIR
        }

        $result.ExitCode | Should -Not -Be 0
        $result.Output | Should -Match 'Project folder not found'
        $result.Output | Should -Not -Match 'No patches'
    }

    It 'refuses a named patch folder that does not exist' {
        $result = Invoke-Patcher (New-ProjectFolder) @('-Repo', (New-Repo), '-PatchDir', (Join-Path $TestDrive 'missing'))

        $result.ExitCode | Should -Not -Be 0
        $result.Output | Should -Match 'Patch folder not found'
    }

    It 'releases only the patches of this repo and skips the others without touching them' {
        $repo = New-Repo
        $folder = New-ProjectFolder -WithPatch
        $foreign = "diff --git a/other.txt b/other.txt`n--- a/other.txt`n+++ b/other.txt`n@@ -1 +1 @@`n-one`n+two`n"

        Set-Content -LiteralPath (Join-Path $folder 'patches' 'foreign.patch') -Value $foreign -NoNewline
        Invoke-Patcher $folder @('-Repo', $repo) | Out-Null

        $result = Invoke-Patcher $folder @('-Repo', $repo, '-Release')

        $result.ExitCode | Should -Be 0
        $result.Output | Should -Match 'foreign.patch: not for this repo, skipped'
        $result.Output | Should -Match 'Released 1 patch'
    }

    It 'fails and names the patch when its files cannot be hidden from git' {
        $repo = New-Repo
        $folder = New-ProjectFolder
        $patches = Join-Path $folder 'patches'
        $patch = "diff --git a/untracked.txt b/untracked.txt`n--- a/untracked.txt`n+++ b/untracked.txt`n@@ -1 +1 @@`n-one`n+two`n"

        New-Item -ItemType Directory -Path $patches | Out-Null
        Set-Content -LiteralPath (Join-Path $repo 'untracked.txt') -Value 'one'
        Set-Content -LiteralPath (Join-Path $patches 'untracked.patch') -Value $patch -NoNewline

        $result = Invoke-Patcher $folder @('-Repo', $repo)

        $result.ExitCode | Should -Not -Be 0
        $result.Output | Should -Match 'update-index.*failed for untracked.patch'
        $result.Output | Should -Not -Match 'hidden from git'
    }
}
