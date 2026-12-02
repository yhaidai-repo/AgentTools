import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type { CodexThreadReport } from "./models/CodexThreadReport";
import type { CodexTokenCount } from "./models/CodexTokenCount";
import type { CodexTokenTotals } from "./models/CodexTokenTotals";
import type { SpawnedRollout } from "./models/SpawnedRollout";
import type { SpawnLink } from "./models/SpawnLink";
import { CodexThreadReader } from "./CodexThreadReader";
import { objectOf } from "./codexWindows";
import { SettledUsage, addTotals, tokenTotalsOf } from "./settledUsage";

const MAX_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export class CodexRollouts {
  private readonly links = new Map<string, SpawnLink | null>();

  constructor(private readonly codexHome: string, private readonly now: () => Date = () => new Date()) {}

  async files(): Promise<string[]> {
    const sessions = join(this.codexHome, "sessions");

    try {
      const files = await readdir(sessions, { recursive: true });

      return files.filter((file) => isRollout(basename(file))).map((file) => join(sessions, file));
    } catch {
      return [];
    }
  }

  async findThread(threadId: string): Promise<string | null> {
    const suffix = "-" + threadId + ".jsonl";

    return (await this.files()).find((file) => basename(file).endsWith(suffix)) ?? null;
  }

  /** The rollouts of the threads a thread spawned (its sub-agents), at any depth: each keeps its own token totals, which the
   *  spawning thread's totals do not include. A sub-agent's rollout is written beside its parent's (or, past midnight, in the
   *  next day's folder), so only those folders are read, and each file's first line only once. */
  async findSpawned(threadId: string, rollout: string): Promise<string[]> {
    return (await this.findSpawnedThreads(threadId, rollout)).map((spawned) => spawned.path);
  }

  /** The same sub-agents as findSpawned, each with the link its rollout's first line makes (its thread and its parent's). */
  async findSpawnedThreads(threadId: string, rollout: string): Promise<SpawnedRollout[]> {
    const links = new Map<string, SpawnedRollout>();

    for (const path of await this.nearbyRollouts(rollout)) {
      const link = await this.spawnLink(path);

      if (link) {
        links.set(link.id, { path, link });
      }
    }

    return descendantsOf(threadId, links);
  }

  private async nearbyRollouts(rollout: string): Promise<string[]> {
    const folders = [...new Set([dirname(rollout), ...dayFolders(dirname(rollout), this.now())])];
    const listings = await Promise.all(folders.map((folder) => this.rolloutsIn(folder)));

    return listings.flat();
  }

  private async rolloutsIn(folder: string): Promise<string[]> {
    try {
      return (await readdir(folder)).filter(isRollout).map((file) => join(folder, file));
    } catch {
      return [];
    }
  }

  // A rollout's first line never changes, so each file is read once.
  private async spawnLink(path: string): Promise<SpawnLink | null> {
    if (!this.links.has(path)) {
      this.links.set(path, await this.readSpawnLink(path));
    }

    return this.links.get(path) ?? null;
  }

  private async readSpawnLink(path: string): Promise<SpawnLink | null> {
    const first = await this.firstEntry(path);

    return first ? spawnLinkOf(first) : null;
  }

  private async firstEntry(path: string): Promise<Record<string, unknown> | null> {
    const input = createReadStream(path, { encoding: "utf8" });
    const lines = createInterface({ input, crlfDelay: Infinity });

    try {
      for await (const line of lines) {
        return parseLine(line);
      }

      return null;
    } catch {
      return null;
    } finally {
      lines.close();
      input.destroy();
    }
  }

  async *entries(path: string): AsyncIterable<Record<string, unknown>> {
    const input = createReadStream(path, { encoding: "utf8" });
    const lines = createInterface({ input, crlfDelay: Infinity });

    try {
      for await (const line of lines) {
        yield parseLine(line);
      }
    } finally {
      lines.close();
      input.destroy();
    }
  }

  async latestTokenCount(threadId?: string): Promise<CodexTokenCount | null> {
    try {
      return await this.readLatest(threadId);
    } catch {
      // Usage is optional: a rotating, partially written or unfamiliar rollout never fails a run.
      return null;
    }
  }

  /** What a spawned thread's rollout tells of it so far; null when it can't be read. */
  async threadReport(path: string): Promise<CodexThreadReport | null> {
    const reader = new CodexThreadReader();

    try {
      for await (const entry of this.entries(path)) {
        reader.add(entry);
      }
    } catch {
      return null;
    }

    return reader.result();
  }

  /** The thread's latest running token totals in one rollout; null when it has none (yet) or can't be read. */
  async latestTotals(path: string): Promise<CodexTokenTotals | null> {
    let latest: CodexTokenTotals | null = null;

    try {
      for await (const entry of this.entries(path)) {
        latest = tokenTotalsOf(entry) ?? latest;
      }
    } catch {
      return null;
    }

    return latest;
  }

  /** Only call after the SDK process has stopped at a max-turn completed-item boundary. The thread's totals and its
   *  sub-agents' together, like the meter's; null unless every one of the rollouts is settled. */
  async settledTotals(threadId: string): Promise<CodexTokenTotals | null> {
    try {
      const path = await this.findThread(threadId);
      const own = path ? await this.settledIn(path) : null;

      if (!path || !own) {
        return null;
      }

      const spawned = await Promise.all((await this.findSpawned(threadId, path)).map((rollout) => this.settledIn(rollout)));

      return spawned.every((totals) => totals !== null) ? addTotals(own, spawned as CodexTokenTotals[]) : null;
    } catch {
      return null;
    }
  }

  private async settledIn(path: string): Promise<CodexTokenTotals | null> {
    const evidence = new SettledUsage();

    for await (const entry of this.entries(path)) {
      evidence.add(entry);
    }

    return evidence.result();
  }

  private async readLatest(threadId?: string): Promise<CodexTokenCount | null> {
    const files = threadId ? [await this.findThread(threadId)] : await this.files();
    const counts = await Promise.all(files.filter((file): file is string => file !== null).map((file) => this.safeTokenCount(file)));

    return counts.filter((count): count is CodexTokenCount => count !== null).sort((a, b) => b.at.getTime() - a.at.getTime())[0] ?? null;
  }

  private async safeTokenCount(path: string): Promise<CodexTokenCount | null> {
    try {
      return await this.tokenCount(path);
    } catch {
      return null;
    }
  }

  private async tokenCount(path: string): Promise<CodexTokenCount | null> {
    let latest: CodexTokenCount | null = null;

    for await (const entry of this.entries(path)) {
      latest = tokenCountOf(entry) ?? latest;
    }

    if (latest && latest.at.getTime() === 0) {
      latest.at = (await stat(path)).mtime;
    }

    return latest;
  }
}

