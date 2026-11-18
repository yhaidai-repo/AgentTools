import { answerOrNone, noProvisionedHosts, resolvesToLoopback, type HostResolver, type ProvisionedHostsSource } from "@powerloom/sql";
import { localMongoTargetOf } from "./localMongoTarget";
import type { LocalMongoTarget } from "./models/LocalMongoTarget";

// The gate in front of every use of a Local Mongo connection (a read now, a write in stage 2): the host the driver would
// connect to, then whether this PC resolves it to loopback (or, for a container PowerLoom started, to exactly the address
// its record gives it). The connection row is never trusted: a string edited to a remote server is refused at once.
export class LocalMongoHostGate {
  constructor(
    // PowerLoom's own record of the Mongo containers it started: their names count as local, nothing else does.
    private readonly provisionedHosts: ProvisionedHostsSource = noProvisionedHosts,
    private readonly resolveHost?: HostResolver,
  ) {}

  async check(connectionString: string): Promise<LocalMongoTarget> {
    const provisioned = await answerOrNone(this.provisionedHosts);
    const target = localMongoTargetOf(connectionString, provisioned);

    if (!target.ok) {
      return target;
    }

    if (!(await resolvesToLoopback(target.host, provisioned, this.resolveHost))) {
      return { ok: false, message: `Refused: "${target.host}" doesn't resolve to this PC's loopback address. Nothing was run.` };
    }

    return target;
  }
}
