# Local SQL provisioning: containers, backups, journal

Agents can start a SQL Server on this PC, load a snapshot into it, back it up, reset it and write to it with `sql_execute`
(Local SQL). The container logic lives in the sandbox service, the one PowerLoom service with Docker access (through the
restricted socket proxy); the app services never get Docker.

## How it is built
- **Sandbox service** (`apps/sandbox/src/sqllocal`): routes under `/sql-local` (bearer `SANDBOX_TOKEN`). It starts
  `powerloom-sql-<vault>-<name>` from `SQL_LOCAL_IMAGE` (default the SQL Server 2022 image) on `SQL_LOCAL_NETWORK` (the app
  services' network), with a memory limit, `restart: unless-stopped` and **no published port**: only PowerLoom's own
  containers reach it, by name. Data and backups are two named volumes per instance, so they outlive the container.
- **Password:** `sa` with an HMAC of the container name keyed by the service token. Nothing is stored or logged. The service
  returns it only to the provision and connection calls; the agent tool registers the connection with PowerLoom's API and
  never shows it. A new token no longer opens instances an old one started.
- **Backend host check:** a Local SQL connection may point at `localhost`, `127.0.0.1`, `::1` or a **name the sandbox service
  lists** (`GET /sql-local`, cached about 10 seconds). An IP, an unlisted name, a service that is down or not configured
  (`Sandbox__Url`, `Sandbox__Token`) all mean refused. `sql_execute` checks the host again on every call.
- **Only labelled containers** (`powerloom.sql-local`) are listed or touched; volumes are removed only when they carry the
  instance's label.

## Routes
`POST /sql-local` provision · `GET /sql-local?vault=` list · `GET /sql-local/{vault}/{name}` connection ·
`DELETE /sql-local/{vault}/{name}?volumes=true` remove · `PUT .../load?database=` (body: a tar of a snapshot folder) ·
`POST .../backups` · `GET .../backups` · `DELETE .../backups/{id}` · `POST .../restore` · `POST .../reset`.

Load runs the snapshot's `01-schema-pre.sql`, every `02-data` file in order and `03-schema-post.sql` with `sqlcmd` inside the
container, compares every table's loaded rows with `snapshot.json` and only then keeps the **template** backup. Errors in
the schema or data scripts stop the load and drop the new database; errors in the post script are warnings.
A restore or reset of a database that exists first takes an **automatic** backup and reports the tables whose row counts
change (row counts only: an edited value is not listed). A restore `asDatabase` leaves the original alone, for analysis.

## Agent tools (grant "Local SQL (provision and back up)", `sqlLocalAdmin`)
`sql_local_provision`, `sql_local_list`, `sql_local_load` (a snapshot folder of the vault, or a manifest name for its newest
export, files checked against their checksums), `sql_local_backup`, `sql_local_restore`, `sql_local_reset`,
`sql_local_remove`, `sql_local_journal`. The destructive ones carry the destructive annotation. The journal lists the calls
of `sql_execute` and every `sql_local_*` tool from the data access log (agent, time, tool, outcome, rows, the first 200
characters of the request with passwords masked), filtered by connection, agent and age.

## Several agents on one server
Ordinary writes (`sql_execute`) are never blocked: SQL Server's own locks handle them. What is guarded are the calls that
replace or remove data under another agent: `sql_local_restore` (when it replaces; a restore `asDatabase` is free),
`sql_local_reset` and `sql_local_remove`. The journal (the data access log) is the only store, so there is no extra table.
- **Activity guard:** refused when another actor committed a write to the server (`sql_execute` that is not a dry run,
  `sql_local_load`, `sql_local_restore`, `sql_local_reset`) within the last 15 minutes. The answer names the agent, run and
  tool, and when to retry. An actor is the agent id plus the run id; a chat has no run id, so **all chats of one agent are
  one actor** and do not guard against each other. Use a claim for that.
- **Claims:** `sql_local_claim` (1 to 120 minutes, default 30, with a note) makes the three calls above refuse for everyone
  but the holder (the run or chat session that claimed it), who can renew it. `sql_local_release` ends it early, for the
  holder only. A claim is a logged call, so it shows in the journal; it ends at its time or at a release. The holder is still
  stopped by another actor's recent writes.
- **`sql_local_status`:** the active claim (holder, minutes left, note) and who wrote in the window.
- **`sql_local_journal`:** has a `run` column and `mine` (only the caller's own calls).

## Settings
Compose: the MCP and the backend get `SANDBOX_URL` and `SANDBOX_TOKEN`; the sandbox service gets `SQL_LOCAL_IMAGE`,
`SQL_LOCAL_MEMORY_MB` and `SQL_LOCAL_NETWORK` (defaults in `.env.example`). The sandbox profile must be on.

The memory limit of a new server is Configuration → Data → Local SQL servers (2048 to 131072 MB): `sql_local_provision`
reads it and sends it with the provision request, so a change counts from the next server without a restart; running
servers keep the limit they were started with. `SQL_LOCAL_MEMORY_MB` is the default while none is saved.

## Limits
- The SQL Server image is Developer edition (licensed for development and test); full-text objects are not generated by
  snapshots.
- A removed instance keeps its volumes: provision with the same name picks them up again.
- Containers and volumes are never removed automatically; only the vault cleanup job (below) removes old snapshot
  folders and automatic backups.

## Cleanup
The global cleanup job (daily at 03:00 UTC, Settings → Cleanup) has two stores for this feature, each with its own
retention in days (default 30, 0 = off) and the job's Dry run switch:
- `sql-snapshots`: export folders `.sql-snapshots/<name>/<UTC stamp>/` of the vault, aged by the stamp in the folder
  name. The newest export of every name and the one `latest.json` names always stay. Deleted for good, not trashed.
- `sql-backups`: backups of kind `auto` (taken before a restore) of the vault's containers, asked from the sandbox
  service. The newest backup of each database always stays; `template` and `manual` backups are never removed. A
  service that is down or not set is a note on the store, not an error.

Settings → Cleanup → Preview (and `cleanup_run` with `preview: true`, `POST /api/vaults/{vault}/cleanup/preview`) lists
what a cleanup would take (store, target, size, age; at most 200 per store and a count of the rest) and never deletes,
whatever Dry run says.

## Schema changes of the source
`sql_snapshot_plan` says which tables and code changed since the last export. To bring a local copy up to date and keep its
data, an agent runs the project's migration scripts with `sql_execute` (several batches in one transaction, a dry run first);
a fresh export loaded with `sql_local_load` into a new database is the alternative.
