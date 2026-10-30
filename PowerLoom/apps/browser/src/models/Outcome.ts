// An expected failure (no such case, a refused name, a full service) is a value with its HTTP status, not a throw.
export type Outcome<T> = { ok: true; value: T } | { ok: false; status: number; reason: string };
