import type { SETTING_PAGES } from "../stepTargets/settingPages";

// A page of PowerLoom a task step points a person to.
export type SettingPage = (typeof SETTING_PAGES)[number];
