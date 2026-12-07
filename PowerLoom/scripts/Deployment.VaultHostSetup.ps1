# Runs Apply-VaultHostSetup.ps1 for an install or at the end of an update. Whatever goes wrong there is a warning in the
# log: PowerLoom itself is installed or updated by then.
function Invoke-VaultHostSetupSafely([string]$Script = (Join-Path $PSScriptRoot 'Apply-VaultHostSetup.ps1')) {
    try {
        & $Script
    }
    catch {
        Write-Warning "The vault setup on this PC did not finish: $($_.Exception.Message) PowerLoom is not affected; run scripts/Apply-VaultHostSetup.ps1 to try again."
    }
}
