import type { ContainerCreateOptions } from "dockerode";

export interface FakeContainer {
  name: string;
  labels: Record<string, string>;
  state: string;
  /** Host ports it has bound without the module having created it (a stranger's container). */
  boundPorts?: number[];
  /** Its address on its network; the module's own containers get one by their order, null = none. */
  ip?: string | null;
  /** What it was created with; null for one added by a test. */
  options: ContainerCreateOptions | null;
}
