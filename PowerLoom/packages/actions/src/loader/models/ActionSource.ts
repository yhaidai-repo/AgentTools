import type { ActionFile } from "./ActionFile";

/** What one build is made from. */
export interface ActionSource {
  files: ActionFile[];
  entry: string;
  buildKey: string;
}
