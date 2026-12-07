# A project's registers: <project>/<project>-open-questions.md (OQ), <project>/<project>-known-issues.md (KI) and
# <project>/<project>-facts.md (FACT). A project has no facts register until its first fact: Creatable.
$script:RegisterKinds = @{
    questions = @{ Suffix = 'open-questions'; Prefix = 'OQ'; Label = 'Question'; Creatable = $false }
    issues    = @{ Suffix = 'known-issues'; Prefix = 'KI'; Label = 'Issue'; Creatable = $false }
    facts     = @{ Suffix = 'facts'; Prefix = 'FACT'; Label = 'Fact'; Creatable = $true }
}

# Id prefixes the vault rules keep for their own records: no feature note takes them.
$script:ReservedPrefixes = @('KI', 'OQ', 'WWW', 'FACT', 'CASE', 'RV', 'GR')

# Where a new record goes: the project's register, or the feature note the input names with its own prefix.
function Resolve-RecordTarget {
    param(
        [Parameter(Mandatory)][object]$Vault,
        [Parameter(Mandatory)][object]$InputObject
    )

    if ($InputObject.note) {
        return Resolve-FeatureNoteFile -Vault $Vault -InputObject $InputObject
    }

    if ($InputObject.prefix) {
        return [pscustomobject]@{ Error = 'prefix goes with note: a project register numbers its own records.' }
    }

    return Resolve-RegisterFile -Vault $Vault -Project $InputObject.project -Kind $InputObject.kind
}

function Resolve-FeatureNoteFile {
    param(
        [Parameter(Mandatory)][object]$Vault,
        [Parameter(Mandatory)][object]$InputObject
    )

    $problem = Get-FeatureRecordError -InputObject $InputObject
    if ($problem) {
        return [pscustomobject]@{ Error = $problem }
    }

    $project = [string]$InputObject.project
    $path = Join-Path $Vault.Root ([string]$InputObject.note)
    try { Assert-VaultFilePath -Root $Vault.Root -Path $path -ScopeRoot (Join-Path $Vault.Root $project) }
    catch { return [pscustomobject]@{ Error = $_.Exception.Message } }
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        return [pscustomobject]@{ Error = "there is no note '$($InputObject.note)' in the vault." }
    }

    $label = $script:RegisterKinds[[string]$InputObject.kind].Label

    return [pscustomobject]@{ Path = $path; Root = $Vault.Root; Project = $project; Kind = $InputObject.kind; Exists = $true; Prefix = [string]$InputObject.prefix; Label = $label; FeatureNote = $true; Error = $null }
}

function Get-FeatureRecordError {
    param([Parameter(Mandatory)][object]$InputObject)

    $project = [string]$InputObject.project
    $note = [string]$InputObject.note
    if ($InputObject.kind -notin @('questions', 'issues')) {
        return 'a feature note takes questions and issues only.'
    }

    if ($project -in @('', '.', '..') -or $project -match '[\\/:\x00-\x1f]') {
        return 'project must be one vault folder name.'
    }

    if ([string]$InputObject.prefix -cnotmatch '\A[A-Z]{2,8}\z') {
        return 'a feature note needs its own prefix of 2-8 capital letters, e.g. FTQ.'
    }

    if ($InputObject.prefix -cin $script:ReservedPrefixes) {
        return "prefix '$($InputObject.prefix)' is reserved ($($script:ReservedPrefixes -join ', '))."
    }

    if (-not $note.StartsWith("$project/", [StringComparison]::Ordinal) -or -not $note.EndsWith('.md', [StringComparison]::OrdinalIgnoreCase)) {
        return "note is a .md note of the project, e.g. $project/orders/orders-questions.md."
    }

    $registers = @($script:RegisterKinds.Values | ForEach-Object { "$project/$project-$($_.Suffix).md" })
    if ($note -in $registers) {
        return 'note is a project register: send no note or prefix for it.'
    }

    return $null
}

# The records the next id follows: the register's own, or for a feature prefix every note of the project (ids are never reused).
function Get-NumberedRecordList {
    param(
        [Parameter(Mandatory)][object]$Register,
        [Parameter(Mandatory)][AllowEmptyString()][AllowEmptyCollection()][string[]]$Lines
    )

    if (-not $Register.FeatureNote) {
        return Get-RegisterRecordList -Lines $Lines -Prefix $Register.Prefix
    }

    $notes = Get-ChildItem -LiteralPath (Join-Path $Register.Root $Register.Project) -Filter '*.md' -File -Recurse
    $projectLines = @($notes | ForEach-Object { Get-Content -LiteralPath $_.FullName })

    return Get-RegisterRecordList -Lines $projectLines -Prefix $Register.Prefix
}

