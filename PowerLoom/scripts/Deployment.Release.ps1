# The checkout's branch and state, which the install, the updater's registration and the updater itself check before
# following the release branch (Update-PowerLoom.ps1). $Root: a folder of the checkout.

# Every published release is a branch of its own, "releases/<version>" (the plural: git can't hold a branch "release/x" next
# to the branch "release"); "release" itself is the pointer the updaters follow, and moves to a version's commit.
$VersionBranchPrefix = "releases/"

# True when $Root is in a git checkout and git is installed (a folder copied without .git is neither).
function Test-GitCheckout([string]$Root) {
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        return $false
    }

    git -C $Root rev-parse --show-toplevel 2>$null | Out-Null

    return $LASTEXITCODE -eq 0
}

# The commits the local $Branch has that origin/$Branch doesn't; none when there is no local branch.
function Get-UnpushedCommits([string]$Root, [string]$Branch) {
    git -C $Root show-ref --verify --quiet "refs/heads/$Branch"

    if ($LASTEXITCODE -ne 0) {
        return @()
    }

    return @(Invoke-GitIn $Root @("rev-list", "origin/$Branch..$Branch"))
}

# The commits of $Revision that origin/$Branch lacks and no published version branch (origin/releases/*) has: work that was
# never published. A checkout whose pointer moved back has commits origin/$Branch lacks, all on a version branch.
function Get-UnpublishedCommits([string]$Root, [string]$Revision, [string]$Branch) {
    return @(Invoke-GitIn $Root @("rev-list", $Revision, "--not", "origin/$Branch", "--glob=refs/remotes/origin/$($VersionBranchPrefix)*"))
}

# The checked-out branch; null on a detached commit.
function Get-CheckoutBranch([string]$Root) {
    $branch = git -C $Root symbolic-ref --quiet --short HEAD

    return $(if ($LASTEXITCODE -eq 0) { $branch } else { $null })
}

# The remote's default branch (origin/HEAD), the one a plain clone checks out; null when the clone doesn't record it.
function Get-RemoteDefaultBranch([string]$Root) {
    $head = git -C $Root symbolic-ref --quiet --short refs/remotes/origin/HEAD

    return $(if ($LASTEXITCODE -eq 0) { $head -replace '^origin/', '' } else { $null })
}

# Local changes to tracked files anywhere in the repository, except PowerLoom's skills/: the Skills page saves its edits
# there (a writable mount), and Deployment.SkillEdits.ps1 keeps them across an update. Untracked files are left to the
# merge, which refuses only the ones a release would overwrite. $Root: the PowerLoom folder.
function Test-TrackedChanges([string]$Root) {
    $changes = git -C $Root status --porcelain --untracked-files=no -- ':(top)' ':(exclude)skills'

    if ($LASTEXITCODE -ne 0) {
        throw "git status failed in $Root."
    }

    return @($changes | Where-Object { $_ }).Count -gt 0
}

# A git command in $Root; its output, or an exception with git's own error lines.
function Invoke-GitIn([string]$Root, [string[]]$Arguments) {
    $all = @(git -C $Root @Arguments 2>&1)
    $isError = { $_ -is [Management.Automation.ErrorRecord] }

    if ($LASTEXITCODE -ne 0) {
        $reason = (@($all | Where-Object $isError) -join ' ').Trim()

        throw "git $($Arguments -join ' ') failed$(if ($reason) { ": $reason" } else { '.' })"
    }

    return @($all | Where-Object { -not (& $isError) } | ForEach-Object { "$_" })
}

# Paths a git command ($Arguments: the subcommand first) lists in $Root, NUL-separated and unquoted, read as UTF-8: names
# with spaces or letters of any language come back as they are (git's default output quotes and escapes them).
function Get-GitPaths([string]$Root, [string[]]$Arguments) {
    $encoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = [Text.Encoding]::UTF8

    try {
        $output = Invoke-GitIn $Root (@("-c", "core.quotepath=false", $Arguments[0], "-z") + @($Arguments | Select-Object -Skip 1))
    }
    finally {
        [Console]::OutputEncoding = $encoding
    }

    return @(($output -join "") -split "`0" | Where-Object { $_ })
}
