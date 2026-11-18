import type { SessionFailure } from "./SessionFailure";
import type { SessionReply } from "./SessionReply";

export type SessionAnswer = { ok: true; reply: SessionReply } | { ok: false; failure: SessionFailure };
