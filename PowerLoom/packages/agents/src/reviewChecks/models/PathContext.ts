/** What a parsed line needs to say where a finding is: the sandbox folders the tool ran in (their prefix is cut from absolute paths) and the folder a `cd` put it in (relative paths are relative to that). */
export interface PathContext {
  workspaceFolders: string[];
  cdFolder: string | null;
}
