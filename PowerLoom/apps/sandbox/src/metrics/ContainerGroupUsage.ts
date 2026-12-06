import type Docker from "dockerode";
import type { ResourceReading } from "@powerloom/metrics";
import { dockerUsageOf } from "./dockerUsage";
import type { DockerUsage } from "./models/DockerUsage";

const NOTHING: ResourceReading = { memoryBytes: null, cpuMs: null, inProgress: null };

// A group of containers' memory (summed) and CPU since the previous reading, from one Docker stats call per container
// ("one-shot": no second sample a second later). A container seen for the first time only sets its baseline: its CPU so
// far may be hours of it (the browser after a restart of this service, a container a failed stats call dropped), which
// would show as one huge minute. `countsContainers`: the group's size is its "in progress" (sandboxes running).
export class ContainerGroupUsage {
  private readonly lastCpuNanos = new Map<string, number>();

  constructor(
    private readonly docker: Docker,
    private readonly containerIds: () => Promise<string[]>,
    private readonly countsContainers: boolean,
  ) {}

  async read(): Promise<ResourceReading> {
    const ids = await this.containerIds();
    const usages = await Promise.all(ids.map(async (id) => ({ id, usage: await this.usageOf(id) })));
    const found = usages.filter((entry): entry is { id: string; usage: DockerUsage } => entry.usage !== null);

    this.forgetAllBut(found.map((entry) => entry.id));

    if (found.length === 0 && !this.countsContainers) {
      return NOTHING;
    }

    return {
      memoryBytes: found.reduce((total, entry) => total + entry.usage.memoryBytes, 0),
      cpuMs: found.reduce((total, entry) => total + this.cpuMsSince(entry.id, entry.usage.cpuNanos), 0),
      inProgress: this.countsContainers ? found.length : null,
    };
  }

  // A container removed between the list and its stats is simply not counted.
  private async usageOf(id: string): Promise<DockerUsage | null> {
    try {
      return dockerUsageOf(await this.docker.getContainer(id).stats({ stream: false, "one-shot": true }));
    } catch {
      return null;
    }
  }

  private cpuMsSince(id: string, cpuNanos: number): number {
    const last = this.lastCpuNanos.get(id) ?? cpuNanos;

    this.lastCpuNanos.set(id, cpuNanos);

    return Math.max(cpuNanos - last, 0) / 1_000_000;
  }

  private forgetAllBut(ids: string[]): void {
    for (const id of [...this.lastCpuNanos.keys()].filter((known) => !ids.includes(known))) {
      this.lastCpuNanos.delete(id);
    }
  }
}
