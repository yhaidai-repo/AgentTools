import type { LoadedAction, VaultActions } from "@powerloom/actions";

/** An action as the loader gives it, without a built bundle. */
export function loadedEcho(changes: Partial<LoadedAction["manifest"]> = {}, inputSchema?: Record<string, unknown>): LoadedAction {
  const manifest: LoadedAction["manifest"] = {
    name: "echo",
    version: "1.0.0",
    description: "Reads a PBI and gives it back.",
    entry: "main.ts",
    effect: "read",
    needsPersonYes: false,
    reads: ["skill.list"],
    writes: [],
    hosts: [],
    secrets: ["api-key"],
    timeoutSeconds: 30,
    ...changes,
  };
  const { reads, writes, hosts, secrets, timeoutSeconds } = manifest;

  return {
    manifest,
    inputSchema: inputSchema ?? { type: "object", properties: { id: { type: "number", description: "The PBI's number" } }, required: ["id"] },
    buildKey: "build",
    script: { bundlePath: "/builds/echo.js", declares: { reads, writes, hosts, secrets }, timeoutSeconds },
  };
}

export function loaderOf(loaded: Partial<VaultActions>): { load: () => Promise<VaultActions> } {
  return { load: async () => ({ actions: [], errors: [], ...loaded }) };
}
