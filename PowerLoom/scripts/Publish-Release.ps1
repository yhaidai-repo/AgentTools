# Publishes PowerLoom (user decisions 2026-12-03). Every release is a branch of its own, "releases/<version>" (the plural: git
# can't hold "release/x" next to the branch "release"), and "release" is the one pointer branch the PCs follow. The developer
# runs it from the integration checkout on powerloom-flow.
#
# New release (no -Version):
#   - refuses a dirty tree, another branch, a release branch that isn't an ancestor of HEAD (nothing is forced), and a HEAD
#     the release branch has already;
#   - takes the next CalVer version from the remote's "releases/<year>.<month>.*" branches (Deployment.ReleaseVersion.ps1)
#     and writes it to PowerLoom/VERSION;
#   - stamps it into the newest RELEASE-NOTES.md heading, unless the release branch has that heading already (a changed
#     heading that shipped would offer its old notes again as new);
#   - commits "PowerLoom: release <version>", then pushes HEAD to releases/<version> and to release in one atomic push; a
#     failed push takes the commit back.
# Move the pointer (-Version <version>): checks that releases/<version> exists on the remote and moves "release" to it. Going
# back needs a force push; it is --force-with-lease on the commit the pointer has now, so it fails when someone moved it
# meanwhile. The PCs then switch to that release (Update-PowerLoom.ps1).
# -DryRun (-WhatIf) fetches, then prints what it would do and writes, commits and pushes nothing.
#
#   pwsh scripts/Publish-Release.ps1 [-DryRun] [-Version 2026.12.2] [-Branch powerloom-flow] [-ReleaseBranch release] [-ReleaseUrl <url>]
param(
    [string]$Version,
    [string]$Branch = "powerloom-flow",
    [string]$ReleaseBranch = "release",
    [string]$ReleaseUrl = "https://github.com/yhaidai-repo/AgentTools.git",
    [Alias("WhatIf")]
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$PowerLoomRoot = Split-Path -Parent $PSScriptRoot

. "$PSScriptRoot/Deployment.Release.ps1"
. "$PSScriptRoot/Deployment.ReleaseNotes.ps1"
. "$PSScriptRoot/Deployment.ReleaseVersion.ps1"

function Assert-ReleasableCheckout {
    $current = Get-CheckoutBranch $PowerLoomRoot

    if ($current -ne $Branch) {
        throw "Publish from $Branch; this checkout is on $(if ($current) { $current } else { 'a detached commit' })."
    }

    if (@(Invoke-GitIn $PowerLoomRoot @("status", "--porcelain", "--untracked-files=no")).Count -gt 0) {
        throw "The checkout has uncommitted changes; commit or discard them, then publish."
    }
}

# Gets the pointer and the version branches of the release URL.
function Update-ReleaseRefs {
    Invoke-GitIn $PowerLoomRoot @("fetch", "--quiet", $ReleaseUrl, "+refs/heads/${ReleaseBranch}:refs/remotes/origin/$ReleaseBranch", "+refs/heads/$($VersionBranchPrefix)*:refs/remotes/origin/$($VersionBranchPrefix)*") | Out-Null
}

# The remote's branches as @{ "releases/2026.12.1" = "<sha>"; release = "<sha>" }.
function Get-RemoteReleaseBranches {
    $lines = Invoke-GitIn $PowerLoomRoot @("ls-remote", "--heads", $ReleaseUrl, "refs/heads/$ReleaseBranch", "refs/heads/$($VersionBranchPrefix)*")
    $branches = @{}

    foreach ($line in $lines) {
        $sha, $ref = $line -split "\s+", 2
        $branches[$ref.Trim() -replace '^refs/heads/', ''] = $sha
    }

    return $branches
}

function Assert-ReleaseIsBehindHead {
    $remote = "origin/$ReleaseBranch"

    git -C $PowerLoomRoot merge-base --is-ancestor $remote HEAD

    if ($LASTEXITCODE -ne 0) {
        throw "$remote is not an ancestor of HEAD; bring it in (merge or rebase) first. Nothing is forced."
    }

    if ((Get-Commit "HEAD") -eq (Get-Commit $remote)) {
        throw "HEAD is already the release; there is nothing new to publish."
    }
}

function Get-Commit([string]$Revision) {
    return Invoke-GitIn $PowerLoomRoot @("rev-parse", $Revision) | Select-Object -First 1
}

function Read-NotesFile([string]$Path) {
    return [IO.File]::ReadAllText($Path, [Text.UTF8Encoding]::new($false))
}

# Writes the text as UTF-8 and keeps the byte order mark the file had.
function Write-TextKeepingBom([string]$Path, [string]$Text) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF

    [IO.File]::WriteAllText($Path, $Text, [Text.UTF8Encoding]::new($hasBom))
}

# The notes file's new text; null when the newest section already shipped (or there is none).
function Get-StampedNotes([string]$NewVersion) {
    $notesPath = Join-Path $PowerLoomRoot $ReleaseNotesFile
    $shipped = @(ConvertFrom-ReleaseNotes (Read-ReleaseNotes $PowerLoomRoot "origin/$ReleaseBranch") | ForEach-Object { $_.heading })

    return Add-VersionToNewestNotes (Read-NotesFile $notesPath) $NewVersion $shipped
}

