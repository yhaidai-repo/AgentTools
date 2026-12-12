import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFile, mkdir, mkdtemp, rm, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexRollouts } from "./CodexRollouts";

function tokenCount(input: number, output: number): string {
  return JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: 0, output_tokens: output } } } });
}

function limits(plan: string, at: string): string {
  return JSON.stringify({ type: "event_msg", timestamp: at, payload: { type: "token_count", rate_limits: { plan_type: plan } } });
}

async function inHome(body: (home: string) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "codex-rollouts-"));

  try {
    await mkdir(join(home, "sessions"), { recursive: true });
    await body(home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test("reads only what was appended, and joins a line written in two parts", async () => {
  await inHome(async (home) => {
    const path = join(home, "sessions", "rollout-a.jsonl");
    const rollouts = new CodexRollouts(home);
    const second = tokenCount(30, 4);

    await writeFile(path, tokenCount(10, 2) + "\n" + second.slice(0, 20));

    const first = await rollouts.latestTotals(path);

    await appendFile(path, second.slice(20) + "\n");

    const joined = await rollouts.latestTotals(path);

    assert.deepEqual(first, { input: 10, cachedInput: 0, output: 2 });
    assert.deepEqual(joined, { input: 30, cachedInput: 0, output: 4 });
  });
});

test("counts a last line that has no newline yet", async () => {
  await inHome(async (home) => {
    const path = join(home, "sessions", "rollout-a.jsonl");
    const rollouts = new CodexRollouts(home);

    await writeFile(path, tokenCount(10, 2));

    assert.deepEqual(await rollouts.latestTotals(path), { input: 10, cachedInput: 0, output: 2 });

    await appendFile(path, "\n" + tokenCount(11, 3) + "\n");

    assert.deepEqual(await rollouts.latestTotals(path), { input: 11, cachedInput: 0, output: 3 });
  });
});

test("starts over when the rollout got smaller, and after forget", async () => {
  await inHome(async (home) => {
    const path = join(home, "sessions", "rollout-a.jsonl");
    const rollouts = new CodexRollouts(home);

    await writeFile(path, tokenCount(10, 2) + "\n" + tokenCount(20, 3) + "\n");
    await rollouts.latestTotals(path);
    await truncate(path, 0);
    await writeFile(path, tokenCount(5, 1) + "\n");

    assert.deepEqual(await rollouts.latestTotals(path), { input: 5, cachedInput: 0, output: 1 });

    rollouts.forget(path);

    assert.deepEqual(await rollouts.latestTotals(path), { input: 5, cachedInput: 0, output: 1 });
  });
});

test("answers null for a rollout that can't be read", async () => {
  await inHome(async (home) => {
    const rollouts = new CodexRollouts(home);

    assert.equal(await rollouts.threadReport(join(home, "sessions", "rollout-missing.jsonl")), null);
  });
});

test("the newest rollout with rate limits answers, and older ones are not read", async () => {
  await inHome(async (home) => {
    const newest = join(home, "sessions", "rollout-new.jsonl");
    const older = join(home, "sessions", "rollout-old.jsonl");
    const oldest = join(home, "sessions", "rollout-oldest.jsonl");

    await writeFile(older, limits("old", "2026-12-12T10:00:00Z") + "\n");
    await writeFile(newest, limits("new", "2026-12-01T10:00:00Z") + "\n");
    await writeFile(oldest, "not json\n");
    await utimes(older, new Date(2026, 11, 1), new Date(2026, 11, 1));
    await utimes(oldest, new Date(2026, 10, 1), new Date(2026, 10, 1));

    const count = await new CodexRollouts(home).latestTokenCount();

    assert.deepEqual(count?.rateLimits, { plan_type: "new" });
  });
});

test("a past day's folder listing is kept for 30 seconds, today's is always listed", async () => {
  await inHome(async (home) => {
    const past = join(home, "sessions", "2026", "12", "10");
    const today = join(home, "sessions", "2026", "12", "12");
    const own = join(home, "sessions", "2026", "12", "08");
    const parent = join(own, "rollout-2026-12-08T08-parent.jsonl");
    let clock = 0;
    const rollouts = new CodexRollouts(home, () => new Date(2026, 11, 12, 12), () => clock);
    const link = (id: string, parentId: string) => JSON.stringify({ type: "session_meta", payload: { id, parent_thread_id: parentId } }) + "\n";

    await mkdir(own, { recursive: true });
    await mkdir(past, { recursive: true });
    await mkdir(today, { recursive: true });
    await writeFile(parent, link("main", "none"));
    await writeFile(join(past, "rollout-child-1.jsonl"), link("child-1", "main"));
    await rollouts.findSpawned("main", parent);
    await writeFile(join(past, "rollout-child-2.jsonl"), link("child-2", "main"));
    await writeFile(join(today, "rollout-child-3.jsonl"), link("child-3", "main"));

    const within = (await rollouts.findSpawnedThreads("main", parent)).map((thread) => thread.link.id).sort();

    clock = 31_000;

    const after = (await rollouts.findSpawnedThreads("main", parent)).map((thread) => thread.link.id).sort();

    assert.deepEqual(within, ["child-1", "child-3"]);
    assert.deepEqual(after, ["child-1", "child-2", "child-3"]);
  });
});
