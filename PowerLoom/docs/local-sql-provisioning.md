# Local SQL provisioning: containers, backups, journal

Agents can start a SQL Server on this PC, load a snapshot into it, back it up, reset it and write to it with `sql_execute`
(Local SQL). The container logic lives in the sandbox service, the one PowerLoom service with Docker access (through the
restricted socket proxy); the app services never get Docker.

## How it is built
- **Sandbox service** (`apps/sandbox/src/sqllocal`): routes under `/sql-local` (bearer `SANDBOX_TOKEN`). It starts
  `powerloom-sql-<vault>-<name>` from `SQL_LOCAL_IMAGE` (default the SQL Server 2022 image) on `SQL_LOCAL_NETWORK` (the app
  services' network), with a memory limit, `restart: unless-stopped` and **one port published on this PC's loopback
  only** (`127.0.0.1:<port>`, from `SQL_LOCAL_PORT_FIRST`..`SQL_LOCAL_PORT_LAST`, default 14330 to 14429, or the port the call
  names): programs on the PC reach it at `localhost,<port>`, nothing else outside Docker does. PowerLoom's own containers keep
  reaching it by name on port 1433, and the vault's Local SQL connection keeps that address. Data and backups are two named
  volumes per instance, so they outlive the container.
- **Host port:** the port the call names (it must be free, else 409); else the **preferred** port the call passes (the one the
  vault's Local SQL connection remembers) when it is free; else the first port of the range that no container publishes. A
  port counts as taken when a running container publishes it or **any** stopped container (of any stack, an instance or not)
  has it bound, read from that container's inspected `HostConfig.PortBindings` (Docker lists no ports for a stopped one). A
  port held by a process outside Docker shows when the container starts and the next one is tried. The range must be
  1024 to 65535, first not after last, or the service stops at start. The container keeps its port as the label
  `powerloom.sql-local.host-port`, readable while it is stopped; `sql_local_list`, `sql_local_status` and the instance routes
  show it (`hostPort`, null when none).
- **The port is stored with the Local SQL connection** (`SqlConnectionSettings.hostPort`, shown on Configuration → Data → Local
  SQL as `localhost,<port> on this PC`). Registering sends it; `PUT /api/vaults/{vault}/local-sql/connections/{name}/host-port`
  changes it; provision and publish keep it equal to the container's. A provision of the same name passes it as the preferred
  port, so a local stack set to `localhost,14330` keeps working after a remove and a provision, as long as the port is free
  (otherwise the answer says the new port and the connection stores it). `sql_local_remove` with the data kept **switches the
  connection off instead of unregistering it**, so it still holds the port; the next provision of the name switches it on.
  `sql_local_remove` with `volumes` unregisters it, and the port is forgotten.
- **Password:** `sa` with an HMAC of the container name keyed by the service token. Nothing is stored or logged. The service
  returns it only to the provision and connection calls; the agent tool registers the connection with PowerLoom's API and
  never shows it. A new token no longer opens instances an old one started.
- **Backend host check:** a Local SQL connection may point at `localhost`, `127.0.0.1`, `::1` or a **name the sandbox service
  vouches for** (`GET /sql-local/hosts`, cached about 10 seconds): only a **running** container whose real name
  (`container.Names`) is the name its label derives, never a stopped one or a label alone, whose name Docker's DNS answers.
  The instance list (`GET /sql-local`) still shows stopped instances. An IP, an unlisted name, a service that is down or not configured
  (`Sandbox__Url`, `Sandbox__Token`) all mean refused. `sql_execute` checks the host again on every call.
- **Runtime host check (`sql_execute`, dry run included):** `SqlWriter` (`@powerloom/sql`) asks the same record
  (`sandboxSqlHosts`, cached about 10 seconds), now with each container's address on `SQL_LOCAL_NETWORK`, and accepts the host
  of a listed container besides the loopback addresses only while `lookup(host)` returns exactly that address (a name nothing
  on the container network answers is refused, so LLMNR or NetBIOS on the LAN can't send the login to a spoofer). The record is never a connection row or typed text, so a connection string that
  names a container the service does not list is refused, whatever the connection is called. An IP in the record is ignored,
  and a service that is down or not set means none (the loopback addresses still work).
- **Only labelled containers** (`powerloom.sql-local`) are listed or touched; volumes are removed only when they carry the
  instance's label.

## Routes
`POST /sql-local` provision (`vault`, `name`, optional `memoryMb`, `hostPort`) · `GET /sql-local?vault=` list ·
`GET /sql-local/{vault}/{name}` connection · `POST .../port` publish a host port (optional `hostPort`) ·
`DELETE /sql-local/{vault}/{name}?volumes=true` remove · `PUT .../load?database=` (body: a tar of a snapshot folder) ·
`POST .../backups` · `GET .../backups` · `DELETE .../backups/{id}` · `POST .../restore` · `POST .../reset`.

Load runs the snapshot's `01-schema-pre.sql`, every `02-data` file in order and `03-schema-post.sql` with `sqlcmd` inside the
container, compares every table's loaded rows with `snapshot.json` and only then keeps the **template** backup. Errors in
the schema or data scripts stop the load and drop the new database; errors in the post script are warnings.
A restore or reset of a database that exists first takes an **automatic** backup and reports the tables whose row counts
change (row counts only: an edited value is not listed). A restore `asDatabase` leaves the original alone, for analysis.

## Agent tools (grant "Local SQL (provision and back up)", `sqlLocalAdmin`, which also covers the snapshot tools)
`sql_local_provision` (optional `port`), `sql_local_publish`, `sql_local_list`, `sql_local_load` (a snapshot folder of the vault, or a manifest name for its newest
export, files checked against their checksums), `sql_local_backup`, `sql_local_restore`, `sql_local_reset`,
`sql_local_remove`, `sql_local_journal`, and the snapshot tools `sql_snapshot_plan` and `sql_snapshot_export` (see `sql-snapshots.md`; they need a Read SQL connection
and a writable vault, not the sandbox service). The destructive ones carry the destructive annotation. The journal lists the calls
of `sql_execute` and every `sql_local_*` tool from the data access log (agent, time, tool, outcome, rows, the first 200
characters of the request with passwords masked), filtered by connection, agent and age.

## Publishing a port on an existing container
A container provisioned before ports were published has none. `sql_local_publish` (route `POST .../port`, destructive, so a
chat asks the user first) gives it one:
1. Nothing happens when the container has a port already (and none other is asked for): the answer says so.
2. Otherwise the container is stopped (60 s to shut SQL Server down), removed **without its volumes** and created again with
   the same name, the **image build by its id** (not the tag, so no pull and the same SQL Server build), memory limit,
   network and password and the new port, so the databases, backups and template stay. A container that was stopped is
   recreated and **left stopped**. The service waits for SQL Server (up to 90 s) for one that runs and answers what it did:
   `recreated`, the previous and the new port.
3. Whatever goes wrong with the new container (the port refused, Docker out of space, a start error), the old one is created
   again as it was (running or stopped) and the call is refused saying so. If that fails too, the answer says plainly that the
   server is not running and has no container, and that `sql_local_provision` with the same name starts it from the volumes,
   which are never touched. A container that can't be stopped is left as it is.
It is refused like a restore while another agent holds a claim or wrote to the server in the last 15 minutes. SQL Server is
down for about a minute and open connections are cut. The password is derived from the container name, so it and the
vault's Local SQL connection stay as they are.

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
`SQL_LOCAL_MEMORY_MB`, `SQL_LOCAL_NETWORK`, `SQL_LOCAL_PORT_FIRST` and `SQL_LOCAL_PORT_LAST` (defaults in `.env.example`). The sandbox profile must be on.

The memory limit of a new server is Configuration → Data → Local SQL servers (2048 to 131072 MB): `sql_local_provision`
reads it and sends it with the provision request, so a change counts from the next server without a restart; running
servers keep the limit they were started with. `SQL_LOCAL_MEMORY_MB` is the default while none is saved.

## Limits
- The SQL Server image is Developer edition (licensed for development and test); full-text objects are not generated by
  snapshots.
- A removed instance keeps its volumes: provision with the same name picks them up again, with the port its connection remembers.
- Containers and volumes are never removed automatically; only the vault cleanup job (below) removes old snapshot
  folders and automatic backups.

## Cleanup
The global cleanup job (daily at 21:00 in each vault's Work hours time zone, Settings → Cleanup) has two stores for this feature, each with its own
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
