// PowerLoom's answer to a call an agent run makes: the value, or why it refused. `status` is the HTTP status of a refusal (409: what the call
// expected has changed), null when PowerLoom did not answer at all.
export type PowerLoomAnswer<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; status: number | null };