function Resolve-RegisterFile {
    param(
        [Parameter(Mandatory)][object]$Vault,
        [Parameter(Mandatory)][string]$Project,
        [Parameter(Mandatory)][string]$Kind
    )

    $kindInfo = $script:RegisterKinds[$Kind]
    if (-not $kindInfo) {
        return [pscustomobject]@{ Error = "kind '$Kind' is unknown. Use: $($script:RegisterKinds.Keys -join ', ')." }
    }

    if ($Project -in @('.', '..') -or $Project -match '[\\/:\x00-\x1f]') {
        return [pscustomobject]@{ Error = 'project must be one vault folder name.' }
    }
    $path = Join-Path $Vault.Root $Project "$Project-$($kindInfo.Suffix).md"
    try { Assert-VaultFilePath -Root $Vault.Root -Path $path -ScopeRoot (Join-Path $Vault.Root $Project) }
    catch { return [pscustomobject]@{ Error = $_.Exception.Message } }
    $exists = Test-Path -LiteralPath $path -PathType Leaf
    if (-not $exists -and -not ($kindInfo.Creatable -and (Test-Path -LiteralPath (Join-Path $Vault.Root $Project) -PathType Container))) {
        return [pscustomobject]@{ Error = "project '$Project' has no $($kindInfo.Suffix) register." }
    }

    return [pscustomobject]@{ Path = $path; Root = $Vault.Root; Project = $Project; Kind = $Kind; Exists = $exists; Prefix = $kindInfo.Prefix; Label = $kindInfo.Label; FeatureNote = $false; Error = $null }
}

# Records as the vault rules lay them out ("## [RESOLVED] OQ-001 Title" + "> **Status** · …"), and the older layout with
# the title as a bold line under a bare "## OQ-001" heading.
function Get-RegisterRecordList {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][AllowEmptyCollection()][string[]]$Lines,
        [Parameter(Mandatory)][string]$Prefix
    )

    $headingPattern = "^##\s+(?<resolved>\[RESOLVED\]\s+)?(?<id>$Prefix-\d+)\s*(?<title>.*)$"
    $headingIndexes = @(0..($Lines.Count - 1) | Where-Object { $Lines[$_] -match $headingPattern })

    return @($headingIndexes | ForEach-Object { ConvertTo-RegisterRecord -Lines $Lines -Index $_ -HeadingPattern $headingPattern })
}

function ConvertTo-RegisterRecord {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string[]]$Lines,
        [Parameter(Mandatory)][int]$Index,
        [Parameter(Mandatory)][string]$HeadingPattern
    )

    $null = $Lines[$Index] -match $HeadingPattern
    $heading = $Matches.Clone()
    $following = @($Lines | Select-Object -Skip ($Index + 1) -First 4)
    $title = Get-RecordTitle -HeadingTitle $heading.title -Following $following
    $metadata = $following | Where-Object { $_ -match '^>\s*\*\*[^*]+\*\*' } | Select-Object -First 1
    $status = if ($metadata) { ($metadata -replace '^>\s*\*\*([^*]+)\*\*.*$', '$1').Trim() } else { '' }

    return New-RegisterRecord -Id $heading.id -Title $title -Status $status -Resolved ([bool]$heading.resolved)
}

function Get-RecordTitle {
    param(
        [string]$HeadingTitle,
        [Parameter(Mandatory)][AllowEmptyString()][AllowEmptyCollection()][string[]]$Following
    )

    if ($HeadingTitle) {
        return $HeadingTitle.Trim()
    }

    $boldTitle = $Following | Where-Object { $_ -match '^\*\*[^*]+\*\*\s*$' } | Select-Object -First 1

    return ([string]$boldTitle -replace '^\*\*|\*\*\s*$', '').Trim()
}

function Get-NextRegisterId {
    param(
        [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Records,
        [Parameter(Mandatory)][string]$Prefix
    )

    $highest = ($Records | ForEach-Object { [int]($_.id -replace "^$Prefix-", '') } | Measure-Object -Maximum).Maximum
    $next = if ($highest) { $highest + 1 } else { 1 }

    return '{0}-{1:000}' -f $Prefix, $next
}
