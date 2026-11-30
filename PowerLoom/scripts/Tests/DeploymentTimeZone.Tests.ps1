BeforeAll {
    . (Join-Path $PSScriptRoot '..' 'Deployment.Apps.ps1')
    . (Join-Path $PSScriptRoot '..' 'Deployment.TimeZone.ps1')

    function New-EnvFile([string]$Text) {
        $path = Join-Path $TestDrive "$([guid]::NewGuid()).env"

        Set-Content -Path $path -Value $Text -NoNewline

        return $path
    }
}

Describe 'This PC''s time zone as an IANA id' {
    It 'turns the Windows name of the zone into its IANA id' -ForEach @(
        @{ Windows = 'SE Asia Standard Time'; Iana = 'Asia/Bangkok' }
        @{ Windows = 'Pacific Standard Time'; Iana = 'America/Los_Angeles' }
        @{ Windows = 'Singapore Standard Time'; Iana = 'Asia/Singapore' }
    ) {
        Get-HostIanaTimeZone $Windows | Should -Be $Iana
    }

    It 'takes an id that is IANA already as it is' -ForEach @(@{ Id = 'Asia/Bangkok' }, @{ Id = 'America/Argentina/Buenos_Aires' }, @{ Id = 'UTC' }) {
        Get-HostIanaTimeZone $Id | Should -Be $Id
    }

    It 'has none for a zone nobody can name' {
        Get-HostIanaTimeZone 'Nowhere Standard Time' | Should -BeNullOrEmpty
    }

    It 'reads the zone of this PC when none is given' {
        Get-HostIanaTimeZone | Should -Not -BeNullOrEmpty
    }
}

Describe 'POWERLOOM_TIME_ZONE in .env' {
    It 'is written when .env has no line for it' {
        $envFile = New-EnvFile "POSTGRES_USER=u`r`nWEB_PORT=3100`r`n"

        Initialize-HostTimeZone $envFile 'Asia/Bangkok' | Should -BeTrue

        Get-Content -Raw $envFile | Should -Be "POSTGRES_USER=u`r`nWEB_PORT=3100`r`nPOWERLOOM_TIME_ZONE=Asia/Bangkok`r`n"
    }

    It 'is written into the empty line the example has, in place' {
        $envFile = New-EnvFile "A=1`r`nPOWERLOOM_TIME_ZONE=`r`nB=2`r`n"

        Initialize-HostTimeZone $envFile 'Asia/Bangkok' | Should -BeTrue

        Get-Content -Raw $envFile | Should -Be "A=1`r`nPOWERLOOM_TIME_ZONE=Asia/Bangkok`r`nB=2`r`n"
    }

    It 'keeps a value somebody set, even another zone than this PC''s' {
        $envFile = New-EnvFile "POWERLOOM_TIME_ZONE=Europe/Kyiv`nWEB_PORT=3100`n"

        Initialize-HostTimeZone $envFile 'Asia/Bangkok' | Should -BeFalse

        Get-Content -Raw $envFile | Should -Be "POWERLOOM_TIME_ZONE=Europe/Kyiv`nWEB_PORT=3100`n"
    }

    It 'is written from the zone of this PC when none is passed' {
        $envFile = New-EnvFile "WEB_PORT=3100`n"

        Initialize-HostTimeZone $envFile | Should -BeTrue

        (Get-Content -Raw $envFile) | Should -Match "(?m)^POWERLOOM_TIME_ZONE=\S+`n"
    }

    It 'is written once: a second run changes nothing' {
        $envFile = New-EnvFile "WEB_PORT=3100`n"

        Initialize-HostTimeZone $envFile 'Asia/Bangkok' | Out-Null
        $once = Get-Content -Raw $envFile

        Initialize-HostTimeZone $envFile 'Europe/Kyiv' | Should -BeFalse

        Get-Content -Raw $envFile | Should -Be $once
    }

    It 'leaves the file alone, with a warning, for a zone with no IANA id' {
        $envFile = New-EnvFile "WEB_PORT=3100`n"

        Mock Get-HostIanaTimeZone { return $null }
        Mock Write-Warning {}

        Initialize-HostTimeZone $envFile | Should -BeFalse

        Get-Content -Raw $envFile | Should -Be "WEB_PORT=3100`n"
        Should -Invoke Write-Warning -Times 1 -ParameterFilter { $Message -like '*no IANA name*' }
    }

    It 'is filled in by the install and by every deploy (so by the updater too)' -ForEach @(@{ Script = 'install.ps1' }, @{ Script = 'deploy-web.ps1' }) {
        Get-Content -Raw (Join-Path $PSScriptRoot '..' $Script) | Should -Match 'Initialize-HostTimeZone'
    }

    It 'does nothing without an env file' {
        Initialize-HostTimeZone (Join-Path $TestDrive 'missing.env') 'Asia/Bangkok' | Should -BeFalse
    }
}
