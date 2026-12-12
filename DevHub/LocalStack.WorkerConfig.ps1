# Per-stack worker configuration of a background host (dot-sourced): which Coravel workers run and how fast.
#
# The host adds workerConfigs.json + workerConfigs.<Environment>.json after the default configuration sources, so
# they beat environment variables and user secrets; the only way to change a worker per stack is that file. It is
# written into the build output after the build (the project's copy rule is Always, so the next build restores the
# source) and restored to its prior contents when the stack stops. Without a request every worker is off: a local host on a shared
# database would otherwise send the emails, reports and FTP downloads dev's host is meant to send.

$WorkerConfigsFile = "workerConfigs.json"
$WorkerConfigsSection = "WorkerConfigs"
$EnvironmentVariables = @("DOTNET_ENVIRONMENT", "ASPNETCORE_ENVIRONMENT")

function Get-BuildOutputDir([string] $ProjectPath) {
    $outDir = (dotnet msbuild $ProjectPath -getProperty:OutDir -nologo 2>&1 | Select-Object -Last 1).Trim()

    if ($LASTEXITCODE -ne 0 -or -not $outDir) {
        throw "Could not read the build output folder of $ProjectPath"
    }

    return Join-Path (Split-Path $ProjectPath) $outDir
}

function Get-LaunchProfileEnvironment([string] $ProjectPath, [string] $LaunchProfile) {
    $settings = Get-Content -Raw (Join-Path (Split-Path $ProjectPath) "Properties/launchSettings.json") | ConvertFrom-Json -AsHashtable
    $variables = $settings.profiles[$LaunchProfile].environmentVariables ?? @{}
    $environment = $EnvironmentVariables | ForEach-Object { $variables[$_] } | Where-Object { $_ } | Select-Object -First 1

    if (-not $environment) {
        throw "Launch profile $LaunchProfile of $ProjectPath names no environment; the worker configuration needs one."
    }

    return $environment
}

function Read-WorkerDefaults([string] $OutputDir) {
    $source = Get-Content -Raw (Join-Path $OutputDir $WorkerConfigsFile) | ConvertFrom-Json -AsHashtable

    return $source[$WorkerConfigsSection]
}

function Assert-KnownWorkers([hashtable] $Defaults, [hashtable] $Workers) {
    $unknown = @($Workers.Keys | Where-Object { -not $Defaults.ContainsKey($_) })

    if ($unknown.Count -gt 0) {
        throw "Unknown worker(s): $($unknown -join ', '). $WorkerConfigsFile names: $(($Defaults.Keys | Sort-Object) -join ', ')"
    }
}

# Every worker off, the requested ones on with their defaults under the requested fields (RunAtStart, Cron, …).
function Merge-WorkerConfigs([hashtable] $Defaults, [hashtable] $Workers) {
    $merged = [ordered]@{}

    foreach ($name in ($Defaults.Keys | Sort-Object)) {
        $entry = [ordered]@{}
        $Defaults[$name].GetEnumerator() | ForEach-Object { $entry[$_.Key] = $_.Value }
        $entry["Enabled"] = $Workers.ContainsKey($name)
        ($Workers[$name] ?? @{}).GetEnumerator() | ForEach-Object { $entry[$_.Key] = $_.Value }
        $merged[$name] = $entry
    }

    return $merged
}

# Prepare every service before publishing any override. Keep the original bytes for stop/rollback.
function Prepare-WorkerConfigs([string] $ProjectPath, [string] $LaunchProfile, [hashtable] $Workers) {
    $outputDir = Get-BuildOutputDir $ProjectPath
    $environment = Get-LaunchProfileEnvironment $ProjectPath $LaunchProfile
    $defaults = Read-WorkerDefaults $outputDir

    Assert-KnownWorkers $defaults $Workers

    $path = Join-Path $outputDir "workerConfigs.$environment.json"
    $document = [ordered]@{ $WorkerConfigsSection = (Merge-WorkerConfigs $defaults $Workers) }

    $existed = Test-Path -LiteralPath $path
    return @{
        file = $path; workers = @($Workers.Keys | Sort-Object)
        outputDir = $outputDir; environmentName = $environment; environment = Get-HostEnvironment $outputDir $environment
        content = $document | ConvertTo-Json -Depth 4
        existed = $existed; previous = if ($existed) { [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) } else { $null }
        published = $false
    }
}

