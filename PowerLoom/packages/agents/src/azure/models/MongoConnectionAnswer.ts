// A connection string to read with, or why there is none: `denied` = the sign-in or the key was refused, `refused` = a guard
// (the Local Mongo host check) said no.
export type MongoConnectionAnswer = { ok: true; connectionString: string } | { ok: false; message: string; denied?: boolean; refused?: boolean };
