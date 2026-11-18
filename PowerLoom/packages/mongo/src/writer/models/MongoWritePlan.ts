import type { MongoOperation } from "./MongoOperation";

// A call that passed every guard: the string to connect with (the one the host check returned) and the operations to run.
export type MongoWritePlan = { ok: true; connectionString: string; operations: MongoOperation[] } | { ok: false; message: string };
