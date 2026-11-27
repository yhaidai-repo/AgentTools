# What running DevHub on this PC needs, shared by Start-DevHub.ps1 and PowerLoom's installer (dot-sourced): its port,
# its build, its token, its log and a new dev-secrets store.

. (Join-Path $PSScriptRoot "DevSecrets.Common.ps1")
. (Join-Path $PSScriptRoot "DevHub.Running.ps1")

$DevHubDefaultPort = 47811
$DevHubTokenValue = "dev-hub-token"
$DevHubTokenBytes = 32
$DevHubProject = Join-Path $PSScriptRoot "DevHub/DevHub.csproj"
$DevHubStartAttempts = 4
$DevHubRestartPauseSeconds = 60

function Build-DevHub() {
    dotnet build $DevHubProject -c Release --nologo -v quiet

    if ($LASTEXITCODE -ne 0) {
        throw "DevHub build failed"
    }
}

# A store holds at least the dev values: DevHub doesn't start without them.
function Test-DevSecretsStore([string] $Store) {
    return Test-Path -LiteralPath (Join-Path $Store "values.dev.json") -PathType Leaf
}

# An existing store is used as is; a new one is closed to other users and gets empty values files and an empty projects
# folder.
function Initialize-DevSecretsStore([string] $Store) {
    if (Test-DevSecretsStore $Store) {
        return
    }

    New-Item -ItemType Directory -Force -Path $Store | Out-Null
    # Before the files, which inherit it.
    Protect-NewStore $Store
    New-Item -ItemType Directory -Force -Path (Join-Path $Store "projects") | Out-Null
    New-ValuesFile (Join-Path $Store "values.local.json") ([ordered]@{ '$extends' = "dev" })
    New-ValuesFile (Join-Path $Store "values.dev.json") ([ordered]@{})
    Write-Host "Created an empty dev-secrets store in $Store."
}

# A folder that already holds something keeps its access: closing it could lock others out of files that aren't secrets.
function Protect-NewStore([string] $Store) {
    if (Get-ChildItem -LiteralPath $Store -Force | Select-Object -First 1) {
        Write-Warning "$Store already holds files, so its access is unchanged: make sure only you can read it."

        return
    }

    Set-StoreAccess $Store
}

# icacls arguments: nothing inherited, full control for this user, SYSTEM and Administrators only. A folder on a data
# drive otherwise lets every local user read it. SIDs, since the group names are translated on some Windows.
function Get-StoreAccessArguments([string] $Store, [string] $UserSid) {
    $grants = @($UserSid, "S-1-5-18", "S-1-5-32-544") | ForEach-Object { "*$($_):(OI)(CI)F" }

    return @([IO.Path]::GetFullPath($Store), "/inheritance:r", "/grant:r") + $grants
}

function Set-StoreAccess([string] $Store) {
    $arguments = Get-StoreAccessArguments $Store ([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)

    icacls @arguments | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Could not restrict the access to ${Store}: icacls failed."
    }
}

# In a folder of its own under the stack folder: logs can hold secrets, and the stale artefact cleanup leaves it alone.
function Get-DevHubLogPath([string] $StackFolder) {
    return Join-Path $StackFolder "service" "devhub.log"
}

# One earlier log is kept.
function Reset-DevHubLog([string] $Path) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null

    if (Test-Path -LiteralPath $Path) {
        Move-Item -LiteralPath $Path -Destination ($Path -replace '\.log$', '.previous.log') -Force
    }
}

# One start with everything it writes, a failure too, in the log; the exit code is the result.
function Invoke-LoggedStart([string] $Script, [hashtable] $Arguments, [string] $LogFile) {
    try {
        & $Script @Arguments *>> $LogFile

        return $LASTEXITCODE
    }
    catch {
        $_ | Out-String | Add-Content -LiteralPath $LogFile

        return 1
    }
}

# The task's window-less console (conhost --headless) reports success whatever happens, so the Task Scheduler can't tell
# that DevHub failed: it is started again here, a limited number of times.
function Invoke-WithRestarts([scriptblock] $Start, [int] $Attempts, [int] $PauseSeconds) {
    $attempt = 0

    do {
        Start-Sleep -Seconds ($attempt -eq 0 ? 0 : $PauseSeconds)
        $attempt++
        $exitCode = & $Start
    } while ($exitCode -ne 0 -and $attempt -lt $Attempts)

    return $exitCode
}

function New-ValuesFile([string] $Path, [System.Collections.IDictionary] $Values) {
    if (Test-Path -LiteralPath $Path) {
        return
    }

    Write-ValuesFile $Path $Values
}

function Write-ValuesFile([string] $Path, [System.Collections.IDictionary] $Values) {
    $Values | ConvertTo-Json | Set-Content -LiteralPath $Path -Encoding utf8NoBOM
}

function New-HubToken() {
    return [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes($DevHubTokenBytes)).ToLowerInvariant()
}

function Add-HubTokenValue([string] $ValuesPath) {
    $values = Read-JsonFile $ValuesPath
    $values[$DevHubTokenValue] = New-HubToken
    $sorted = [ordered]@{}

    $values.Keys | Sort-Object | ForEach-Object { $sorted[$_] = $values[$_] }
    Write-ValuesFile $ValuesPath $sorted
    Write-Host "Created the dev-secrets value '$DevHubTokenValue' (not printed)."
}

# The store's DevHub token; created on first use.
function Get-HubToken([string] $Store) {
    $valuesPath = Join-Path $Store "values.dev.json"

    if (-not (Read-JsonFile $valuesPath).ContainsKey($DevHubTokenValue)) {
        Add-HubTokenValue $valuesPath
    }

    return (Read-JsonFile $valuesPath)[$DevHubTokenValue]
}
