BeforeAll {
    . "$PSScriptRoot/../LocalStack.Worktree.ps1"
}

# DevHub passes an imported source's worktree as -Repo <name>=<path>; it must win over the -Branch lookup (the branch exists only in the runner's cache).
Describe 'Get-StackRoots with a repo override' {
    BeforeEach {
        $script:repos = @{ pvs = 'D:/host/PVS'; signals = 'D:/host/Signals' }
        $script:resolved = [System.Collections.Generic.List[string]]::new()

        Mock Resolve-BranchRoot { $script:resolved.Add($RepoRoot); "wt-of-$RepoRoot" }
    }

    It 'uses the override for its repo and never resolves the branch there' {
        $roots = Get-StackRoots $repos @('pvs', 'signals') 'feature/x' @('pvs=D:/stack/sources/pvs-abc/tree') $true

        $roots.pvs | Should -Be 'D:/stack/sources/pvs-abc/tree'
        $roots.signals | Should -Be 'wt-of-D:/host/Signals'
        $script:resolved | Should -Be @('D:/host/Signals')
    }

    It 'takes several overrides in one comma separated argument' {
        $roots = Get-StackRoots $repos @('pvs', 'signals') 'feature/x' @('pvs=D:/a/tree,signals=D:/b/tree') $true

        $roots.pvs | Should -Be 'D:/a/tree'
        $roots.signals | Should -Be 'D:/b/tree'
        $script:resolved.Count | Should -Be 0
    }

    It 'uses the override without a branch too' {
        $roots = Get-StackRoots $repos @('pvs') '' @('pvs=D:/a/tree') $false

        $roots.pvs | Should -Be 'D:/a/tree'
    }

    It 'leaves a repo without an override on its main checkout when there is no branch' {
        $roots = Get-StackRoots $repos @('pvs', 'signals') '' @('pvs=D:/a/tree') $false

        $roots.signals | Should -Be 'D:/host/Signals'
    }
}
