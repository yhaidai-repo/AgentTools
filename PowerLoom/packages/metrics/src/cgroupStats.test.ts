import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { keyedStat, memoryInUse } from "./cgroupStats";
import { ContainerUsage } from "./ContainerUsage";

const MEMORY_STAT = "anon 104857600\nfile 52428800\nactive_file 10485760\ninactive_file 41943040\n";

it("reads a key of a cgroup stat file and nothing for a missing key", () => {
  assert.equal(keyedStat("usage_usec 1500000\nuser_usec 1000000\n", "usage_usec"), 1_500_000);
  assert.equal(keyedStat("user_usec 1000000\n", "usage_usec"), null);
});

it("counts the memory without the inactive file cache, as docker stats does", () => {
  assert.equal(memoryInUse("157286400\n", MEMORY_STAT), 115_343_360);
  assert.equal(memoryInUse("max\n", MEMORY_STAT), null);
});

it("reads the container's memory and the CPU used since the previous reading", async () => {
  const root = await mkdtemp(join(tmpdir(), "cgroup-"));

  try {
    await writeFile(join(root, "memory.current"), "157286400\n");
    await writeFile(join(root, "memory.stat"), MEMORY_STAT);
    await writeFile(join(root, "cpu.stat"), "usage_usec 2000000\n");
    const usage = new ContainerUsage(root);

    const first = await usage.read();
    await writeFile(join(root, "cpu.stat"), "usage_usec 2600000\n");
    const second = await usage.read();

    assert.deepEqual(first, { memoryBytes: 115_343_360, cpuMs: 2000, inProgress: null });
    assert.equal(second.cpuMs, 600);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("falls back to this process's own numbers without a cgroup", async () => {
  const usage = new ContainerUsage(join(tmpdir(), "no-cgroup-here"));

  const reading = await usage.read();

  assert.ok((reading.memoryBytes ?? 0) > 0);
  assert.ok((reading.cpuMs ?? 0) > 0);
});
