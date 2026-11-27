// One line of the Skills tab.
export interface SkillListRow {
  name: string;
  description: string;
  /** The folder's path inside the containers. */
  folder: string;
  category: string;
  /** The ids of the agents that use it. */
  agents: string[];
  loads: number;
  lastLoadedAt: Date | null;
  alwaysTokens: number;
  onUseTokens: number;
}
