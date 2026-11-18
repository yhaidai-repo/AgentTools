# Local Mongo: provisioned MongoDB servers on this PC (stage 1)

Agents with the `localMongo` grant can read a MongoDB that PowerLoom itself runs on this PC, with the Mongo tools they already
have (`mongo_describe`, `mongo_find`, `mongo_aggregate`). It is built like Local SQL (`local-sql-provisioning.md`): the sandbox
service starts the containers, a vault setting holds the connections, and the host of a connection is checked on save and on
every use. Stage 2 adds `mongo_write` (one transaction, a dry run that really rolls back, logged) behind the same grant; stage 3
copies data in from a Read Azure Mongo account. Neither is built yet.

## How it is built
- **Sandbox service** (`apps/sandbox/src/mongolocal`): routes under `/mongo-local` (bearer `SANDBOX_TOKEN`): `POST /mongo-local`
  provision (`vault`, `name`, optional `memoryMb`, `hostPort`), `GET /mongo-local?vault=` list, `GET /mongo-local/hosts` the
  running containers that may be trusted as hosts, `GET /mongo-local/{vault}/{name}` connection, `POST .../start`,
  `POST .../stop`, `DELETE .../{vault}/{name}?volume=true` remove (the data volume only with `volume=true`).
- **Containers:** `powerloom-mongo-<vault>-<name>` from `MONGO_LOCAL_IMAGE` (default `mongo:7`) on `MONGO_LOCAL_NETWORK`, one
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

## Settings
Compose: the sandbox service gets `MONGO_LOCAL_IMAGE`, `MONGO_LOCAL_MEMORY_MB` (default 1024), `MONGO_LOCAL_NETWORK` and
`MONGO_LOCAL_PORT_FIRST`/`LAST` (defaults in `.env.example`); the API reaches it with `Sandbox__Url` and `Sandbox__Token` as for
Local SQL. The sandbox profile must be on.

## Tests
`apps/sandbox/src/mongolocal/MongoLocalService.docker.test.ts` (opt-in: `SANDBOX_DOCKER_IT=1`) provisions a throwaway server
(owner prefix `mltest-`, its own network) and proves the replica set, a committed multi-document transaction and a rolled back
one, restart, and removal with and without the volume.
