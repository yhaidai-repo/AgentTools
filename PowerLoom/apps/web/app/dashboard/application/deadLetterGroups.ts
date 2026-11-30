import type { DeadLetter } from "@/lib/deadLetters";

export interface DeadLetterGroup {
  summary: string;
  letters: DeadLetter[];
}

const SAGA_CONFLICT = "SagaConcurrencyException";
const SAGA_NAME = /\b(\w+Saga)\b/;

// One plain line for what went wrong, so ten copies of a raw exception read as one problem. A kind this does not know
// is named by its exception and the message that failed; the raw text stays in the details.
export function summarizeDeadLetter(letter: DeadLetter): string {
  const exception = shortName(letter.exceptionType);

  if (exception === SAGA_CONFLICT) {
    const saga = SAGA_NAME.exec(letter.exceptionMessage ?? "")?.[1];

    return saga ? `Run state changed twice at once (${saga})` : "Run state changed twice at once";
  }

  return exception ? `${humanize(exception)} while handling ${letter.messageType}` : `Failed while handling ${letter.messageType}`;
}

// Letters with the same summary, newest group first; the letters keep the order they came in.
export function groupDeadLetters(letters: DeadLetter[]): DeadLetterGroup[] {
  const groups = new Map<string, DeadLetter[]>();

  for (const letter of letters) {
    const summary = summarizeDeadLetter(letter);

    groups.set(summary, [...(groups.get(summary) ?? []), letter]);
  }

  return [...groups].map(([summary, grouped]) => ({ summary, letters: grouped }));
}

function shortName(type: string | null): string {
  return type?.split(".").at(-1) ?? "";
}

function humanize(exception: string): string {
  const words = exception.replace(/Exception$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

  return words ? `${words[0].toUpperCase()}${words.slice(1)} error` : "Error";
}
