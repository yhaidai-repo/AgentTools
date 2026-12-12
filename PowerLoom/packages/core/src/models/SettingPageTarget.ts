import type { SettingPage } from "./SettingPage";

// A step that only points to a page: the task shows a link, no control.
export interface SettingPageTarget {
  setting: "page";
  page: SettingPage;
  agentId?: string;
  adoId?: number;
}
