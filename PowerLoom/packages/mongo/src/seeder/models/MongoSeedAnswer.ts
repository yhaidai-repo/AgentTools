import type { MongoSeedExecution } from "./MongoSeedExecution";

// An execution, or why nothing was copied: `refused` = a guard said no before anything ran, `denied` = a server refused a login.
export type MongoSeedAnswer = { ok: true; execution: MongoSeedExecution } | { ok: false; message: string; refused?: boolean; denied?: boolean };
