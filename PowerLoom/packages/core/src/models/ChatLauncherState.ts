// The agent app a chat opens in, and why none can open (null while one can).
export interface ChatLauncherState {
  label: string;
  problem: string | null;
}