function Set-Owner([hashtable] $Prepared, [string] $StackDirectory, [string] $Resource) {
    $Prepared.stackDir = $StackDirectory
    $Prepared.resource = $Resource
    $Prepared.claim = Get-ClaimPath $Prepared.file
}

function Get-StateFilePath([string] $StackDirectory, [string] $Resource) {
    return Join-Path $StackDirectory "worker-config-$Resource.json"
}

function Get-ClaimPath([string] $OverridePath) {
    return "$OverridePath.claim"
}

function Format-FolderName([string] $Folder) {
    return [IO.Path]::GetFullPath($Folder).TrimEnd('\', '/')
}

function Test-IsOwner([hashtable] $Claim, [hashtable] $Prepared) {
    return (Format-FolderName $Claim.stackDir) -ieq (Format-FolderName $Prepared.stackDir) -and $Claim.resource -eq $Prepared.resource
}

# The restore of one stack puts back the file another stack of the same build output wrote: one stack at a time.
# A claim whose stack kept no restore state was left by a restore that did not get to remove it.
function Assert-OutputFree([hashtable] $Prepared) {
    if (-not (Test-Path -LiteralPath $Prepared.claim)) {
        return
    }

    $claim = Get-Content -Raw -LiteralPath $Prepared.claim | ConvertFrom-Json -AsHashtable

    if (Test-IsOwner $claim $Prepared) {
        return
    }

    if (-not (Test-Path -LiteralPath (Get-StateFilePath $claim.stackDir $claim.resource))) {
        Remove-Item -LiteralPath $Prepared.claim -Force

        return
    }

    throw "The build output $($Prepared.outputDir) is in use by service $($claim.resource) of the stack kept in $($claim.stackDir): stop that stack first, or run hooks/Restore-WorkerConfig.ps1 -Resource $($claim.resource) with LOCAL_STACK_DIR set to that folder."
}

# A start that finds the state of its own earlier run (the stack ended without its restore hook) keeps that state's
# original file: the file on disk is already this stack's override.
function Use-EarlierOriginal([hashtable] $Prepared, [hashtable] $Earlier) {
    if (-not $Earlier -or -not $Earlier.published -or $Earlier.file -ne $Prepared.file) {
        return
    }

    $Prepared.existed = $Earlier.existed
    $Prepared.previous = $Earlier.previous
}

function Write-Claim([hashtable] $Prepared) {
    @{ stackDir = $Prepared.stackDir; resource = $Prepared.resource } | ConvertTo-Json | Set-Content -LiteralPath $Prepared.claim -Encoding utf8NoBOM
}

function Remove-OwnClaim([hashtable] $Prepared) {
    if (-not $Prepared.claim -or -not (Test-Path -LiteralPath $Prepared.claim)) {
        return
    }

    $claim = Get-Content -Raw -LiteralPath $Prepared.claim | ConvertFrom-Json -AsHashtable

    if (Test-IsOwner $claim $Prepared) {
        Remove-Item -LiteralPath $Prepared.claim -Force
    }
}

function Publish-WorkerConfigs([hashtable] $Prepared) {
    # Set before writing: even a partially failed write must be restored.
    $Prepared.published = $true
    Set-Content -LiteralPath $Prepared.file -Value $Prepared.content -Encoding utf8
}

function Restore-WorkerConfigs([hashtable] $Prepared) {
    if ($Prepared.published) {
        Restore-OverrideFile $Prepared
        $Prepared.published = $false
    }

    Remove-OwnClaim $Prepared
}

function Restore-OverrideFile([hashtable] $Prepared) {
    if ($Prepared.existed) {
        [IO.File]::WriteAllBytes($Prepared.file, [Convert]::FromBase64String($Prepared.previous))

        return
    }

    if (Test-Path -LiteralPath $Prepared.file) {
        Remove-Item -LiteralPath $Prepared.file -Force -ErrorAction Stop
    }
}

# The host reads its workerConfigs files from the content root, which is the working directory of `dotnet run`: the
# project's source folder. Pointing it at the build output makes the host read the file written there. The environment
# name is set as well: the host reads the file named after it, and the launch profile's name must win on every start path.
function Get-HostEnvironment([string] $OutputDir, [string] $EnvironmentName) {
    return @{ DOTNET_CONTENTROOT = $OutputDir; DOTNET_ENVIRONMENT = $EnvironmentName; ASPNETCORE_ENVIRONMENT = $EnvironmentName }
}
