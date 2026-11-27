export interface BuildWorkspace {
  root: string;
  /** The copy of the action's folder that is checked and bundled. */
  actionFolder: string;
  /** The entry as Deno is given it, from the root. */
  entry: string;
  /** The flags every build command takes: the generated config, and no import from another machine. */
  denoFlags: string[];
  bundlePath: string;
  sourceMapPath: string;
}
