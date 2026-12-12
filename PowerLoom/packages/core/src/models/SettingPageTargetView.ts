import type { SettingPage } from "./SettingPage";

// What a task shows for a step that only points to a page: the page, and the agent's name when the page is an agent's.
export interface SettingPageTargetView {
  setting: "page";
  stepIndex: number;
  page: SettingPage;
  agentId?: string;
  agentLabel: string | null;
  adoId?: number;
}
