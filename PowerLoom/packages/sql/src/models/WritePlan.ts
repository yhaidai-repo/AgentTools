import type sql from "mssql";

// A script cleared to run: the checked driver config of a local server, and the script's batches in order. Or why it
// is refused, before anything connects.
export type WritePlan = { ok: true; config: sql.config; batches: string[] } | { ok: false; message: string };
