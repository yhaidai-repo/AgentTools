<#
.SYNOPSIS
    Runs DevHub: a small HTTP API on this machine through which PowerLoom's agents (in Docker) start,
    inspect and stop local stacks (Start-/Get-/Stop-LocalStack.ps1).

.DESCRIPTION
    Listens on 127.0.0.1 only; containers reach it as http://host.docker.internal:<port>.
    Every call except /health needs "Authorization: Bearer <token>", the dev-secrets value "dev-hub-token"
    (created on the first run; never printed).
    A stack stops when its time is up (ttlMinutes, default 60) and when DevHub stops (Ctrl+C).

    GET    /services                    runnable services
    POST   /stack {services, branch?, ttlMinutes?}   start (202); GET /stack until phase is ready or failed
    GET    /stack                       phase, services, start output
    GET    /stack/logs/{service}?lines=200&error=false
    DELETE /stack                       stop
    GET    /secrets/names               the dev-secrets value names (never the values)
    GET    /secrets/value?name=         one value, for PowerLoom's browser to type or fill in
    GET    /secrets/redaction           the values PowerLoom's browser hides in what it answers
    GET    /repos/branch?repo=&branch=  a branch of a repo's checkout on this PC (map.json repos) and its commit

.EXAMPLE
    ./Start-DevHub.ps1
#>
[CmdletBinding()]
param(
    [int] $Port = 47811
)

$ErrorActionPreference = "Stop"

. "$PSScriptRoot/DevSecrets.Common.ps1"

$TokenValue = "dev-hub-token"
$TokenBytes = 32

function New-Token() {
    return [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes($TokenBytes)).ToLowerInvariant()
}

function Add-TokenValue([string] $ValuesPath) {
    $values = Read-JsonFile $ValuesPath
    $values[$TokenValue] = New-Token
    $sorted = [ordered]@{}

    $values.Keys | Sort-Object | ForEach-Object { $sorted[$_] = $values[$_] }
    $sorted | ConvertTo-Json | Set-Content -LiteralPath $ValuesPath -Encoding utf8NoBOM
    Write-Host "Created the dev-secrets value '$TokenValue' (give it to PowerLoom; not printed here)."
}

function Get-HubToken() {
    $valuesPath = Join-Path $ValuesDir "values.dev.json"

    if (-not (Read-JsonFile $valuesPath).ContainsKey($TokenValue)) {
        Add-TokenValue $valuesPath
    }

    return (Read-JsonFile $valuesPath)[$TokenValue]
}

$env:DevHub__Token = Get-HubToken
$env:DevHub__ScriptsDir = $PSScriptRoot
$env:DevHub__ProjectDir = Get-StoreDir
# The scripts DevHub runs inherit this: they must read the project DevHub reads, not resolve it again.
$env:DEV_SECRETS_STORE_DIR = $env:DevHub__ProjectDir
$env:DevHub__ValuesDir = $ValuesDir
$env:ASPNETCORE_URLS = "http://127.0.0.1:$Port"

Write-Host "DevHub on http://127.0.0.1:$Port (containers: http://host.docker.internal:$Port). Ctrl+C stops it and its stack."
$project = Join-Path $PSScriptRoot "DevHub/DevHub.csproj"

dotnet build $project -c Release --nologo -v quiet
if ($LASTEXITCODE -ne 0) { throw "DevHub build failed" }

dotnet run --project $project -c Release --no-build