export function parseLine(line: string): Record<string, unknown> {
  try {
    return objectOf(JSON.parse(line));
  } catch {
    return {};
  }
}

// The link a session_meta line makes: its thread, and its parent when a sub-agent (the line's own parent_thread_id, or the
// one in the way the thread was spawned).
function spawnLinkOf(entry: Record<string, unknown>): SpawnLink | null {
  const payload = objectOf(entry.payload);
  const spawn = objectOf(objectOf(objectOf(payload.source).subagent).thread_spawn);
  const parent = payload.parent_thread_id ?? spawn.parent_thread_id;

  return entry.type === "session_meta" && typeof payload.id === "string" && typeof parent === "string" ? { id: payload.id, parent } : null;
}

// The rollouts of every thread that descends from a thread, however deep.
function descendantsOf(threadId: string, links: Map<string, SpawnedRollout>): SpawnedRollout[] {
  const known = [threadId];
  const descendants: SpawnedRollout[] = [];
  let added = true;

  while (added) {
    const next = [...links.values()].filter((entry) => known.includes(entry.link.parent) && !known.includes(entry.link.id));

    added = next.length > 0;
    known.push(...next.map((entry) => entry.link.id));
    descendants.push(...next);
  }

  return descendants;
}

// Codex keeps rollouts in sessions/YYYY/MM/DD: the folders of the days from a thread's first one through tomorrow (a run that
// crosses midnight writes into it), the last MAX_DAYS of them when the thread is older. A thread resumed days later has its
// new sub-agents in today's folder.
function dayFolders(folder: string, now: Date): string[] {
  const parts = folder.split(/[\\/]/);
  const [year, month, day] = parts.slice(-3).map(Number);

  if (![year, month, day].every(Number.isInteger)) {
    return [];
  }

  const first = Date.UTC(year, month - 1, day);
  const last = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const days = Math.max(0, Math.min(MAX_DAYS, Math.floor((last - first) / DAY_MS) + 1));

  // The sessions folder itself (an absolute path keeps its root: splitting it and joining it again drops the leading slash).
  const sessions = dirname(dirname(dirname(folder)));

  return Array.from({ length: days }, (_, offset) => dayFolder(sessions, new Date(last - (days - 1 - offset) * DAY_MS)));
}

function dayFolder(root: string, day: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");

  return join(root, String(day.getUTCFullYear()), two(day.getUTCMonth() + 1), two(day.getUTCDate()));
}

function isRollout(file: string): boolean {
  return file.startsWith("rollout-") && file.endsWith(".jsonl");
}

function tokenCountOf(entry: Record<string, unknown>): CodexTokenCount | null {
  const payload = objectOf(entry.payload);

  if (entry.type !== "event_msg" || payload.type !== "token_count" || !payload.rate_limits) {
    return null;
  }

  const at = typeof entry.timestamp === "string" ? new Date(entry.timestamp) : new Date(0);

  return { rateLimits: payload.rate_limits, at: Number.isFinite(at.getTime()) ? at : new Date(0) };
}
