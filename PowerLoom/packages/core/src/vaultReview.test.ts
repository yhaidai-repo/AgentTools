import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VaultIndex, type ScannedNote, type VaultUsageEvent } from "@powerloom/vault";
import type { PowerLoomDb } from "@powerloom/db";
import { reviewCandidates, vaultReviewOptions } from "./vaultReview";

describe("vaultReviewOptions", () => {
  it("reviews a 15-day period unless the agent's Config sets one", () => {
    assert.equal(vaultReviewOptions({}).staleDays, 15);
    assert.equal(vaultReviewOptions({ staleDays: 45 }).staleDays, 45);
  });
});

describe("reviewCandidates stale notes", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const note = (name: string, mtime: Date): ScannedNote => ({ path: `adoa/feature/${name}.md`, name, title: name, mtime, content: "" });
  const usage = (file: string, at: Date): VaultUsageEvent => ({ at, file, kind: "read", agent: "claude-code" });
  const emptyDb = { select: () => ({ from: () => ({ leftJoin: () => ({ where: async () => [] }), where: async () => [] }) }) } as unknown as PowerLoomDb;

  async function staleNames(notes: ScannedNote[], events: VaultUsageEvent[]): Promise<string[]> {
    const index = new VaultIndex("v", notes, [], [usage("log-start.md", daysAgo(60)), ...events]);
    const candidates = await reviewCandidates(emptyDb, index, { staleDays: 40, now });

    return candidates.stale.map((stale) => stale.name);
  }

  it("does not offer a fresh note nobody read", async () => {
    assert.deepEqual(await staleNames([note("fresh", daysAgo(1))], []), []);
  });

  it("offers an old never-read note, oldest last use first", async () => {
    const notes = [note("old", daysAgo(50)), note("older", daysAgo(90)), note("fresh", daysAgo(1))];

    assert.deepEqual(await staleNames(notes, []), ["older", "old"]);
  });

  it("does not offer an old note that was read recently", async () => {
    assert.deepEqual(await staleNames([note("old", daysAgo(90))], [usage("adoa/feature/old.md", daysAgo(2))]), []);
  });
});
