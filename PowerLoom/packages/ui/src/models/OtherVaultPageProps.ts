import type { Crumb } from "./Crumb";

export interface OtherVaultPageProps {
  /** What the link names, e.g. "RUN-7385". */
  title: string;
  /** The vault the item belongs to. */
  vault: string;
  /** Whether that vault is one of the configured ones, so the page can switch to it. */
  canSwitch: boolean;
  /** The vault picked at the top, the one the page is opened in. */
  current: string;
  /** Where the item sits, as on its own page (the lists above it, then the item). */
  crumbs: Crumb[];
}
