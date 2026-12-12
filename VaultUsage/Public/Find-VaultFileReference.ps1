function Find-VaultFileReference {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string]$Text,
        [string]$Cwd,
        [object]$Config,
        [string]$ConfigPath
    )

    $usageConfig = if ($Config) { $Config } else { Get-VaultUsageConfig -ConfigPath $ConfigPath }
    $scanText = Get-ScannedText -Text $Text -Config $usageConfig
    $basePaths = @(Get-ChangeDirectoryTarget -Text $scanText -Cwd $Cwd) + @(Get-AbsoluteBasePath -BasePath $Cwd)

    return @(Get-PathToken -Text $scanText -Extensions $usageConfig.extensions -TokenLimit (Get-ScanLimit -Config $usageConfig -Name tokenLimit) |
        ForEach-Object { Resolve-ReferencedNote -Token $_ -BasePaths $basePaths -Config $usageConfig } |
        Where-Object { $_ } |
        Sort-Object -Unique)
}

function Get-ScannedText {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string]$Text,
        [Parameter(Mandatory)][object]$Config
    )

    $limit = Get-ScanLimit -Config $Config -Name scanLimitChars

    return $Text.Substring(0, [Math]::Min($Text.Length, $limit))
}

function Get-PathToken {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string]$Text,
        [Parameter(Mandatory)][string[]]$Extensions,
        [Parameter(Mandatory)][int]$TokenLimit
    )

    $extensionPattern = ($Extensions | ForEach-Object { [regex]::Escape($_.TrimStart('.')) }) -join '|'
    $pattern = "[^\s""'``;|&<>(){}=,]+\.(?:$extensionPattern)(?![\w])"

    return [regex]::Matches($Text, $pattern) | ForEach-Object { $_.Value } | Select-Object -Unique -First $TokenLimit
}

# Agents usually run "cd <folder>; cat <note>", so relative note paths are resolved against the cd targets first.
function Get-ChangeDirectoryTarget {
    param(
        [Parameter(Mandatory)][AllowEmptyString()][string]$Text,
        [string]$Cwd
    )

    $pattern = '(?:^|[;&|\s(])(?:cd|pushd|Set-Location|sl|git\s+-C)\s+(?:/d\s+|-(?:Literal)?Path\s+)?(?<dir>"[^"]+"|''[^'']+''|[^\s;&|)]+)'

    return [regex]::Matches($Text, $pattern, 'IgnoreCase') |
        ForEach-Object { ConvertTo-NativePath -Path $_.Groups['dir'].Value.Trim('"', "'") -BasePath $Cwd }
}

function Resolve-ReferencedNote {
    param(
        [Parameter(Mandatory)][string]$Token,
        [Parameter(Mandatory)][string[]]$BasePaths,
        [Parameter(Mandatory)][object]$Config
    )

    return $BasePaths |
        ForEach-Object { Resolve-VaultFile -Path $Token -BasePath $_ -Config $Config } |
        Where-Object { $_ -and (Test-Path -LiteralPath $_.FullPath -PathType Leaf) } |
        Select-Object -First 1 |
        ForEach-Object { $_.FullPath }
}
