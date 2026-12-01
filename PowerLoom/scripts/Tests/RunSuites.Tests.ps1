BeforeAll {
    . (Join-Path $PSScriptRoot ".." "Run-Suites.ps1")

    function New-FakeSuite([string]$Name, [string]$Parser = "Pester") {
        return New-Suite $Name $Parser $TestDrive "unused" @()
    }

    function Read-FakeStatus([string]$LogsRoot) {
        return Get-Content -LiteralPath (Join-Path $LogsRoot "suites-status.json") -Raw | ConvertFrom-Json
    }

    function Add-FakePackage([string]$Root, [string]$Folder, [string]$Json) {
        $directory = New-Item -ItemType Directory -Force (Join-Path $Root $Folder)

        Set-Content -LiteralPath (Join-Path $directory "package.json") -Value $Json
    }
}

Describe "Run-Suites catalog" {
    BeforeAll {
        $repository = Join-Path $TestDrive "repo"

        Add-FakePackage $repository "." '{"workspaces":["Tool","PowerLoom/packages/*"]}'
        Add-FakePackage $repository "Tool" '{"name":"@x/tool","scripts":{"test":"t","typecheck":"c"}}'
        Add-FakePackage $repository "PowerLoom/packages/core" '{"name":"@x/core","scripts":{"test":"t","typecheck":"c"}}'
        Add-FakePackage $repository "PowerLoom/packages/notes" '{"name":"@x/notes","scripts":{"typecheck":"c"}}'

        $catalog = @(Get-SuiteCatalog (Join-Path $repository "PowerLoom"))
    }

    It "lists .NET, Pester, the typecheck and each workspace package that has tests" {
        $catalog.Name | Should -Be @("dotnet", "pester", "typecheck", "npm:@x/tool", "npm:@x/core")
    }

    It "counts the workspaces the typecheck covers" {
        ($catalog | Where-Object Name -EQ "typecheck").Total | Should -Be 3
    }

    It "keeps every suite without -Only" {
        @(Select-Suites $catalog $null).Count | Should -Be 5
    }

    It "keeps the suites named in -Only, also when they arrive as one text" {
        (Select-Suites $catalog @("pester,npm:@x/core")).Name | Should -Be @("pester", "npm:@x/core")
    }

    It "takes npm as every npm package" {
        (Select-Suites $catalog @("npm")).Name | Should -Be @("npm:@x/tool", "npm:@x/core")
    }

    It "refuses a name that is no suite" {
        { Select-Suites $catalog @("pestr") } | Should -Throw "*Unknown suite 'pestr'*"
    }
}

Describe "Run-Suites lines" {
    It "says when a suite started" {
        Format-StartLine "pester" ([datetime]"2026-12-02 09:05:30") | Should -Be "▶ pester started 09:05"
    }

    It "says a passed suite's counts and time" {
        $record = [pscustomobject]@{
            name = "dotnet"; state = "passed"; passed = 454; failed = 0; failedTests = @()
            startedAt = [datetime]"2026-12-02 09:00:00"; finishedAt = [datetime]"2026-12-02 10:05:07"
        }

        Format-EndLine $record | Should -Be "✔ dotnet passed 454 failed 0 in 65:07"
    }

    It "names at most 10 failed tests and says how many more there are" {
        $record = [pscustomobject]@{
            name = "pester"; state = "failed"; passed = 1; failed = 12; failedTests = @(1..12 | ForEach-Object { "t$_" })
            startedAt = [datetime]"2026-12-02 09:00:00"; finishedAt = [datetime]"2026-12-02 09:00:09"
        }

        Format-EndLine $record |
            Should -Be "✖ pester passed 1 failed 12 in 0:09: t1; t2; t3; t4; t5; t6; t7; t8; t9; t10 (+2 more)"
    }
}

Describe "Run-Suites results" {
    It "adds up the .NET summaries and names the failed tests" {
        $result = Read-DotnetResult @(
            "  Failed Api.Tests.HealthTests.Starts(name: ""a b"") [12 ms]",
            "Failed!  - Failed:     1, Passed:   453, Skipped:     0, Total:   454, Duration: 9 m - Api.Tests.dll (net10.0)",
            "Passed!  - Failed:     0, Passed:     6, Skipped:     0, Total:     6, Duration: 1 s - Other.dll (net10.0)"
        )

        $result.Passed | Should -Be 459
        $result.Failed | Should -Be 1
        $result.FailedTests | Should -Be @('Api.Tests.HealthTests.Starts(name: "a b")')
    }

    It "reads Pester's marked lines" {
        $result = Read-PesterResult @("[-] noise", "##failed Group.breaks", "##counts passed=7 failed=1")

        $result.Passed | Should -Be 7
        $result.Failed | Should -Be 1
        $result.FailedTests | Should -Be @("Group.breaks")
    }

    It "reads Node's counts and only the failed tests of its report" {
        $result = Read-NodeResult @(
            "▶ group",
            "  ✖ bad two (0.15ms)",
            "✖ group (0.39ms)",
            "ℹ pass 4",
            "ℹ fail 1",
            "ℹ cancelled 1",
            "✖ failing tests:",
            "test at a.test.ts:3:23",
            "✖ bad two (0.15ms)"
        )

        $result.Passed | Should -Be 4
        $result.Failed | Should -Be 2
        $result.FailedTests | Should -Be @("bad two")
    }

    It "counts the typecheck by the workspaces npm names as failed" {
        $lines = @("npm error workspace @x/a@0.1.0", "npm error workspace @x/c@1.0.0")

        $result = Read-TypecheckResult $lines 1 5

        $result.Passed | Should -Be 3
        $result.Failed | Should -Be 2
        $result.FailedTests | Should -Be @("@x/a", "@x/c")
    }

    It "counts nothing as passed when the typecheck broke without naming a workspace" {
        (Read-TypecheckResult @("npm is broken") 1 5).Passed | Should -Be 0
    }
}

