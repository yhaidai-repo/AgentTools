BeforeDiscovery {
    $script:Docker = $null -ne (Get-Command docker -ErrorAction SilentlyContinue)
}

BeforeAll {
    $script:ScriptsFolder = Resolve-Path (Join-Path $PSScriptRoot '..')

    # Runs prune-backups.sh on a throwaway folder inside the backup service's own image (busybox find, as in production):
    # the files are created with the given ages in days, the script runs, and the names left are returned.
    function Invoke-Prune([hashtable]$Files, [int]$KeepDays = 14) {
        $folder = Join-Path $TestDrive ([guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $folder | Out-Null

        $touches = $Files.GetEnumerator() | ForEach-Object {
            $name = $_.Key
            $hours = [int]($_.Value * 24)

            "mkdir -p `"`$(dirname /backups/$name)`"; touch -d `"`$(date -u -d @`$((`$(date +%s) - $hours * 3600)) '+%Y-%m-%d %H:%M:%S')`" /backups/$name"
        }

        $script = ($touches -join '; ') + '; sh /scripts/prune-backups.sh /backups; cd /backups && find . -type f | sort'
        $left = docker run --rm --network none -e "BACKUP_KEEP_DAYS=$KeepDays" -v "${folder}:/backups" -v "$($script:ScriptsFolder):/scripts:ro" postgres:16-alpine sh -c $script

        if ($LASTEXITCODE -ne 0) {
            throw "The prune run failed: $left"
        }

        return @($left | ForEach-Object { $_ -replace '^\./', '' })
    }
}

Describe 'Pruning the backup folder' -Skip:(-not $Docker) {
    It 'deletes only the cron dumps older than the keep days and its half-written files older than a day' {
        $left = Invoke-Prune @{
            'powerloom-20260101-0200.dump'        = 20
            'powerloom-20261110-0200.dump'        = 1
            'powerloom-20260101-0200.dump.part'   = 3
            'powerloom-20261113-0200.dump.part'   = 0.04
        }

        $left | Should -Be @('powerloom-20261110-0200.dump', 'powerloom-20261113-0200.dump.part')
    }

    It 'never deletes a dump taken by hand, whatever its age or name' {
        $left = Invoke-Prune @{
            'pre-release-20261001.dump'     = 100
            'powerloom-pre-release.dump'    = 100
            'powerloom-20261001-02.dump'    = 100
            'manual.dump.part'              = 5
            'powerloom-20260101-0200.dump'  = 20
        }

        $left | Should -Be @('manual.dump.part', 'pre-release-20261001.dump', 'powerloom-pre-release.dump', 'powerloom-20261001-02.dump' | Sort-Object)
    }

    It 'leaves the files of a subfolder alone' {
        $left = Invoke-Prune @{ 'archive/powerloom-20260101-0200.dump' = 20 }

        $left | Should -Be @('archive/powerloom-20260101-0200.dump')
    }

    It 'follows BACKUP_KEEP_DAYS' {
        $left = Invoke-Prune -KeepDays 30 @{ 'powerloom-20260101-0200.dump' = 20 }

        $left | Should -Be @('powerloom-20260101-0200.dump')
    }
}
