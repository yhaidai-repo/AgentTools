#!/bin/sh
# Deletes the dumps backup.sh itself wrote (powerloom-YYYYMMDD-HHMM.dump) older than BACKUP_KEEP_DAYS, and the .part
# files a dump that died left behind (older than a day: a running dump is never that old). Anything else in the folder,
# such as a dump taken by hand before a release, is never touched, whatever its age.
set -eu

dir="${1:-/backups}"
own='powerloom-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'

find "$dir" -maxdepth 1 -type f -name "$own.dump" -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
find "$dir" -maxdepth 1 -type f -name "$own.dump.part" -mtime +1 -delete
