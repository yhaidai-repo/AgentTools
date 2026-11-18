import { setTimeout as pause } from "node:timers/promises";
import type { Readiness } from "../sqllocal/models/Readiness";
import type { SqlLocalOutcome } from "../sqllocal/models/SqlLocalOutcome";
import { refuse, succeed } from "../sqllocal/outcomes";
import type { SqlContainerShell } from "../sqllocal/SqlContainerShell";
import { MONGO_PORT, MONGO_USER, REPLICA_SET } from "./mongoLocalNames";

const PROBE_DEADLINE_MS = 30_000;
const INITIATE_DEADLINE_MS = 120_000;
const MAX_ECHOED_CHARS = 300;
const NOT_READY = /NoReplicationEnabled|MongoNetworkError|ECONNREFUSED|ECONNRESET/i;

// A script's connection: the root user, straight to this server (not through the replica set's member list), with the
// password read from the process's environment so it is never in an argument.
const CONNECT = `const c = connect("mongodb://${MONGO_USER}:" + encodeURIComponent(process.env.MONGO_PASSWORD) + "@localhost:${MONGO_PORT}/admin?directConnection=true");`;

// mongosh inside one instance's container, signed in as the root user. The scripts are fixed text: nothing a caller sends
// is ever put into one.
export class MongoSession {
  constructor(
    private readonly shell: SqlContainerShell,
    readonly container: string,
    private readonly password: string,
  ) {}

  /** Probes until Mongo accepts a sign-in: false when it still doesn't after the last attempt. */
  async waitUntilReady(readiness: Readiness): Promise<boolean> {
    if (readiness.attempts <= 0) {
      return false;
    }

    if ((await this.run("c.adminCommand({ ping: 1 });", PROBE_DEADLINE_MS)).ok) {
      return true;
    }

    await pause(readiness.pauseMs);

    return this.waitUntilReady({ ...readiness, attempts: readiness.attempts - 1 });
  }

  /**
   * Makes the server a one-node replica set named after the container, and waits for it to be primary. Does nothing when it is
   * one already, so a restart repeats it harmlessly. On a first start the image's entrypoint runs a temporary mongod without
   * the replica set (to create the root user) that already answers a ping: while it does, the status says NoReplicationEnabled,
   * which is "not ready yet" (so is a refused connection while that mongod restarts) and tried again after the pause.
   */
  async ensureReplicaSet(readiness: Readiness): Promise<SqlLocalOutcome<null>> {
    const done = await this.run(this.initiateScript(), INITIATE_DEADLINE_MS);

    if (done.ok || !NOT_READY.test(done.reason) || readiness.attempts <= 1) {
      return done;
    }

    await pause(readiness.pauseMs);

    return this.ensureReplicaSet({ ...readiness, attempts: readiness.attempts - 1 });
  }

  private initiateScript(): string {
    const config = `{ _id: "${REPLICA_SET}", members: [{ _id: 0, host: "${this.container}:${MONGO_PORT}" }] }`;

    return `let initiated = true;
try { c.adminCommand({ replSetGetStatus: 1 }); } catch (error) { if (error.codeName !== "NotYetInitialized") { throw error; } initiated = false; }
if (!initiated) { c.adminCommand({ replSetInitiate: ${config} }); }
for (let attempt = 0; attempt < 120 && !c.hello().isWritablePrimary; attempt++) { sleep(500); }
if (!c.hello().isWritablePrimary) { throw new Error("the replica set has no primary yet"); }`;
  }

  private async run(script: string, deadlineMs: number): Promise<SqlLocalOutcome<null>> {
    const argv = ["mongosh", "--quiet", "--eval", `${CONNECT}\n${script}`];
    const result = await this.shell.run(this.container, argv, { env: [`MONGO_PASSWORD=${this.password}`], deadlineMs });

    return result.exitCode === 0 ? succeed(null) : refuse(422, outputText(`${result.stdout.toString("utf8")}${result.stderr}`));
  }
}

// What mongosh printed, cut to a short line: it never holds the password (it is in the environment, not in the script).
function outputText(output: string): string {
  return output.replace(/\s+/g, " ").trim().slice(0, MAX_ECHOED_CHARS) || "mongosh failed";
}
