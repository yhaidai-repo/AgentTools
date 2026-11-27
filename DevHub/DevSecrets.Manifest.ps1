# Reads the project's manifest.json (dot-sourced by DevSecrets.Common.ps1).

$ManifestFile = "manifest.json"
$MapFile = "map.json"

# The folder of the project's manifest.json and map.json: DEV_SECRETS_STORE_DIR (a candidate copy), else
# <values>/projects/<DEV_SECRETS_PROJECT>, else the only project folder there.
function Get-StoreDir() {
    if ($env:DEV_SECRETS_STORE_DIR) {
        return $env:DEV_SECRETS_STORE_DIR
    }

    $projectsDir = Join-Path $ValuesDir "projects"

    if ($env:DEV_SECRETS_PROJECT) {
        return Join-Path $projectsDir $env:DEV_SECRETS_PROJECT
    }

    $folders = @(Get-ChildItem -LiteralPath $projectsDir -Directory -ErrorAction SilentlyContinue)

    if ($folders.Count -ne 1) {
        throw "Name the project: set DEV_SECRETS_PROJECT to a folder of $projectsDir ($($folders.Count) found)."
    }

    return $folders[0].FullName
}

function Read-Manifest() {
    return Read-JsonFile (Join-Path (Get-StoreDir) $ManifestFile)
}

function Read-Store() {
    return Read-JsonFile (Join-Path (Get-StoreDir) $MapFile)
}

# The manifest's resources by name, each with the projects of map.json whose settings it gets.
function Read-Services() {
    $manifest = Read-Manifest
    $catalog = @{}

    foreach ($resource in $manifest.resources.GetEnumerator()) {
        $catalog[$resource.Key] = @{ projects = ConvertTo-List $resource.Value.configProjects }
    }

    return $catalog
}

# @($null) is a list of one item: a missing field is an empty list.
function ConvertTo-List($Value) {
    return , @($Value | Where-Object { $_ })
}