function Get-PublishPush([string]$NewVersion) {
    return "git push --atomic $ReleaseUrl HEAD:refs/heads/$VersionBranchPrefix$NewVersion HEAD:refs/heads/$ReleaseBranch"
}

function Show-ReleasePlan([string]$NewVersion, [string]$Notes) {
    Write-Host "Dry run: nothing is written, committed or pushed."
    Write-Host "Version: $NewVersion"
    Write-Host "Files it would change:"
    Write-Host "  PowerLoom/$VersionFile"

    if ($Notes) {
        Write-Host "  PowerLoom/$ReleaseNotesFile (the newest heading gets the version)"
    }
    else {
        Write-Host "  (the release notes are left alone: their newest section is on $ReleaseBranch already, or there is none)"
    }

    Write-Host "Commands:"
    Write-Host "  git commit -m `"PowerLoom: release $NewVersion`""
    Write-Host "  $(Get-PublishPush $NewVersion)"
}

function Save-ReleaseFiles([string]$NewVersion, [string]$Notes) {
    [IO.File]::WriteAllText((Join-Path $PowerLoomRoot $VersionFile), "$NewVersion`n", [Text.UTF8Encoding]::new($false))

    if ($Notes) {
        Write-TextKeepingBom (Join-Path $PowerLoomRoot $ReleaseNotesFile) $Notes
    }
}

function Save-ReleaseCommit([string]$NewVersion, [bool]$IsNotesStamped) {
    $files = @($VersionFile) + @($(if ($IsNotesStamped) { $ReleaseNotesFile }))

    Invoke-GitIn $PowerLoomRoot (@("add", "--") + $files) | Out-Null
    Invoke-GitIn $PowerLoomRoot @("commit", "--quiet", "-m", "PowerLoom: release $NewVersion") | Out-Null
}

function Push-Release([string]$NewVersion, [string]$Before) {
    try {
        Invoke-GitIn $PowerLoomRoot @("push", "--atomic", $ReleaseUrl, "HEAD:refs/heads/$VersionBranchPrefix$NewVersion", "HEAD:refs/heads/$ReleaseBranch") | Out-Null
    }
    catch {
        Invoke-GitIn $PowerLoomRoot @("reset", "--quiet", "--hard", $Before) | Out-Null

        throw "The push failed, so the release commit is taken back. $($_.Exception.Message)"
    }
}

function Publish-NewRelease {
    Assert-ReleasableCheckout
    Update-ReleaseRefs
    Assert-ReleaseIsBehindHead

    $remote = Get-RemoteReleaseBranches
    $newVersion = Get-NextReleaseVersion @($remote.Keys) (Get-Date)
    $notes = Get-StampedNotes $newVersion

    if ($DryRun) {
        Show-ReleasePlan $newVersion $notes

        return
    }

    $before = Get-Commit "HEAD"

    Save-ReleaseFiles $newVersion $notes
    Save-ReleaseCommit $newVersion ([bool]$notes)
    Push-Release $newVersion $before
    Write-Host "Published PowerLoom $newVersion to $VersionBranchPrefix$newVersion and moved $ReleaseBranch there."

    if (-not $notes) {
        Write-Host "The release notes were left alone: their newest section is on $ReleaseBranch already."
    }
}

function Get-PointerPush([string]$Target, [string]$Current) {
    return "git push --force-with-lease=refs/heads/${ReleaseBranch}:$Current $ReleaseUrl ${Target}:refs/heads/$ReleaseBranch"
}

# Moves the pointer to a published version: forward or back, to the commit the version branch has.
function Move-ReleasePointer([string]$ToVersion) {
    if ($ToVersion -notmatch $VersionPattern) {
        throw "'$ToVersion' is not a version (YYYY.M.N)."
    }

    $remote = Get-RemoteReleaseBranches
    $target = $remote["$VersionBranchPrefix$ToVersion"]
    $current = $remote[$ReleaseBranch]

    if (-not $target) {
        throw "$VersionBranchPrefix$ToVersion doesn't exist on the remote; there are: $((@($remote.Keys | Where-Object { $_ -ne $ReleaseBranch } | Sort-Object)) -join ', ')."
    }

    if ($target -eq $current) {
        Write-Host "$ReleaseBranch is on $ToVersion already."

        return
    }

    Update-ReleaseRefs
    Write-Host "$(if ($DryRun) { 'Dry run: nothing is pushed. ' })Moving $ReleaseBranch from $($current.Substring(0, 7)) to $ToVersion ($($target.Substring(0, 7)))."
    Write-Host "  $(Get-PointerPush $target $current)"

    if (-not $DryRun) {
        Invoke-GitIn $PowerLoomRoot @("push", "--force-with-lease=refs/heads/${ReleaseBranch}:$current", $ReleaseUrl, "${target}:refs/heads/$ReleaseBranch") | Out-Null
        Write-Host "Moved $ReleaseBranch to $ToVersion."
    }
}

if ($Version) {
    Move-ReleasePointer $Version
}
else {
    Publish-NewRelease
}
