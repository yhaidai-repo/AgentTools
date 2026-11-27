// One folder of the user's skills root, relative to it ("." is the root itself); a disabled folder stays listed but
// agents don't search it.
export interface SkillFolderEntry {
  path: string;
  enabled: boolean;
}
