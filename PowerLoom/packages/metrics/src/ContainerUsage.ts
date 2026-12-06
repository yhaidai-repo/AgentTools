import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { keyedStat, memoryInUse } from "./cgroupStats";
import type { ResourceReading } from "./models/ResourceReading";

const CGROUP_ROOT = "/sys/fs/cgroup";

// The whole container's memory and CPU from its own cgroup (v2, as Docker Desktop and current engines run it), so the
// child processes count too (the agent CLIs the runner starts). Outside a container, or without cgroup v2, this
// process's own numbers stand in.
export class ContainerUsage {
  private lastCpuMicros = 0;

  constructor(private readonly root: string = CGROUP_ROOT) {}

  async read(): Promise<ResourceReading> {
    const [memoryBytes, cpuMicros] = await Promise.all([this.memoryBytes(), this.cpuMicros()]);

    return { memoryBytes, cpuMs: this.cpuMsSince(cpuMicros), inProgress: null };
  }

  private async memoryBytes(): Promise<number> {
    const [current, stat] = await Promise.all([this.cgroupFile("memory.current"), this.cgroupFile("memory.stat")]);
    const inCgroup = current === null ? null : memoryInUse(current, stat ?? "");

    return inCgroup ?? process.memoryUsage().rss;
  }

  private async cpuMicros(): Promise<number> {
    const stat = await this.cgroupFile("cpu.stat");
    const inCgroup = stat === null ? null : keyedStat(stat, "usage_usec");

    if (inCgroup !== null) {
      return inCgroup;
    }

    const own = process.cpuUsage();

    return own.user + own.system;
  }

  // The first reading counts the CPU the start used, as the API's sampler does.
  private cpuMsSince(cpuMicros: number): number {
    const used = Math.max(cpuMicros - this.lastCpuMicros, 0) / 1000;

    this.lastCpuMicros = cpuMicros;

    return used;
  }

  private async cgroupFile(name: string): Promise<string | null> {
    try {
      return await readFile(join(this.root, name), "utf8");
    } catch {
      return null;
    }
  }
}
