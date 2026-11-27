# Shared by the DevSecrets scripts (dot-sourced). No secrets, no state.

# Secret values stay outside any git repo, in the store folder configuration names: DEV_SECRETS_VALUES_DIR (PowerLoom's
# installer sets it), else DEVHUB_VALUES_DIR, which DevHub.AppHost gives its hooks. No default: a guessed folder could be
# the wrong store. $null while neither is set; scripts that need the store ask through Get-ValuesDir or Get-StackDir.
$ValuesDir = if ($env:DEV_SECRETS_VALUES_DIR) { $env:DEV_SECRETS_VALUES_DIR } else { $env:DEVHUB_VALUES_DIR }
$PropsPath = "D:/Projects/Directory.Build.props"
# Local stack state, logs and generated files (they hold secrets): next to the values, outside git; override with LOCAL_STACK_DIR.
# Not under %LOCALAPPDATA%: Docker Desktop showed a stale, empty view of a folder created there and mounted right away.
$StackDir = if ($env:LOCAL_STACK_DIR) { $env:LOCAL_STACK_DIR } elseif ($ValuesDir) { Join-Path $ValuesDir "stack" }

# The project's manifest.json and map.json (Read-Manifest, Read-Store, Read-Services).
. "$PSScriptRoot/DevSecrets.Manifest.ps1"

function Assert-ValuesDir() {
    if (-not $ValuesDir) {
        throw "No dev-secrets store configured: set DEV_SECRETS_VALUES_DIR to your store folder (PowerLoom's installer does it)."
    }
}

function Get-ValuesDir() {
    Assert-ValuesDir

    return $ValuesDir
}

function Get-StackDir() {
    if (-not $StackDir) {
        Assert-ValuesDir
    }

    return $StackDir
}

function Read-JsonFile([string] $Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "File not found: $Path"
    }

    return Get-Content -Raw -LiteralPath $Path | ConvertFrom-Json -AsHashtable
}

function Get-ServiceNames([string[]] $Names) {
    return @($Names | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ })
}

function Assert-KnownServices([hashtable] $Catalog, [string[]] $Names) {
    # foreach, not a pipeline: an empty list arrives as $null, which a pipeline would pass through as one item.
    $unknown = @(foreach ($name in $Names) { if (-not $Catalog.ContainsKey($name)) { $name } })

    if ($unknown.Count -gt 0) {
        throw "Unknown service(s): $($unknown -join ', '). Known: $(($Catalog.Keys | Sort-Object) -join ', ')"
    }
}

function Resolve-ProjectPath([hashtable] $Roots, [string] $ProjectKey) {
    $repoName, $relative = $ProjectKey -split '/', 2

    return Join-Path $Roots[$repoName] $relative
}
