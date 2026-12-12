# Local Mongo: provisioned MongoDB servers on this PC (stages 1 to 3)

Agents with the `localMongo` grant can read a MongoDB that PowerLoom itself runs on this PC, with the Mongo tools they already
have (`mongo_describe`, `mongo_find`, `mongo_aggregate`), change it with `mongo_write` and fill it from a dev server with `mongo_seed`. It is built like Local SQL (`local-sql-provisioning.md`): the sandbox
service starts the containers, a vault setting holds the connections, and the host of a connection is checked on save and on
every use. `mongo_write` (stage 2, below) runs one transaction with a dry run that really rolls back, logged, behind the same grant;
`mongo_seed` (stage 3, below) copies data in from a Read Azure Mongo account.

## How it is built
- **Sandbox service** (`apps/sandbox/src/mongolocal`): routes under `/mongo-local` (bearer `SANDBOX_TOKEN`): `POST /mongo-local`
  provision (`vault`, `name`, optional `memoryMb`, `hostPort`), `GET /mongo-local?vault=` list, `GET /mongo-local/hosts` the
  running containers that may be trusted as hosts, `GET /mongo-local/{vault}/{name}` connection, `POST .../start`,
  `POST .../stop`, `DELETE .../{vault}/{name}?volume=true` remove (the data volume only with `volume=true`).
- **Containers:** `powerloom-mongo2-<vault length>-<vault>-<name>` (data volume `powerloom-mongo2-data-…`; the length keeps vault
  `a-b` + name `c` apart from vault `a` + name `b-c`; instances made before 2026-12 keep `powerloom-mongo-<vault>-<name>` and are
  found by their labels) from `MONGO_LOCAL_IMAGE` (default `mongo:7`) on `MONGO_LOCAL_NETWORK`, one
  named data volume, `restart: unless-stopped`, one port published on this PC's loopback only (`127.0.0.1:<port>`, from
  `MONGO_LOCAL_PORT_FIRST`..`MONGO_LOCAL_PORT_LAST`, default 27100 to 27199, or the port the call names). Labels
  `powerloom.mongo-local` (value `vault/name`), `.vault` and `.host-port`; only labelled containers and volumes are listed or
  touched. The port helpers, outcomes and name rules are Local SQL's own (`HostPorts`, `hostPortCandidates`, `outcomes`).
- **One-node replica set:** mongod runs with `--replSet rs0` and a key file, so multi-document transactions work. The service
  runs `rs.initiate` once, through `mongosh` in the container, after the first start; a restart finds the set and does nothing
  (idempotent), and the call waits until the node is primary.
- **Credentials:** the root user `powerloom` with a password and the key file, both an HMAC of the container name keyed by the
  service token. Nothing is stored; they leave the service only in the provision, start and connection answers, go into the
  connection string saved by PowerLoom's backend, and are never shown or logged. A new token no longer opens old instances.
