# The version of a PowerLoom release (user decision 2026-12-03): CalVer "YYYY.M.N", N counting the releases of that month from 1,
# no leading zero on the month. Publish-Release.ps1 writes it to PowerLoom/VERSION, pushes the release to its own branch
# "releases/<version>", moves the "release" pointer there and stamps the version into the newest RELEASE-NOTES.md heading
# ("## <version> - <date> - <title>"); the update check reads VERSION from the pointer and the popup shows it. A release
# without the file (an older one) has no version.

$VersionFile = "VERSION"
$VersionPattern = '^\d{4}\.\d{1,2}\.\d+$'
$HeadingVersionPattern = '^\d{4}\.\d{1,2}\.\d+\s+-\s+'

# The version a revision of the checkout ($Root: the PowerLoom folder) carries; null when it has no VERSION file or the
# file holds anything but a version.
function Read-ReleaseVersion([string]$Root, [string]$Revision) {
    try {
        $line = (Invoke-GitIn $Root @("show", "$($Revision):./$VersionFile")) | Select-Object -First 1
    }
    catch {
        return $null
    }

    $version = "$line".Trim()

    return $(if ($version -match $VersionPattern) { $version } else { $null })
}

# The first free version of $Today's month: one more than the highest "releases/<year>.<month>.<n>" branch of that month, 1
# without one. $Branches: the version branch names of the remote.
function Get-NextReleaseVersion([string[]]$Branches, [datetime]$Today) {
    $prefix = "$($Today.Year).$($Today.Month)."
    $branchPattern = "^$([regex]::Escape("$VersionBranchPrefix$prefix"))(\d+)$"
    $numbers = @($Branches | Where-Object { $_ -match $branchPattern } | ForEach-Object { [int]($_ -replace $branchPattern, '$1') })
    $last = ($numbers | Measure-Object -Maximum).Maximum

    return "$prefix$(1 + [int]$last)"
}

# The notes text with $Version in front of its newest heading; null when there is nothing to stamp: no section, or a newest
# heading the release branch has already ($ShippedHeadings). A heading that already shipped must stay as it is: PCs offer
# the sections whose heading they don't have, so a changed one would offer old notes again as new. A version an earlier,
# unpublished run left on the heading is replaced.
function Add-VersionToNewestNotes([string]$Text, [string]$Version, [string[]]$ShippedHeadings) {
    $newest = @(ConvertFrom-ReleaseNotes $Text) | Select-Object -First 1

    if ($null -eq $newest -or $newest.heading -cin $ShippedHeadings) {
        return $null
    }

    $line = Find-NoteHeading $Text $newest.heading

    if (-not $line.Success) {
        throw "The newest notes heading ""$($newest.heading)"" was not found outside the comments."
    }

    $bare = $newest.heading -replace $HeadingVersionPattern, ''
    $group = $line.Groups["heading"]

    return $Text.Substring(0, $group.Index) + "$Version - $bare" + $Text.Substring($group.Index + $group.Length)
}

# The heading's line outside the HTML comments (the header comment shows example headings); the match keeps the line's own
# end, so its line endings stay.
function Find-NoteHeading([string]$Text, [string]$Heading) {
    $masked = [regex]::Replace($Text, '(?s)<!--.*?-->', { param($comment) $comment.Value -replace '[^\r\n]', ' ' })

    return [regex]::Match($masked, "(?m)^## [ \t]*(?<heading>$([regex]::Escape($Heading)))[ \t]*\r?$")
}
