import type { SqlConnectionSettings } from "@powerloom/core";
import { setConnectionEnabled, setConnectionPort } from "./connectionRegistry";
import { hostAddressOf } from "./instanceHost";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import type { UpkeepResult } from "./models/UpkeepResult";

// Keeps a registered Local SQL connection true to its server: the port the container publishes is what the connection
// remembers (so a provision of the same name asks for it again), and, with `switchOn`, a connection that a remove left
// switched off is switched on again.
export async function keepConnection(env: SqlLocalEnvironment, registered: SqlConnectionSettings, hostPort: number | null | undefined, switchOn: boolean): Promise<UpkeepResult> {
  const switched = switchOn && !registered.enabled ? await switchedOn(env, registered.name) : none();
  const ported = await portKept(env, registered, hostPort);

  return { text: [switched.text, ported.text].filter((text) => text).join(" "), failed: switched.failed || ported.failed };
}

async function switchedOn(env: SqlLocalEnvironment, name: string): Promise<UpkeepResult> {
  const answer = await setConnectionEnabled(env, name, true);

  return answer.ok ? { text: `The Local SQL connection ${name} was switched off and is on again.`, failed: false } : { text: `Switching the Local SQL connection ${name} on failed: ${answer.message} Switch it on in Settings → Data access → Local SQL.`, failed: true };
}

async function portKept(env: SqlLocalEnvironment, registered: SqlConnectionSettings, hostPort: number | null | undefined): Promise<UpkeepResult> {
  if (!hostPort || hostPort === registered.hostPort) {
    return none();
  }

  const answer = await setConnectionPort(env, registered.name, hostPort);
  const was = registered.hostPort ? ` (it was ${hostAddressOf(registered.hostPort)})` : "";

  return answer.ok ? { text: `The Local SQL connection ${registered.name} remembers ${hostAddressOf(hostPort)} now${was}.`, failed: false } : { text: `Storing the port ${hostPort} with the Local SQL connection ${registered.name} failed: ${answer.message}`, failed: true };
}

function none(): UpkeepResult {
  return { text: "", failed: false };
}
