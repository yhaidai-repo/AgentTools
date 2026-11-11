import { textLines } from "@powerloom/core";

// A task's text is one instruction (plan AB): the done-when is its last paragraph, not acceptance criteria of its own. A
// goal that already holds the line keeps it once, as the migration's fold does.
export function bodyWithDoneWhen(goal: string, doneWhen: string): string {
  const doneWhenLine = `Done when: ${doneWhen}`;

  if (textLines(goal).includes(doneWhenLine)) {
    return goal;
  }

  return `${goal}\n\n${doneWhenLine}`;
}
