"use client";

import { ClipboardFallback } from "./ClipboardFallback";
import type { useOpenChat } from "./useOpenChat";

// What a chat button says after it was pressed (or while it can't be): the reason it is disabled, a refusal, the notice,
// and the prompt to copy by hand.
export function ChatOutcome({ launch, problem }: { launch: ReturnType<typeof useOpenChat>; problem: string | null }) {
  const { message, notice, manual } = launch;

  return (
    <>
      {problem && <span className="muted">{problem}</span>}
      {message && <span className="result-error" role="alert">{message}</span>}
      {notice && <span role="status">{notice}</span>}
      {manual?.clipboardText && <ClipboardFallback launch={launch} />}
    </>
  );
}
