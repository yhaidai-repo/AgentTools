import type { ActionScript } from "../../models/ActionScript";
import type { ActionManifest } from "./ActionManifest";

export interface LoadedAction {
  manifest: ActionManifest;
  /** The input as JSON Schema, as the built script describes it. */
  inputSchema: Record<string, unknown>;
  /** A hash of the action folder's files, the manifest among them. */
  buildKey: string;
  /** What `ActionProcess.run` takes: the cached bundle with the manifest's declaration and time limit. */
  script: ActionScript;
}
