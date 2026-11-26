import { hostProblem } from "./hostProblem";
import type { ActionScript } from "./models/ActionScript";

export function scriptProblem(script: ActionScript, problemWithHost: (host: string) => string | null = hostProblem): string | null {
  const badHost = script.declares.hosts.map((host) => problemWithHost(host)).find((problem) => problem !== null);

  if (badHost !== undefined) {
    return badHost;
  }

  if (!(script.timeoutSeconds > 0)) {
    return "An action's timeout must be more than 0 seconds.";
  }

  return null;
}
