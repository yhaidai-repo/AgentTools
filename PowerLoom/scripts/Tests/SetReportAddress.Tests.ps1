BeforeAll {
    . (Join-Path $PSScriptRoot ".." "Set-ReportAddress.ps1") -Address "unused@example.com"
}

Describe "Set-ReportAddress" {
    It "adds the report address to an .env without one, keeping its line endings" {
        $file = Join-Path $TestDrive "add.env"
        [System.IO.File]::WriteAllText($file, "A=1`r`nB=2`r`n")

        Set-ReportAddressInEnv $file "reports@example.com"

        [System.IO.File]::ReadAllText($file) | Should -Be "A=1`r`nB=2`r`nPROBLEM_REPORT_ADDRESS=reports@example.com`r`n"
    }

    It "replaces an address that is already set" {
        $file = Join-Path $TestDrive "replace.env"
        [System.IO.File]::WriteAllText($file, "PROBLEM_REPORT_ADDRESS=old@example.com`nA=1`n")

        Set-ReportAddressInEnv $file "new@example.com"

        [System.IO.File]::ReadAllText($file) | Should -Be "PROBLEM_REPORT_ADDRESS=new@example.com`nA=1`n"
    }

    It "accepts a mail address and refuses anything else" {
        Test-MailAddress "a+tag@example.com" | Should -BeTrue
        Test-MailAddress "not an address" | Should -BeFalse
    }
}
