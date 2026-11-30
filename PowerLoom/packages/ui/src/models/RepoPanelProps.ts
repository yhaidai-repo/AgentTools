export interface RepoPanelProps {
  repos: string[];
  chosen: string[];
  onToggle: (name: string) => void;
  settingsHref?: string;
  /** The form chose the repositories itself (the vault's only one): the panel says so. */
  isPreselected?: boolean;
}
