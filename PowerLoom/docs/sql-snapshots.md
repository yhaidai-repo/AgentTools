# SQL snapshots: manifest, tools, folder

A snapshot is a copy of a SQL Server database that keeps its full schema and only the rows that matter, so an agent can
load it into a local instance and work on realistic data. Nothing here knows any project: what to keep and what to hide
is written in a manifest, a JSON file in the vault.

## Manifest
```json
{
  "name": "app-demo",
  "source": { "connection": "dev", "database": "App" },
  "include": [
    { "tables": ["*.*"] },
    { "tables": ["app.Tenant"], "where": "TenantId = 1" }
  ],
  "exclude": ["app.AuditLog", "*.*Backup*"],
  "nullify": ["*.CreatedByUserId"],
  "scrub": [
    { "column": "app.User.PasswordHash", "mode": "null" },
    { "column": "app.User.Email", "mode": "constant", "value": "user{n}@example.com" },
    { "column": "app.Setting.Key", "mode": "keep", "reason": "setting names, not keys" }
  ]
}
```
- `include`: `schema.table` patterns (`*` is any text, case ignored); the last include that matches a table wins; `where`
  is a predicate on that table's own columns. Every table has its schema in the snapshot, rows only where an include matches
  and no `exclude` does.
- Foreign keys decide the rest: a row is kept only when each parent row it points at is kept. `nullify` columns are the
  exception: they are emptied instead of pruned (a NOT NULL column there needs a constant in `scrub`).
- `scrub` is applied on the source, so a scrubbed value never leaves it: `null`, `constant` (`{n}` is the row number, keeps a
  unique column unique) or `keep` with the reason the real values are safe.
- A column that looks like a secret (password, key, token, hash, ...) and has no scrub rule blocks the export; columns of
  personal data are listed as warnings.

## Tools
For an agent with the **Local SQL (provision and back up)** grant (`sqlLocalAdmin`; it replaced the separate SQL snapshots grant, and a stored config with the old `sqlSnapshot` on gets the new one on), in a vault whose Read SQL has a connection and that is writable:
- `sql_snapshot_plan`: a dry run. Reads the catalogue and counts the rows each table would keep; lists problems; when an
  export exists, lists the schema objects that changed since it. Writes nothing.
- `sql_snapshot_export`: refuses while the plan has errors, then writes a new folder.
Both take the Read SQL `connection`, an optional `database` and the manifest's vault path. They read through
`SnapshotSource` (`@powerloom/sql`), which keeps the Read SQL guards (one read-only query at a time, rolled back) but has no
200-row cap, so an export takes seconds to minutes instead of the chat reader's page-by-page crawl.

## Folder
`<vault>/.sql-snapshots/<name>/<UTC time>/`:
`01-schema-pre.sql` (schemas, functions, tables, primary keys), `02-data/NNN-schema.table.sql` (500 rows per INSERT),
`03-schema-post.sql` (other indexes, foreign keys, checks, views, procedures, triggers), `snapshot.json` (row counts,
sha256 per file, warnings, the manifest and the schema fingerprint). `<name>/latest.json` points at the newest export and
holds its fingerprint for the drift check. An export never changes an earlier one.

Verify a load with `snapshot.json`: the loaded row count of every table must equal its `rows`. The source is live, so
compare with the export, not with an earlier plan.

## Limits
- Full-text catalogs and indexes, and procedures that need them, are not generated (a warning says which).
- Rowversion and computed columns are not copied; hierarchyid and similar types are copied as NULL (warned).
