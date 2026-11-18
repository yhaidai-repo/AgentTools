import type Docker from "dockerode";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import { errorText } from "./dockerErrors";

/** The Docker network the instances join: the configured one, else the one the service's own container is on. `setting` names the environment variable to point at in a refusal. */
export async function instanceNetworkOf(docker: Docker, configured: string | null, ownHostname: string, setting: string): Promise<SqlLocalOutcome<string>> {
  if (configured) {
    return succeed(configured);
  }

  try {
    const inspected = await docker.getContainer(ownHostname).inspect();
    const own = Object.keys(inspected.NetworkSettings?.Networks ?? {})[0];

    return own ? succeed(own) : refuse(422, `The sandbox service is on no Docker network: set ${setting}`);
  } catch (error) {
    return refuse(422, `The sandbox service's own network could not be read (${errorText(error)}): set ${setting}`);
  }
}
