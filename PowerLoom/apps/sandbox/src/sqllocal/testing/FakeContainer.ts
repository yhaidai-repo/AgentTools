import type { ContainerCreateOptions } from "dockerode";

export interface FakeContainer {
  name: string;
  labels: Record<string, string>;
  state: string;
  /** What it was created with; null for one added by a test. */
  options: ContainerCreateOptions | null;
}
