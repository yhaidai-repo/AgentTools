# A fact is a short claim proven right (record kind `facts`, ids FACT-nnn). The claim is the heading; the metadata line carries
# the status, both dates and the date it needs a re-check; an optional **Checked in** line names where it was checked.
# Until a fact is re-checked it stays Current; the vault review marks it Stale, the user retires it. The caller works out both
# dates from one clock reading (`date`, the day it is recorded, and `recheckAfter`, the day it is re-checked after: its period
# is the caller's to know), so this module holds no default period.

function ConvertTo-FactLine {
    param(
        [Parameter(Mandatory)][object]$InputObject,
        [Parameter(Mandatory)][string]$Id,
        [Parameter(Mandatory)][string]$Date
    )

    $lines = @(
        "## $Id $($InputObject.title.Trim())"
        "> **Current** · Created $Date · Updated $Date · Re-check after $(([string]$InputObject.recheckAfter).Trim())"
    )
    if (-not [string]::IsNullOrWhiteSpace($InputObject.checkedIn)) {
        $lines += @('', "**Checked in**: $($InputObject.checkedIn.Trim())")
    }

    return $lines + @(ConvertTo-FactContextLine -Context $InputObject.context -Date $Date)
}

function ConvertTo-FactContextLine {
    param([object]$Context, [Parameter(Mandatory)][string]$Date)

    if (-not $Context) {
        return @()
    }

    $references = @()
    if ($Context.pbiId) { $references += "pbi:$($Context.pbiId)" }
    if ($Context.taskId) { $references += "task:$($Context.taskId)" }
    if ($Context.chatId) { $references += "chat:$($Context.chatId)" }
    elseif ($Context.sessionId) { $references += "session:$($Context.sessionId)" }
    if ($references.Count -eq 0) {
        return @()
    }

    return @("- Created in: $Date · $($references -join ' · ')")
}

# The day the fact is recorded: the caller's, else this PC's today.
function Get-FactDate {
    param([Parameter(Mandatory)][object]$InputObject)

    if (-not [string]::IsNullOrWhiteSpace($InputObject.date)) {
        return ([string]$InputObject.date).Trim()
    }

    return Get-Date -Format 'yyyy-MM-dd'
}

function Test-FactDate {
    param([string]$Text)

    $parsed = [datetime]::MinValue

    return [datetime]::TryParseExact($Text.Trim(), 'yyyy-MM-dd', [cultureinfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$parsed)
}

function Get-FactShapeError {
    param([Parameter(Mandatory)][object]$InputObject)

    $errors = @()
    if ([string]$InputObject.checkedIn -match '[\r\n]') {
        $errors += 'checkedIn is one line.'
    }

    if (-not [string]::IsNullOrWhiteSpace($InputObject.checkedIn) -and [string]$InputObject.checkedIn -match '^\s*#') {
        $errors += 'checkedIn is no heading line (a line starting with #).'
    }

    if ([string]::IsNullOrWhiteSpace($InputObject.recheckAfter)) {
        $errors += 'recheckAfter is required: the day the fact is re-checked after, YYYY-MM-DD.'
    }
    elseif (-not (Test-FactDate -Text ([string]$InputObject.recheckAfter))) {
        $errors += 'recheckAfter is a date, YYYY-MM-DD.'
    }

    if (-not [string]::IsNullOrWhiteSpace($InputObject.date) -and -not (Test-FactDate -Text ([string]$InputObject.date))) {
        $errors += 'date is a date, YYYY-MM-DD.'
    }

    return $errors
}

# The register note of a project's first fact: the vault rules' frontmatter and a title, no records yet.
function New-FactRegisterFile {
    param([Parameter(Mandatory)][string]$Project, [Parameter(Mandatory)][string]$Date)

    return [pscustomobject]@{
        Lines   = @(
            '---', 'title: Facts', "project: $Project", 'type: facts', 'audience: [dev, agent]', 'status: current',
            "last_verified: $Date", "tags: [$Project, facts]", '---', '# Facts'
        )
        NewLine = "`n"
    }
}
