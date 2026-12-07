// The agent app a chat opens in, why none can open (null while one can), and the vaults it already set up (the vaults
// dialog offers "Reconfigure" on those).
export interface ChatLauncherState {
  label: string;
  problem: string | null;
  setUpVaults: string[];
  /** The set-up vaults whose setup is older than the app's current one. */
  outdatedVaults: string[];
}
