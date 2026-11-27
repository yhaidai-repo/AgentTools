import type { ActionManifest } from "./models/ActionManifest";
import type { BuiltAction } from "./models/BuiltAction";
import type { LoadedAction } from "./models/LoadedAction";

export function loadedAction(manifest: ActionManifest, buildKey: string, { bundlePath, inputSchema }: BuiltAction): LoadedAction {
  const { reads, writes, hosts, secrets, timeoutSeconds } = manifest;

  return {
    manifest,
    inputSchema,
    buildKey,
    script: { bundlePath, declares: { reads, writes, hosts, secrets }, timeoutSeconds },
  };
}
