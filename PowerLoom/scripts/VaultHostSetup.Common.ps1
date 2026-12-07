# What every part of Apply-VaultHostSetup.ps1 shares: the log lines, which the update's log keeps, and file writes that
# honour -WhatIf.

function Write-SetupLog([string]$Message) {
    Write-Host "Vault setup: $Message"
}

# "added ..." for a run, "would have added ..." for a dry run.
function Write-SetupChange([string]$Change) {
    Write-SetupLog ($WhatIfPreference ? "(dry run) would have $Change" : $Change)
}

# One part's failure is logged and the others still run: this setup never fails an update.
function Invoke-SetupPart([string]$Name, [scriptblock]$Part) {
    try {
        & $Part
    }
    catch {
        Write-SetupLog "$Name failed and was left as it is: $($_.Exception.Message)"
    }
}

# Through a temporary file, so an interrupted write never leaves half of a settings or rules file.
function Write-SetupFile([string]$Path, [string]$Text, [bool]$WithBom = $false) {
    if ($WhatIfPreference) {
        return
    }

    $temporary = "$Path.powerloom-new"

    [IO.File]::WriteAllText($temporary, $Text, [Text.UTF8Encoding]::new($WithBom))
    Move-Item -LiteralPath $temporary -Destination $Path -Force
}

function Backup-SetupFile([string]$Path, [string]$Backup) {
    if ($WhatIfPreference -or -not (Test-Path -LiteralPath $Path)) {
        return
    }

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Backup) | Out-Null
    Copy-Item -LiteralPath $Path -Destination $Backup -Force
}
