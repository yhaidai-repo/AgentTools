import assert from "node:assert/strict";
import { it } from "node:test";
import type Docker from "dockerode";
import { ContainerGroupUsage } from "./ContainerGroupUsage";
import { dockerUsageOf } from "./dockerUsage";

function statsOf(usage: number, inactive: number, cpuNanos: number): unknown {
  return { memory_stats: { usage, stats: { inactive_file: inactive } }, cpu_stats: { cpu_usage: { total_usage: cpuNanos } } };
}

function dockerWith(stats: Map<string, unknown>): Docker {
  const container = (id: string) => ({
    stats: async () => {
      if (!stats.has(id)) {
        throw new Error("no such container");
      }

      return stats.get(id);
    },
  });

  return { getContainer: container } as unknown as Docker;
}

it("reads memory without the inactive file cache, with cgroup v1's name as a fallback", () => {
  assert.deepEqual(dockerUsageOf(statsOf(500, 100, 7)), { memoryBytes: 400, cpuNanos: 7 });
  assert.deepEqual(dockerUsageOf({ memory_stats: { usage: 500, stats: { total_inactive_file: 50 } }, cpu_stats: { cpu_usage: { total_usage: 1 } } }), { memoryBytes: 450, cpuNanos: 1 });
  assert.equal(dockerUsageOf({}), null);
});

it("sums the sandboxes' memory, counts them, and takes each one's CPU since the previous reading", async () => {
  const stats = new Map<string, unknown>([["a", statsOf(1000, 0, 2_000_000_000)], ["b", statsOf(500, 100, 500_000_000)]]);
  let ids = ["a", "b"];
  const usage = new ContainerGroupUsage(dockerWith(stats), async () => ids, true);

  const first = await usage.read();
  stats.set("a", statsOf(1200, 0, 2_600_000_000));
  ids = ["a", "gone"];
  const second = await usage.read();

  assert.deepEqual(first, { memoryBytes: 1400, cpuMs: 0, inProgress: 2 });
  assert.deepEqual(second, { memoryBytes: 1200, cpuMs: 600, inProgress: 1 });
});

it("counts no CPU for a container seen for the first time, also again after a failed stats call dropped it", async () => {
  const twoHoursAtOneFifthOfACore = 1_440_000_000_000;
  const stats = new Map<string, unknown>([["browser", statsOf(1000, 0, twoHoursAtOneFifthOfACore)]]);
  const usage = new ContainerGroupUsage(dockerWith(stats), async () => ["browser"], false);

  const afterRestart = await usage.read();
  stats.delete("browser");
  await usage.read();
  stats.set("browser", statsOf(1000, 0, twoHoursAtOneFifthOfACore + 12_000_000_000));
  const back = await usage.read();
  stats.set("browser", statsOf(1000, 0, twoHoursAtOneFifthOfACore + 24_000_000_000));
  const next = await usage.read();

  assert.equal(afterRestart.cpuMs, 0);
  assert.equal(back.cpuMs, 0);
  assert.equal(next.cpuMs, 12_000);
});

it("reports none running as zero sandboxes, and a missing browser as nothing at all", async () => {
  const none = new ContainerGroupUsage(dockerWith(new Map()), async () => [], true);
  const browser = new ContainerGroupUsage(dockerWith(new Map()), async () => [], false);

  assert.deepEqual(await none.read(), { memoryBytes: 0, cpuMs: 0, inProgress: 0 });
  assert.deepEqual(await browser.read(), { memoryBytes: null, cpuMs: null, inProgress: null });
});
