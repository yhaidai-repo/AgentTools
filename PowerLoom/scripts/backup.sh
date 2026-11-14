#!/bin/sh
# One dump of the PowerLoom database into /backups, then prune-backups.sh removes the old ones of its own (the name
# pattern there must match the one below).
set -eu

stamp=$(date +%Y%m%d-%H%M)
file="/backups/powerloom-$stamp.dump"

pg_dump -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$file.part"
mv "$file.part" "$file"
sh "$(dirname "$0")/prune-backups.sh" /backups

echo "backup written: $file"
