BeforeAll {
    Import-Module (Join-Path $PSScriptRoot '..' 'VaultCapture.psd1') -Force

    function New-FactVault {
        $vaultRoot = Join-Path $TestDrive ([guid]::NewGuid().Guid)
        $projectRoot = Join-Path $vaultRoot 'pos'

        New-Item -ItemType Directory -Path $projectRoot -Force | Out-Null
        @('---', 'project: pos', '---') | Set-Content (Join-Path $projectRoot 'pos-index.md')

        return $vaultRoot
    }

    # The caller always names the day the fact is re-checked after: this module has no default period.
    function New-Fact {
        param([string]$VaultName, [string]$Title = 'Orders are archived after 30 days', [hashtable]$Extra = @{})

        $fact = @{ vault = $VaultName; project = 'pos'; kind = 'facts'; title = $Title; recheckAfter = '2027-02-01' }
        foreach ($key in $Extra.Keys) { $fact[$key] = $Extra[$key] }

        return [pscustomobject]$fact
    }
}

Describe 'Fact records' {
    BeforeEach {
        $vaultRoot = New-FactVault
        $config = [pscustomobject]@{ vaults = @([IO.Path]::GetFullPath($vaultRoot)) }
        $vaultName = Split-Path -Leaf $vaultRoot
        $register = Join-Path $vaultRoot 'pos' 'pos-facts.md'
    }

    It 'creates the project register with the first fact' {
        $result = Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName -Extra @{ checkedIn = 'OrderArchiver.Run' }) -Config $config
        $content = Get-Content -LiteralPath $register
        $today = Get-Date -Format 'yyyy-MM-dd'

        $result.ok | Should -BeTrue
        $result.id | Should -Be 'FACT-001'
        $content | Should -Contain 'type: facts'
        $content | Should -Contain '## FACT-001 Orders are archived after 30 days'
        $content | Should -Contain "> **Current** · Created $today · Updated $today · Re-check after 2027-02-01"
        $content | Should -Contain '**Checked in**: OrderArchiver.Run'
    }

    It 'writes no Checked in line for a fact without a place' {
        (Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName) -Config $config).ok | Should -BeTrue

        (Get-Content -LiteralPath $register -Raw) | Should -Not -Match 'Checked in'
    }

    It 'takes both dates from the caller, the day it is recorded and the day it is re-checked after' {
        $result = Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName -Extra @{ date = '2026-11-14'; recheckAfter = '2027-02-12' }) -Config $config
        $content = Get-Content -LiteralPath $register

        $result.ok | Should -BeTrue
        $content | Should -Contain '> **Current** · Created 2026-11-14 · Updated 2026-11-14 · Re-check after 2027-02-12'
        $content | Should -Contain 'last_verified: 2026-11-14'
    }

    It 'has no default period: a fact without the re-check date is refused' {
        $fact = New-Fact -VaultName $vaultName
        $fact.PSObject.Properties.Remove('recheckAfter')

        $result = Add-VaultRegisterRecord -InputObject $fact -Config $config

        $result.ok | Should -BeFalse
        $result.errors | Should -Contain 'recheckAfter is required: the day the fact is re-checked after, YYYY-MM-DD.'
        Test-Path -LiteralPath $register | Should -BeFalse
    }

    It 'records supplied work context' {
        $context = [pscustomobject]@{ pbiId = 7; taskId = 'TT-7-001' }

        (Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName -Extra @{ context = $context }) -Config $config).ok | Should -BeTrue

        (Get-Content -LiteralPath $register -Raw) | Should -Match '- Created in: \d{4}-\d{2}-\d{2} · pbi:7 · task:TT-7-001'
    }

    It 'appends to an existing CRLF register without renumbering, and writes it without a byte order mark like every vault note' {
        $existing = "---`r`ntitle: Facts`r`n---`r`n# Facts`r`n`r`n## FACT-004 Old claim`r`n> **Retired** · Created 2026-01-01 · Updated 2026-02-01 · Re-check after 2026-04-01`r`n"
        [IO.File]::WriteAllText($register, $existing, [Text.UTF8Encoding]::new($true))

        $result = Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName) -Config $config
        $bytes = [IO.File]::ReadAllBytes($register)
        $text = [IO.File]::ReadAllText($register)

        $result.id | Should -Be 'FACT-005'
        $text | Should -Match '## FACT-004 Old claim'
        $text | Should -Match '## FACT-005 Orders are archived'
        ($text -split "`r`n").Count | Should -Be (($text -split "`n").Count)
        $bytes[0..2] | Should -Not -Be @(0xEF, 0xBB, 0xBF)
        [Text.Encoding]::UTF8.GetString($bytes, 0, 3) | Should -Be '---'
    }

    It 'rejects a claim over two lines, a place over two lines and a bad date' {
        $extra = @{ checkedIn = "a`nb"; recheckAfter = '2027-13-45'; date = 'yesterday' }
        $result = Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName -Title "Claim`n## FACT-999 Fake" -Extra $extra) -Config $config

        $result.ok | Should -BeFalse
        $result.errors | Should -Contain 'title is one line.'
        $result.errors | Should -Contain 'checkedIn is one line.'
        $result.errors | Should -Contain 'recheckAfter is a date, YYYY-MM-DD.'
        $result.errors | Should -Contain 'date is a date, YYYY-MM-DD.'
        Test-Path -LiteralPath $register | Should -BeFalse
    }

    It 'rejects a fact without a claim and a fact for a project without a folder' {
        (Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName -Title '') -Config $config).errors | Should -Contain 'title is required.'

        $unknown = New-Fact -VaultName $vaultName
        $unknown.project = 'nope'

        (Add-VaultRegisterRecord -InputObject $unknown -Config $config).errors | Should -Contain "project 'nope' has no facts register."
    }

    It 'reads an empty register before the first fact and the facts after' {
        $before = Get-VaultRegister -Vault $vaultName -Project 'pos' -Kind 'facts' -Config $config

        $before.ok | Should -BeTrue
        @($before.records).Count | Should -Be 0

        Add-VaultRegisterRecord -InputObject (New-Fact -VaultName $vaultName) -Config $config | Out-Null
        $after = Get-VaultRegister -Vault $vaultName -Project 'pos' -Kind 'facts' -Config $config

        $after.records.id | Should -Be @('FACT-001')
        $after.records[0].status | Should -Be 'Current'
        $after.records[0].resolved | Should -BeFalse
    }

    It 'gives parallel proposals unique ids' {
        $module = Join-Path $PSScriptRoot '..' 'VaultCapture.psd1'
        $roots = [IO.Path]::GetFullPath($vaultRoot)

        1..6 | ForEach-Object -Parallel {
            Import-Module $using:module -Force
            $record = [pscustomobject]@{ vault = (Split-Path -Leaf $using:vaultRoot); project = 'pos'; kind = 'facts'; title = "Claim $_"; recheckAfter = '2027-02-01' }
            Add-VaultRegisterRecord -InputObject $record -Config ([pscustomobject]@{ vaults = @($using:roots) }) | Out-Null
        } -ThrottleLimit 6

        $records = (Get-VaultRegister -Vault $vaultName -Project 'pos' -Kind 'facts' -Config $config).records

        $records.id | Sort-Object | Should -Be @('FACT-001', 'FACT-002', 'FACT-003', 'FACT-004', 'FACT-005', 'FACT-006')
        ($records.title | Sort-Object -Unique).Count | Should -Be 6
    }
}
