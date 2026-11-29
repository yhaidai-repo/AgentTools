# The release notes the update popup shows (user decisions 2026-11-29 and 2026-11-30: not the commit subjects): RELEASE-NOTES.md
# in the PowerLoom folder, newest section first, each "## <date>" (optionally with a title) followed by "- " (or "* ") points, a long point
# continued on indented lines. The
# updater sends the sections the release branch has and this checkout doesn't; Update-PowerLoom.ps1 reports them.

$ReleaseNotesFile = "RELEASE-NOTES.md"
$MaxNoteSections = 3
$MaxNoteItems = 20

# The sections of a notes file, in file order, each @{ heading; items }; text before the first "## " and HTML comments are
# not notes, and a section without points is left out.
function ConvertFrom-ReleaseNotes([string]$Text) {
    $body = [regex]::Replace($Text, '(?s)<!--.*?-->', '')
    $parts = [regex]::Split($body, '(?m)^## ') | Select-Object -Skip 1

    return @($parts | ForEach-Object { ConvertTo-NoteSection $_ } | Where-Object { $_.items.Count -gt 0 })
}

function ConvertTo-NoteSection([string]$Part) {
    $lines = $Part -split "`r?`n"
    $items = [Collections.Generic.List[string]]::new()
    $isOpen = $false

    foreach ($line in ($lines | Select-Object -Skip 1)) {
        $isOpen = Add-NoteLine $items $line $isOpen
    }

    return @{ heading = $lines[0].Trim(); items = @($items) }
}

# A "- " or "* " line starts a point; an indented line right after a point continues it. True when the line belonged to a
# point, so the next indented line may continue it too.
function Add-NoteLine([Collections.Generic.List[string]]$Items, [string]$Line, [bool]$IsOpen) {
    if ($Line -match '^[-*]\s+(\S.*)$') {
        $Items.Add($Matches[1].Trim())

        return $true
    }

    if (-not $IsOpen -or $Line -notmatch '^\s+(\S.*)$') {
        return $false
    }

    $Items[$Items.Count - 1] += " $($Matches[1].Trim())"

    return $true
}

# The remote's sections whose heading the local file doesn't have, newest first, cut to the most the popup shows.
function Select-NewReleaseNotes([object[]]$Remote, [object[]]$Local, [int]$MaxSections = $MaxNoteSections, [int]$MaxItems = $MaxNoteItems) {
    $known = @($Local | ForEach-Object { $_.heading })
    $fresh = @($Remote | Where-Object { $_.heading -cnotin $known } | Select-Object -First $MaxSections)

    return @(Limit-NoteItems $fresh $MaxItems)
}

function Limit-NoteItems([object[]]$Sections, [int]$Max) {
    $left = $Max

    foreach ($section in $Sections) {
        $items = @($section.items | Select-Object -First $left)
        $left -= $items.Count

        if ($items.Count -gt 0) {
            @{ heading = $section.heading; items = $items }
        }
    }
}

# A revision without the file (an older release, no network for the fetch) has no notes.
function Read-ReleaseNotes([string]$Root, [string]$Revision) {
    $encoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = [Text.Encoding]::UTF8

    try {
        return (Invoke-GitIn $Root @("show", "$($Revision):./$ReleaseNotesFile")) -join "`n"
    }
    catch {
        return ""
    }
    finally {
        [Console]::OutputEncoding = $encoding
    }
}

# $Root: the PowerLoom folder of the checkout; $Branch: the release branch, fetched already.
function Get-NewReleaseNotes([string]$Root, [string]$Branch) {
    $remote = ConvertFrom-ReleaseNotes (Read-ReleaseNotes $Root "origin/$Branch")
    $local = ConvertFrom-ReleaseNotes (Read-ReleaseNotes $Root "HEAD")

    return @(Select-NewReleaseNotes $remote $local)
}
