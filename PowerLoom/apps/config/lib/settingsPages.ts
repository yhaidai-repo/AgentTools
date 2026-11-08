import type { SettingsTabMark } from "@/models/SettingsTabMark";

// The Configuration app's pages, in the order of the header's links (user decision 2026-11-08: the settings tab bar is
// merged into the header, one route per area); a page's route is its key.
export const SETTINGS_PAGES = [
  { key: "integrations", label: "Integrations" },
  { key: "sync", label: "Sync" },
  { key: "repos", label: "Repos" },
  { key: "data", label: "Data" },
  { key: "devhub", label: "DevHub" },
  { key: "agents", label: "Agents" },
  { key: "ai", label: "AI" },
] as const;

export type SettingsPage = (typeof SETTINGS_PAGES)[number]["key"];

export type SettingsMarks = Partial<Record<SettingsPage, SettingsTabMark>>;
