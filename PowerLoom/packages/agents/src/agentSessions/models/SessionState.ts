// running: a message is being worked on; waiting: it answered and the conversation can go on; done: it answered but its
// conversation was not kept; failed: its last message got no answer (it can still be sent another); stopped: ended for good.
export type SessionState = "running" | "waiting" | "done" | "failed" | "stopped";
