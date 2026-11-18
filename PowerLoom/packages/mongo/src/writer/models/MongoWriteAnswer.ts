import type { MongoExecution } from "./MongoExecution";

// An execution, or why nothing was changed: `refused` = a guard said no before anything ran, `denied` = the server refused the login.
export type MongoWriteAnswer = { ok: true; execution: MongoExecution } | { ok: false; message: string; refused?: boolean; denied?: boolean };
