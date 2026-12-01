export interface RepoPanelProps {
  repos: string[];
  chosen: string[];
  onToggle: (name: string) => void;
  settingsHref?: string;
}
