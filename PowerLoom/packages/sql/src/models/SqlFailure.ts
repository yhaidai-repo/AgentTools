import type { SqlAnswer } from "./SqlAnswer";

// A statement or script that did not run or did not finish, as the agent is told (the failure side of SqlAnswer).
export type SqlFailure = Extract<SqlAnswer, { ok: false }>;
