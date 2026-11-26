import { resolve } from "node:path";
import { canonicalHost } from "./canonicalHost";
import { DEFAULT_MAX_HEAP_MEGABYTES } from "./limits";
import type { ActionScript } from "./models/ActionScript";

const ISOLATION_FLAGS = [
  "--no-prompt",
  // The permission flags don't cover module loading: these stop a script from importing code from outside.
  "--no-remote",
  "--deny-import",
  "--no-npm",
  // A deno.json or lock file in a folder above the bundle would change how it runs.
  "--no-config",
  "--no-lock",
  "--deny-read",
  "--deny-write",
  "--deny-env",
  "--deny-run",
  "--deny-ffi",
  "--deny-sys",
];

export function denoArguments(script: ActionScript, maxHeapMegabytes = DEFAULT_MAX_HEAP_MEGABYTES): string[] {
  const memoryFlag = `--v8-flags=--max-old-space-size=${maxHeapMegabytes}`;

  return ["run", ...ISOLATION_FLAGS, memoryFlag, networkFlag(script.declares.hosts), resolve(script.bundlePath)];
}

function networkFlag(hosts: string[]): string {
  const allowed = hosts.flatMap((host) => canonicalHost(host) ?? []);

  // An empty --allow-net= would allow every host.
  return allowed.length === 0 ? "--deny-net" : `--allow-net=${allowed.join(",")}`;
}
