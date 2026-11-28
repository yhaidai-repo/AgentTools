# The skills an API image ships (/shipped-skills), taken from the checked-out commit in git, never from the skills folder:
# the Skills page saves its edits there (a writable mount), and an edit baked into the image would count as shipped text.
# docker-compose.yml reads the folder from SHIPPED_SKILLS_CONTEXT. Needs Deployment.Release.ps1.

$ShippedSkillsRoot = Split-Path -Parent $PSScriptRoot

# A SHIPPED_SKILLS_CONTEXT the caller had set is put back afterwards.
function Invoke-WithShippedSkills([scriptblock]$Action) {
    $folder = Export-ShippedSkills $ShippedSkillsRoot
    $callers = $env:SHIPPED_SKILLS_CONTEXT
    $env:SHIPPED_SKILLS_CONTEXT = $folder

    try {
        & $Action
    }
    finally {
        $env:SHIPPED_SKILLS_CONTEXT = $callers
        Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# A zip from the repository's top (run in a subfolder, git archive also limits itself to that subfolder), extracted by
# .NET, which keeps file names in any language as they are. The marker tells the API's ShippedSkillsRefresher that these
# skills come from git (SkillFiles.ShippedFromGitMarker). Nothing is left behind when a step fails.
function Export-ShippedSkills([string]$Root) {
    $folder = Join-Path ([IO.Path]::GetTempPath()) "powerloom-shipped-skills-$([guid]::NewGuid().ToString('N'))"

    try {
        Expand-ShippedSkills $Root $folder
    }
    catch {
        Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
        throw
    }

    return $folder
}

function Expand-ShippedSkills([string]$Root, [string]$Folder) {
    $zip = "$Folder.zip"
    $top = Invoke-GitIn $Root @("rev-parse", "--show-toplevel") | Select-Object -First 1
    $prefix = Invoke-GitIn $Root @("rev-parse", "--show-prefix") | Select-Object -First 1
    $commit = Invoke-GitIn $Root @("rev-parse", "HEAD") | Select-Object -First 1

    New-Item -ItemType Directory $Folder | Out-Null

    try {
        Invoke-GitIn $top @("archive", "--format=zip", "-o", $zip, "HEAD:$($prefix)skills") | Out-Null
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $Folder)
        Set-Content -LiteralPath (Join-Path $Folder ".shipped-from-git") -Value $commit
    }
    finally {
        Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
    }
}
