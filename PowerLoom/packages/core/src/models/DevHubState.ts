// What a person is told about DevHub on this PC: whether it answers, and how to start it when it doesn't.
export interface DevHubState {
  kind: "running" | "not-running" | "not-installed";
  /** One line: "DevHub is running at …", "DevHub isn't running", "DevHub isn't installed". */
  headline: string;
  /** How to start or install it; null while it runs. */
  howToStart: string | null;
}