Describe "Run-Suites command" {
    It "writes the command's output to the log and returns its exit code" {
        $suite = New-Suite "echo" "Pester" $TestDrive "pwsh" @("-NoProfile", "-Command", "'✔ out'; exit 3")
        $log = Join-Path $TestDrive "echo.log"
        $encoding = [Console]::OutputEncoding
        [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

        try {
            Invoke-SuiteCommand $suite $log | Should -Be 3
        }
        finally {
            [Console]::OutputEncoding = $encoding
        }

        Get-Content -LiteralPath $log -Encoding utf8 | Should -Contain "✔ out"
    }

    It "fails a command that can't start and logs why" {
        $suite = New-Suite "missing" "Pester" $TestDrive "no-such-command-here" @()
        $log = Join-Path $TestDrive "missing.log"

        Invoke-SuiteCommand $suite $log | Should -Be 1

        Get-Content -LiteralPath $log -Raw | Should -Match "no-such-command-here"
    }
}

Describe "Run-Suites run" {
    BeforeEach {
        $logsRoot = Join-Path $TestDrive ([guid]::NewGuid().ToString("N"))
        $lines = [System.Collections.Generic.List[string]]::new()

        Mock Write-Host { $lines.Add("$Object") }
        Mock Invoke-SuiteCommand {
            if ($Suite.Name -eq "broken") {
                Set-Content -LiteralPath $LogFile -Value "##failed Group.breaks", "##counts passed=2 failed=1"

                return 1
            }

            Set-Content -LiteralPath $LogFile -Value "##counts passed=3 failed=0"

            return 0
        }
    }

    It "prints one line at each suite's start and end, in order" {
        Invoke-SuiteRun @((New-FakeSuite "first"), (New-FakeSuite "broken")) $logsRoot

        $lines.Count | Should -Be 4
        $lines[0] | Should -Match "^▶ first started \d\d:\d\d$"
        $lines[1] | Should -Match "^✔ first passed 3 failed 0 in 0:0\d$"
        $lines[2] | Should -Match "^▶ broken started \d\d:\d\d$"
        $lines[3] | Should -Match "^✖ broken passed 2 failed 1 in 0:0\d: Group\.breaks$"
    }

    It "returns 0 when every suite passed" {
        Invoke-SuiteRun @(New-FakeSuite "first") $logsRoot | Should -Be 0

        (Read-FakeStatus $logsRoot).state | Should -Be "passed"
    }

    It "returns 1 when a suite failed, and runs the suites after it" {
        Invoke-SuiteRun @((New-FakeSuite "broken"), (New-FakeSuite "last")) $logsRoot | Should -Be 1

        Should -Invoke Invoke-SuiteCommand -Times 2 -Exactly
    }

    It "fails a suite whose command failed without counting a failed test" {
        Mock Invoke-SuiteCommand { return 1 }

        Invoke-SuiteRun @(New-FakeSuite "silent") $logsRoot | Should -Be 1

        (Read-FakeStatus $logsRoot).suites[0].state | Should -Be "failed"
    }

    It "saves each suite's state, counts, times, failed tests and log" {
        Invoke-SuiteRun @((New-FakeSuite "first"), (New-FakeSuite "npm:@x/broken")) $logsRoot
        Invoke-SuiteRun @(New-FakeSuite "broken") $logsRoot

        $status = Read-FakeStatus $logsRoot
        $suite = $status.suites[0]

        $status.state | Should -Be "failed"
        $status.finishedAt | Should -Not -BeNullOrEmpty
        $suite.name | Should -Be "broken"
        $suite.state | Should -Be "failed"
        $suite.passed | Should -Be 2
        $suite.failed | Should -Be 1
        $suite.startedAt | Should -Not -BeNullOrEmpty
        $suite.finishedAt | Should -Not -BeNullOrEmpty
        $suite.failedTests | Should -Be @("Group.breaks")
        $suite.log | Should -Be (Join-Path $logsRoot "suites" "broken.log")
    }

    It "names a log file without the characters a package name has" {
        (New-SuiteRecord (New-FakeSuite "npm:@x/core") $logsRoot).log |
            Should -Be (Join-Path $logsRoot "suites" "npm-x-core.log")
    }

    It "shows the running suite and the waiting ones while the run goes" {
        Mock Invoke-SuiteCommand {
            Copy-Item (Join-Path $logsRoot "suites-status.json") (Join-Path $logsRoot "$($Suite.Name).json")

            return 0
        }

        Invoke-SuiteRun @((New-FakeSuite "first"), (New-FakeSuite "last")) $logsRoot

        $seen = Get-Content (Join-Path $logsRoot "first.json") -Raw | ConvertFrom-Json
        $later = Get-Content (Join-Path $logsRoot "last.json") -Raw | ConvertFrom-Json

        $seen.state | Should -Be "running"
        $seen.suites.state | Should -Be @("running", "pending")
        $later.suites.state | Should -Be @("passed", "running")
    }

    It "saves a run that stops halfway as failed" {
        Mock Invoke-SuiteCommand { throw "stopped" }

        { Invoke-SuiteRun @(New-FakeSuite "first") $logsRoot } | Should -Throw "stopped"

        (Read-FakeStatus $logsRoot).state | Should -Be "failed"
    }
}
