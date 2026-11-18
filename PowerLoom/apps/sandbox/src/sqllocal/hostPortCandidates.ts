import type { HostPorts } from "./HostPorts";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { SqlPortWish } from "./models/SqlPortWish";
import { refuse, refuseTakenPort, succeed } from "./outcomes";

export interface HostPortRange {
  first: number;
  last: number;
  /** The environment variables that set the range, named in a refusal. */
  settings: string;
}

// The ports to try in turn: the one named, which must be free; else every free port of the range, the preferred one
// first when it is free (it is the port a connection remembers, so the same one comes back if it can).
export async function hostPortCandidates(ports: HostPorts, range: HostPortRange, wish: SqlPortWish): Promise<SqlLocalOutcome<number[]>> {
  if (wish.hostPort !== undefined) {
    return (await ports.isTaken(wish.hostPort)) ? refuseTakenPort(wish.hostPort) : succeed([wish.hostPort]);
  }

  const free = await ports.free(range.first, range.last);
  const preferred = wish.preferredHostPort !== undefined && !(await ports.isTaken(wish.preferredHostPort)) ? [wish.preferredHostPort] : [];
  const ordered = [...new Set([...preferred, ...free])];

  return ordered.length > 0 ? succeed(ordered) : refuse(409, `No free host port from ${range.first} to ${range.last}: name a port, or widen the range (${range.settings})`);
}

// A port that a process outside Docker holds shows only when the container starts: the next port of the list is tried then.
export async function firstPortThatStarts(ports: number[], startOn: (hostPort: number) => Promise<SqlLocalOutcome<null>>): Promise<SqlLocalOutcome<null>> {
  const [hostPort, ...others] = ports;
  const started = await startOn(hostPort);

  return !started.ok && started.portTaken && others.length > 0 ? firstPortThatStarts(others, startOn) : started;
}
