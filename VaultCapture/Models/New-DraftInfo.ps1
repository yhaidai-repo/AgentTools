function New-DraftInfo {
    param(
        [Parameter(Mandatory)][string]$Name,
        [string]$Title,
        [string]$Project,
        [string]$Captured,
        [string]$CaptureId,
        [string]$Source,
        [string]$Target,
        [Parameter(Mandatory)][string]$Path,
        [bool]$Preferred
    )

    return [pscustomobject][ordered]@{
        name      = $Name
        title     = $Title
        project   = $Project
        captured  = $Captured
        captureId = $CaptureId
        source    = $Source
        target    = $Target
        path      = $Path
        preferred = $Preferred
    }
}
