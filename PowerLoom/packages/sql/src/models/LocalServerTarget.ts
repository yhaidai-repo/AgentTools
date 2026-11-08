import type sql from "mssql";

// A Local SQL connection string after the host check: the driver config to connect with (the very one that was
// checked) and its host, or why the string may not be written to.
export type LocalServerTarget = { ok: true; config: sql.config; host: string } | { ok: false; message: string };
