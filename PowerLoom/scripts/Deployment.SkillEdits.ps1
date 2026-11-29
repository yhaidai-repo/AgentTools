# The Skills page's edits to PowerLoom's own skills (skills/, a writable mount of the checkout) through an update. The
# updater never moves them: the fast-forward keeps every edit the release doesn't touch, and the images ship the release's
# own skill texts from git (Deployment.ShippedSkills.ps1). An edit to a file the release changes, adds or deletes would
# make the fast-forward refuse or lose it, so the update stops before changing anything. Needs Deployment.Release.ps1.
# $Root: the PowerLoom folder.

# The edited, deleted and new files under skills/ that $Target also changes. --no-renames lists a renamed file under both
# its old and new name, so an edit of a file the release renames collides too. Git-ignored paths under skills/ are not
# compared: the fast-forward doesn't touch them.
function Get-SkillCollisions([string]$Root, [string]$Target) {
    $released = Get-GitPaths $Root @("diff", "--name-only", "--no-renames", "--relative", "HEAD", $Target, "--", "skills")

    return @(Get-LocalSkillChanges $Root | Where-Object { $_ -in $released } | Sort-Object -Unique)
}

function Get-LocalSkillChanges([string]$Root) {
    $changed = Get-GitPaths $Root @("diff", "--name-only", "--no-renames", "--relative", "HEAD", "--", "skills")
    $untracked = Get-GitPaths $Root @("ls-files", "--others", "--exclude-standard", "--", "skills")

    return @($changed) + @($untracked)
}

function Format-SkillCollisions([string[]]$Paths) {
    $list = ($Paths | ForEach-Object { $_ -replace '^skills/', '' }) -join ", "

    return "The update stopped before changing anything: this release changes skill files edited on the Skills page ($list). " +
        "Keep an edit by copying it, then restore the shipped text on the skill's page, and click Update again."
}
