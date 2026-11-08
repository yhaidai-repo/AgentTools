import type { SqlLocalFailure } from "./SqlLocalFailure";

// An expected failure (a name that is invalid, an instance that is unknown, a script that fails) is a value, not a throw.
export type SqlLocalOutcome<T> = { ok: true; value: T } | SqlLocalFailure;
