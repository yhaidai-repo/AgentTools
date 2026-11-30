export interface OtherVaultPageProps {
  /** What the link names, e.g. "RUN-7385". */
  title: string;
  /** The vault the item belongs to. */
  vault: string;
  /** Whether that vault is one of the configured ones, so the page can switch to it. */
  canSwitch: boolean;
}
