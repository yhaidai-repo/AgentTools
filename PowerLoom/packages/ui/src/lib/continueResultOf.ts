import type { ChatLaunch, Outcome } from "@powerloom/core";
import type { ContinueResult } from "../models/ContinueResult";

export function continueResultOf(opened: Outcome<ChatLaunch>): ContinueResult {
  return opened.ok ? { ok: true, message: "Opening the chat…", link: opened.value.url, clipboardText: opened.value.clipboardText } : { ok: false, message: opened.error, link: null };
}
