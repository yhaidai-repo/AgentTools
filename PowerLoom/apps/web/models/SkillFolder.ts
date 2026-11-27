import type { SkillSource } from "./SkillSource";

export interface SkillFolder {
  /** Path inside the containers. */
  path: string;
  /** Where the user finds it on the host. */
  hostPath: string;
  /** PowerLoom edits its own skills and the user's (user decision 2026-11-27); DevHub's are view-only. */
  editable: boolean;
  source: SkillSource;
  /** The group the Skills tab shows the folder's skills under. */
  label: string;
}
