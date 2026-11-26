export interface ScriptFolder {
  /** The script's working folder, empty when it starts. */
  work: string;
  /** Deno's own cache, kept out of the working folder. */
  denoCache: string;
}
