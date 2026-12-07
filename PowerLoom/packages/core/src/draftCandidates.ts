import { localItem, type PowerLoomDb } from "@powerloom/db";
import { frontmatterValue, type ScannedNote, type VaultIndex } from "@powerloom/vault";
import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type { DraftCandidate } from "./models/DraftCandidate";
import type { DraftTaskRow } from "./models/DraftTaskRow";
import type { VaultReviewOptions } from "./models/VaultReviewOptions";

const DAY_MS = 24 * 60 * 60 * 1000;
// The vault rule (POWERLOOM.md "Vault notes PowerLoom reads"): a draft older than this needs a verdict.
const VERDICT_AFTER_DAYS = 14;
const UNFINISHED_TASK: readonly string[] = ["open", "in-progress", "blocked"];

// The drafts that wait for a person: PowerLoom's draft scan marked it stuck (after its one retry, or left before retries
// began), or it is older than the vault rule allows with no merge task open. One with a finding about it that is open (or closed within the review period)
// is left out.
export async function draftCandidates(db: PowerLoomDb, index: VaultIndex, options: VaultReviewOptions): Promise<DraftCandidate[]> {
  const drafts = index.notes.filter((note) => note.path.startsWith("draft/"));

  if (drafts.length === 0) {
    return [];
  }

  const tasks = await draftTasks(db, index.vault, drafts);
  const reported = await reportedPaths(db, index.vault, drafts, options);

  return drafts
    .filter((note) => !reported.has(note.path))
    .flatMap((note) => candidateOf(note, tasks.filter((task) => isTaskOf(task, note)), options));
}

function candidateOf(note: ScannedNote, tasks: DraftTaskRow[], options: VaultReviewOptions): DraftCandidate[] {
  const captured = frontmatterValue(note.content, "captured");
  const found = { path: note.path, title: note.title, captured };
  const stuck = tasks.find((task) => task.stuck !== null);

  // A blocked task that was marked stuck gave up; any other unfinished one may still merge the draft.
  if (stuck && !tasks.some((task) => task.status === "open" || task.status === "in-progress")) {
    return [{ ...found, reason: stuck.notRetried ? "draft left before retries began" : "draft stuck after retry", taskIds: stuck.stuck! }];
  }

  if (tasks.some((task) => UNFINISHED_TASK.includes(task.status)) || !isOverdue(captured, note, options)) {
    return [];
  }

  return [{ ...found, reason: "older than 14 days", taskIds: [] }];
}

function isOverdue(captured: string, note: ScannedNote, options: VaultReviewOptions): boolean {
  const since = Date.parse(captured) || note.mtime.getTime();

  return options.now.getTime() - since > VERDICT_AFTER_DAYS * DAY_MS;
}

// The draft's identity across renames, as PowerLoom's ItemKeys.VaultDraftKey builds it.
function keyOf(note: ScannedNote): string {
  const captureId = frontmatterValue(note.content, "captureId");

  return captureId ? `draft:${captureId}` : `${note.name}:${frontmatterValue(note.content, "captured")}`;
}

function isTaskOf(task: DraftTaskRow, note: ScannedNote): boolean {
  if (task.draftKey) {
    return task.draftKey === keyOf(note);
  }

  return task.draft === note.name && task.captured === frontmatterValue(note.content, "captured");
}

function draftTasks(db: PowerLoomDb, vault: string, drafts: ScannedNote[]): Promise<DraftTaskRow[]> {
  const draftKey = sql<string | null>`${localItem.data}->>'draftKey'`;
  const draft = sql<string | null>`${localItem.data}->>'draft'`;

  return db
    .select({ id: localItem.id, status: localItem.status, draftKey, draft, captured: sql<string | null>`${localItem.data}->>'captured'`, stuck: sql<string[] | null>`${localItem.data}->'draftStuck'`, notRetried: sql<boolean | null>`(${localItem.data}->>'draftNotRetried')::boolean` })
    .from(localItem)
    .where(and(eq(localItem.kind, "docs"), eq(localItem.vault, vault), or(inArray(draftKey, drafts.map(keyOf)), inArray(draft, drafts.map((note) => note.name)))));
}

async function reportedPaths(db: PowerLoomDb, vault: string, drafts: ScannedNote[], options: VaultReviewOptions): Promise<Set<string>> {
  const recheckFrom = new Date(options.now.getTime() - options.staleDays * DAY_MS);
  const paths = sql.join(drafts.map((note) => sql`${note.path}`), sql`, `);
  const rows = await db
    .select({ evidence: sql<string[]>`${localItem.data}->'evidence'` })
    .from(localItem)
    .where(and(eq(localItem.kind, "finding"), eq(localItem.vault, vault), or(isNull(localItem.closedAt), gte(localItem.closedAt, recheckFrom)), sql`${localItem.data}->'evidence' ?| array[${paths}]`));

  return new Set(rows.flatMap((row) => row.evidence));
}
