# One value of PowerLoom's .env ($EnvFile, set by the script that loads this file); empty when the key isn't there.
function Read-EnvValue([string]$key) {
    # A string even when no line matches: -replace on nothing gives an empty array, which has no Trim.
    $line = [string](Get-Content $EnvFile | Where-Object { $_ -match "^$key=" } | Select-Object -First 1)

    return (($line -replace "^$key=", "") -replace "\s+#.*$", "").Trim()
}

function New-Secret {
    return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
}

# Gives $key a generated value in .env when it has none (an .env from before the key existed); true when it did, since
# the containers read it only when they are next recreated.
function Add-EnvSecret([string]$key) {
    if (Read-EnvValue $key) {
        return $false
    }

    Write-EnvSecret $key

    return $true
}

# A new generated value for $key in place of the old one (rotating a key), on the key's own line and with the file's own
# line endings; never printed. The file is written beside .env and moved over it, so compose never reads half of it.
function Write-EnvSecret([string]$key) {
    $text = Get-Content -Raw $EnvFile
    $line = "$key=$(New-Secret)"
    $temporary = "$EnvFile.$PID.tmp"

    if ($text -match "(?m)^$key=") {
        $text = [regex]::Replace($text, "(?m)^$key=[^\r\n]*", $line)
    }
    else {
        $text = Add-EnvLine $text $line
    }

    Set-Content -LiteralPath $temporary -Value $text -NoNewline
    Move-Item -LiteralPath $temporary -Destination $EnvFile -Force
}

function Add-EnvLine([string]$Text, [string]$Line) {
    $newline = if ($Text.Contains("`r`n")) { "`r`n" } else { "`n" }
    $separator = if ($Text -eq "" -or $Text.EndsWith("`n")) { "" } else { $newline }

    return "$Text$separator$Line$newline"
}
