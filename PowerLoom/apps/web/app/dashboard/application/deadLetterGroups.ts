import type { DeadLetter } from "@/lib/deadLetters";
import type { SystemStatus } from "@/lib/systemStatus";

export interface DeadLetterGroup {
  summary: string;
  letters: DeadLetter[];
  /** Every dead letter of this kind PowerLoom holds; `letters` is only the loaded sample. */
  total: number;
}

export type DeadLetterKind = SystemStatus["messaging"]["deadLetterKinds"][number];

type Summarized = Pick<DeadLetter, "messageType" | "exceptionType" | "exceptionMessage">;

const SAGA_CONFLICT = "SagaConcurrencyException";
const SAGA_NAME = /\b(\w+Saga)\b/;

// One plain line for what went wrong, so ten copies of a raw exception read as one problem. A kind this does not know
// is named by its exception and the message that failed; the raw text stays in the details.
export function summarizeDeadLetter(letter: Summarized): string {
  const exception = shortName(letter.exceptionType);

  if (exception === SAGA_CONFLICT) {
    const saga = SAGA_NAME.exec(letter.exceptionMessage ?? "")?.[1];

    return saga ? `Run state changed twice at once (${saga})` : "Run state changed twice at once";
  }

  if (!exception && !letter.messageType) {
    return "Other errors";
  }

  return exception ? `${humanize(exception)} while handling ${letter.messageType}` : `Failed while handling ${letter.messageType}`;
}

// Letters with the same summary, newest group first; the letters keep the order they came in. The total of a group is the
// database's count per cause (`kinds`), never fewer than the letters loaded; without it, the letters loaded. A cause the
// database counts but none of the loaded letters has (older than the latest ones) is a group of its own without letters, so the
// groups always add up to the total.
export function groupDeadLetters(letters: DeadLetter[], kinds: DeadLetterKind[] = []): DeadLetterGroup[] {
  const groups = new Map<string, DeadLetter[]>();

  for (const letter of letters) {
    const summary = summarizeDeadLetter(letter);

    groups.set(summary, [...(groups.get(summary) ?? []), letter]);
  }

  const loaded = [...groups].map(([summary, grouped]) => ({ summary, letters: grouped, total: Math.max(grouped.length, countOfKinds(kinds, summary)) }));

  return [...loaded, ...unloadedGroups(kinds, new Set(groups.keys()))];
}

function summaryOfKind(kind: DeadLetterKind): string {
  return summarizeDeadLetter({ messageType: kind.messageType, exceptionType: kind.exceptionType, exceptionMessage: kind.saga });
}

function countOfKinds(kinds: DeadLetterKind[], summary: string): number {
  return kinds.filter((kind) => summaryOfKind(kind) === summary).reduce((sum, kind) => sum + kind.count, 0);
}

function unloadedGroups(kinds: DeadLetterKind[], loaded: Set<string>): DeadLetterGroup[] {
  const summaries = [...new Set(kinds.map(summaryOfKind))].filter((summary) => !loaded.has(summary));

  return summaries.map((summary) => ({ summary, letters: [], total: countOfKinds(kinds, summary) })).sort((a, b) => b.total - a.total);
}

function shortName(type: string | null): string {
  return type?.split(".").at(-1) ?? "";
}

function humanize(exception: string): string {
  const words = exception.replace(/Exception$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

  return words ? `${words[0].toUpperCase()}${words.slice(1)} error` : "Error";
}