- **Connection string** of a started server: `mongodb://powerloom:<password>@<container name>:27017/?authSource=admin&directConnection=true`.
  `directConnection` keeps the driver on the one server (the replica set's member name only resolves on the Docker network);
  programs on the PC reach it at `localhost:<port>` with the same login.

## Setting and Configuration → Data → Local Mongo
- Vault setting `localMongo` (backend `LocalMongoSettings`, read by `readLocalMongoSettings`): the switch and the connections
  (`name`, `server`, `database`, the string, `enabled`, `hostPort`, `managed`). Backend feature
  `PowerLoom.AzureIntegration/Features/LocalMongo`, routes under `/api/vaults/{vault}/local-mongo`.
- A name can't exist in both Local Mongo and Read Azure's Mongo accounts (by name or target): the backend refuses it both
  ways, and the TypeScript side drops a clashing local name (`usableLocalMongoConnections`).
- **Add** with a connection string checks and saves it; **add without one** has PowerLoom start a server through the sandbox
  service and save the connection, so the sign-in never reaches the browser. **Remove** also removes the container of a started
  server and keeps its data volume: the same name picks it up again.

## Host rule (two layers, from the parsed string, never by text)
Allowed: `localhost`, `127.0.0.1`, `::1`, or the name of a running container the sandbox service lists (`/mongo-local/hosts`).
1. Backend `LocalMongoHostCheck`/`MongoConnectionStrings` refuses at save: the server is what follows the last `@` of the
   authority; a list of servers, `mongodb+srv` and sockets are refused.
2. `packages/mongo` `localMongoTargetOf` re-reads the string with the driver's own parser on **every** use
   (`LocalMongoHostGate.check`): one server, loopback or provisioned name, `localhost` resolving to loopback and a container
   name resolving to exactly the address its record gives; the string it returns is the one connected with, with
   `directConnection=true` forced. Stage 2's `mongo_write` uses the same gate.

A typed connection string that names `localhost` works for programs on this PC but not from PowerLoom's own containers
(the agent-runner, the MCP server), where `localhost` is the container itself: use a server PowerLoom started, which is reached by its container name.

## Agent side
Grant `localMongo` ("Local Mongo (a MongoDB on this PC)"): off for every agent and the chat, ticked per agent in Config, blocked
in agent sessions. The Mongo tools list the agent's Read Azure accounts (with `readMongo`) and its local connections (with
`localMongo`) together; calls are logged like any Mongo read.

## `mongo_write` (stage 2)
Tool in `packages/agents/src/localMongo/localMongoWriteTool.ts`, writer `MongoWriter` in `packages/mongo/src/writer`, behind the
`localMongo` grant (the chat gets it only when its Config grants Local Mongo, like `sql_execute`).
- **One call** = one connection, one database and an ordered list of operations: `insertMany`, `updateMany` (update operators
  only), `replaceOne`, `deleteMany`. They run in ONE multi-document transaction (`snapshot` read concern, `majority` write
  concern) that commits at the end, or is aborted for `dryRun: true` (a real rollback: the counts and inserted ids are reported,
  nothing stays), or aborts whole when any operation fails.
- **Guards**, all before anything is sent (`operationProblems.ts`): no empty filter on update, replace or delete; no `$where`,
  `$function`, `$accumulator`, `$out` or `$merge` anywhere in a filter, update or replacement (the same operator set as the read
  guard `mongoGuard`, `writeValueProblem`); no pipeline updates, no upsert; no field starting with `$` in a document; database
  names a plain name and never `admin`, `local` or `config`; collection names a plain name and never `system.*`. Operations
  are only the four kinds, so there is no drop, `dropDatabase`, user or role command to send.
- **Caps** (`DEFAULT_MONGO_WRITE_LIMITS`): 20 operations and 1000 documents per call. The documents to insert are counted before
  the call; the documents a filter reaches are counted after it ran, and a call over the cap is rolled back and refused.
- **Host rule:** `MongoWriter` runs `LocalMongoHostGate.check` on every call and connects with the string it returns; a Read
  Azure connection is not in the tool's connection list at all.
- **Extended JSON:** ids and dates are written `{"$oid": "…"}` and `{"$date": "…"}`.
- **Log:** every call, dry runs and refusals too, goes to the data access log through `defineOutsideTool` (kind `mongo`,
  resource the connection, target `server/database`): the request keeps the operation kinds, collections, the shape of the filters
  (fields and operators, every value shown as `?`), document counts and the names of the fields an update sets, cut at 500
  characters; never a document or a value. A failed call is logged with the server's text without the `{…}` values it quotes
  (a duplicate key error), while the agent gets the whole text.
- **A failed commit:** an error from the commit itself is answered as an UNKNOWN result (the changes may have been applied: read
  with `mongo_find` before running again), except an error the server labels as an aborted transaction. Everything that fails
  before the commit has aborted the transaction ("Nothing was changed"). A standalone server is answered with the need for a
  one-node replica set.
- **Empty filter** is a syntactic check: a filter that matches everything anyway passes, and the cap and `dryRun` are the defence.
- **Tests:** `MongoWriter.docker.test.ts` (opt-in: `MONGO_WRITER_DOCKER_IT=1`, a throwaway `mltest-writer` replica set) proves
  commit, dry-run rollback, rollback after a failure mid-list, the refusals and the cap.

