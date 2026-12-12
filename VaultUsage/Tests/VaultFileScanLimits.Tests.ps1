BeforeAll {
    $modulePath = Join-Path $PSScriptRoot '..' 'VaultUsage.psd1'

    Import-Module $modulePath -Force

    function New-LimitVault {
        $vaultRoot = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        New-Item -ItemType Directory -Path (Join-Path $vaultRoot '.obsidian') -Force | Out-Null

        return $vaultRoot
    }

    function New-LimitConfig {
        param(
            [Parameter(Mandatory)][string]$VaultRoot,
            [int]$ScanLimitChars,
            [int]$TokenLimit
        )

        return [pscustomobject]@{
            vaults           = @([IO.Path]::GetFullPath($VaultRoot))
            extensions       = @('.md')
            excludeFolders   = @('.obsidian', '.usage')
            scanLimitChars   = $ScanLimitChars
            tokenLimit       = $TokenLimit
        }
    }
}

Describe 'Get-ScanLimit' {
    It 'returns the configured value' {
        InModuleScope VaultUsage {
            $config = [pscustomobject]@{ tokenLimit = 7 }

            Get-ScanLimit -Config $config -Name tokenLimit | Should -Be 7
        }
    }

    It 'returns the default when the config has no value' {
        InModuleScope VaultUsage {
            Get-ScanLimit -Config ([pscustomobject]@{}) -Name tokenLimit | Should -Be 200
            Get-ScanLimit -Config ([pscustomobject]@{}) -Name scanLimitChars | Should -Be 65536
        }
    }
}

Describe 'Find-VaultFileReference scan limits' {
    BeforeEach {
        $vaultRoot = New-LimitVault
        1..5 | ForEach-Object { 'x' | Set-Content (Join-Path $vaultRoot "note$_.md") }
        $notePaths = @(1..5 | ForEach-Object { Join-Path $vaultRoot "note$_.md" })
    }

    It 'resolves no more unique tokens than tokenLimit' {
        $config = New-LimitConfig -VaultRoot $vaultRoot -ScanLimitChars 100000 -TokenLimit 2

        $paths = @(Find-VaultFileReference -Text ($notePaths -join ' ') -Config $config)

        $paths.Count | Should -Be 2
    }

    It 'resolves a repeated token once' {
        $config = New-LimitConfig -VaultRoot $vaultRoot -ScanLimitChars 100000 -TokenLimit 1

        $paths = @(Find-VaultFileReference -Text (@($notePaths[0], $notePaths[0], $notePaths[0]) -join ' ') -Config $config)

        $paths.Count | Should -Be 1
    }

    It 'reads only the first scanLimitChars characters' {
        $config = New-LimitConfig -VaultRoot $vaultRoot -ScanLimitChars 50 -TokenLimit 200
        $text = ('a' * 60) + ' ' + $notePaths[0]

        $paths = @(Find-VaultFileReference -Text $text -Config $config)

        $paths.Count | Should -Be 0
    }

    It 'finds a note inside the scanned part' {
        $config = New-LimitConfig -VaultRoot $vaultRoot -ScanLimitChars 500 -TokenLimit 200
        $text = $notePaths[0] + ' ' + ('a' * 60)

        $paths = @(Find-VaultFileReference -Text $text -Config $config)

        $paths.Count | Should -Be 1
    }
}
