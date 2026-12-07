# Older vaults' AGENTS.md repeats what POWERLOOM.md "Vault notes PowerLoom reads" now owns. A block is replaced by the
# current template's pointer only while its text is still exactly the old template's (vault-agents-old-blocks.json), so
# nothing the user wrote is touched. Needs VaultHostSetup.Common.ps1.

function Update-VaultAgentsFile([string]$VaultRoot) {
    $file = Join-Path $VaultRoot 'AGENTS.md'

    if (-not (Test-Path -LiteralPath $file)) {
        return
    }

    # The pointers would lead nowhere in a vault PowerLoom hasn't refreshed yet.
    if (-not (Test-VaultNotesSection $VaultRoot)) {
        Write-SetupLog "$file kept: POWERLOOM.md there has no `"Vault notes PowerLoom reads`" section yet."

        return
    }

    Remove-RepeatedBlocks $file $VaultRoot
}

function Test-VaultNotesSection([string]$VaultRoot) {
    $rules = Join-Path $VaultRoot 'POWERLOOM.md'

    return (Test-Path -LiteralPath $rules) -and (Select-String -LiteralPath $rules -SimpleMatch '## Vault notes PowerLoom reads' -Quiet)
}

function Remove-RepeatedBlocks([string]$File, [string]$VaultRoot) {
    $bytes = [IO.File]::ReadAllBytes($File)
    $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
    $skipped = $hasBom ? 3 : 0
    $text = [Text.Encoding]::UTF8.GetString($bytes, $skipped, $bytes.Length - $skipped)
    # Each line keeps its own ending, so the lines that stay are written back unchanged.
    $lines = [Collections.Generic.List[string]]@([regex]::Matches($text, '[^\n]*\n|[^\n]+$') | ForEach-Object { $_.Value })
    $units = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'vault-agents-old-blocks.json') -Raw | ConvertFrom-Json
    $removed = @($units | Where-Object { Edit-AgentsUnit $lines $_ } | ForEach-Object { $_.name })
    $kept = @($units | Where-Object { $_.name -notin $removed -and (Test-EditedUnit $lines $_) } | ForEach-Object { $_.name })

    if ($kept.Count -gt 0) {
        Write-SetupLog "$File keeps $($kept -join ', '): the text differs from the old template's."
    }

    if ($removed.Count -eq 0) {
        return
    }

    $backup = Join-Path $VaultRoot '.powerloom-backup' "AGENTS-$(Get-Date -Format 'yyyyMMdd-HHmmss').md"

    Backup-SetupFile $File $backup
    Write-SetupFile $File ($lines -join '') $hasBom
    Write-SetupChange "removed from $File what POWERLOOM.md owns: $($removed -join ', ') (the file before: $backup)"
}

# A unit's parts belong together (a block and the line pointing at it): all of them are replaced, or none.
function Edit-AgentsUnit([Collections.Generic.List[string]]$Lines, [object]$Unit) {
    $found = @($Unit.parts | ForEach-Object { Find-Part $Lines $_ })

    if ($found.Count -ne @($Unit.parts).Count) {
        return $false
    }

    # From the bottom up, so the positions above stay valid.
    $found | Sort-Object Start -Descending | ForEach-Object { Set-Part $Lines $_ }

    return $true
}

# Where one of the part's old texts stands, line for line; nothing when none does.
function Find-Part([Collections.Generic.List[string]]$Lines, [object]$Part) {
    $plain = Get-PlainLines $Lines

    foreach ($old in $Part.old) {
        $start = Find-Sequence $plain @($old)

        if ($start -ge 0) {
            return [pscustomobject]@{ Start = $start; Count = @($old).Count; New = @($Part.new) }
        }
    }
}

function Get-PlainLines([Collections.Generic.List[string]]$Lines) {
    return @($Lines | ForEach-Object { $_.TrimEnd("`r", "`n") })
}

function Find-Sequence([string[]]$Lines, [string[]]$Sequence) {
    $wanted = $Sequence -join "`n"
    $last = $Lines.Count - $Sequence.Count
    $start = 0

    while ($start -le $last) {
        if (($Lines[$start..($start + $Sequence.Count - 1)] -join "`n") -ceq $wanted) {
            return $start
        }

        $start++
    }

    return -1
}

function Set-Part([Collections.Generic.List[string]]$Lines, [object]$Found) {
    $ending = $Lines[$Found.Start].EndsWith("`r`n") ? "`r`n" : "`n"

    $Lines.RemoveRange($Found.Start, $Found.Count)

    if ($Found.New.Count -gt 0) {
        $Lines.InsertRange($Found.Start, [string[]]@($Found.New | ForEach-Object { "$_$ending" }))
    }
}

# The block is there but isn't the old template's, nor already the new pointer.
function Test-EditedUnit([Collections.Generic.List[string]]$Lines, [object]$Unit) {
    return @($Unit.parts | Where-Object { Test-EditedPart $Lines $_ }).Count -gt 0
}

function Test-EditedPart([Collections.Generic.List[string]]$Lines, [object]$Part) {
    $marked = @(Get-PlainLines $Lines | Where-Object { $_.StartsWith($Part.marker) })

    return @($marked | Where-Object { $_ -cnotin @($Part.new) }).Count -gt 0
}