## `mongo_seed` (stage 3)
Seeding a local Mongo from a dev server is allowed without further limits (user decision 2026-11-18, F-190). Tool in
`packages/agents/src/localMongo/localMongoSeedTool.ts`, copier `MongoSeeder` in `packages/mongo/src/seeder`.
- **Grants:** the tool is there only for an agent (or the chat) with `localMongo` (the target) AND the Read Azure: Mongo grant
  (the source), when the vault has a usable local connection and an enabled Read Azure Mongo account. The source is only ever
  one of those accounts, never a local connection.
- **One call** = source account and database, target connection and database, and an ordered list of collections, each with an
  optional `filter`, `limit`, `replace` and `copyIndexes`. Documents are read with the driver and written with the driver, so
  ObjectId, dates, decimals, longs and binary keep their BSON types (no JSON in between); filters are Extended JSON.
- **Source** is only read: `find`, `countDocuments` and `listIndexes`, with the read guard's `filterProblem` on every filter
  (no `$where`, `$function`, `$accumulator`). **Target** goes through `LocalMongoHostGate` on every call and its database is
  never `admin`, `local` or `config`; no other collection than the listed ones is touched.
- **Atomic per collection:** each collection is one transaction on the target: the emptying that `replace` asks for and all its
  batches are kept together or not at all. This was chosen over a temp collection and a rename because a rename would have to
  replace the live collection (and its indexes) and cannot be rolled back with the rest, while a transaction rolls back by
  itself on a cap, the time limit or an error. A collection is not started when the documents its filter reaches (counted
  first) no longer fit the cap on documents. Indexes are created after the commit (a transaction can't build them on a
  collection that exists); a failure there leaves the documents and says so in the note.
- **Caps** (`DEFAULT_MONGO_SEED_LIMITS`): 20 collections, 50000 documents, 100 MB (BSON size) and 50 seconds per call, read in
  batches of 500 documents or 8 MB. A cap or the time limit hit in the middle of a collection rolls that collection back and
  stops the call: the collections before it stay, the one it stopped in is `stopped` and the rest `skipped`, and the answer
  and the log say which cap. A duplicate `_id` without `replace`, or any other error, fails that collection (rolled back) and
  stops the call the same way. A commit that did not answer is reported as unknown, as for `mongo_write`.
- **Dry run:** reads the source under the same caps and answers per collection with the documents and bytes that would be
  copied, the documents `replace` would remove and the number of indexes, writing nothing and creating nothing.
- **Log:** one row per call, dry runs and refusals too (kind `mongo`, resource the target connection, target `server/database`):
  the request has the source, the databases, the collections with the shape of their filters (fields and operators, values as
  `?`), the limits and flags; the reason holds counts, bytes and the status per collection, with the values a server quotes
  removed. Never a document or a filter value or a secret. The read of the source is part of that row, not a second one.
- **Tests:** `MongoSeeder.docker.test.ts` (opt-in: `MONGO_WRITER_DOCKER_IT=1`, throwaway `mltest-seed-source` and
  `mltest-seed-target` containers) proves type fidelity, filter and limit, the dry run, replace, a failure rolled back, indexes,
  the byte, document and time caps and the refusals.

## Settings
Compose: the sandbox service gets `MONGO_LOCAL_IMAGE`, `MONGO_LOCAL_MEMORY_MB` (default 1024), `MONGO_LOCAL_NETWORK` and
`MONGO_LOCAL_PORT_FIRST`/`LAST` (defaults in `.env.example`); the API reaches it with `Sandbox__Url` and `Sandbox__Token` as for
Local SQL. The sandbox profile must be on.

## Tests
`apps/sandbox/src/mongolocal/MongoLocalService.docker.test.ts` (opt-in: `SANDBOX_DOCKER_IT=1`) provisions a throwaway server
(owner prefix `mltest-`, its own network) and proves the replica set, a committed multi-document transaction and a rolled back
one, restart, and removal with and without the volume.
