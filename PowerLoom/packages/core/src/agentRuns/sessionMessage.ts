const OPEN = "<agent-session-message>";
const CLOSE = "</agent-session-message>";

/** What a worker reads first: the caller's message, framed so the worker knows another agent is asking. */
export function wrapSessionMessage(asker: string, message: string): string {
  return [OPEN, `From the agent "${asker}", in a live session with you. Record what you have early with write_result (status partial), then call it again with the final answer: each call replaces the last. Its first line is the answer in one sentence, the rest is what the asker needs to check it.`, "", message, CLOSE].join("\n");
}

/** The caller's own words back out of an agent session run's first message (the run page lists them); the whole text when it isn't framed. */
export function sessionMessageOf(firstMessage: string): string {
  const start = firstMessage.indexOf(OPEN);
  const end = firstMessage.lastIndexOf(CLOSE);

  if (start < 0 || end < start) {
    return firstMessage;
  }

  const inside = firstMessage.slice(start + OPEN.length, end).trim();
  const blank = inside.indexOf("\n\n");

  return blank < 0 ? inside : inside.slice(blank + 2).trim();
}

/** The first line of an answer, for lists. */
export function summaryOf(body: string): string {
  const first = body.split("\n").find((line) => line.trim().length > 0) ?? "";

  return first.replace(/^#+\s*/, "").trim();
}
