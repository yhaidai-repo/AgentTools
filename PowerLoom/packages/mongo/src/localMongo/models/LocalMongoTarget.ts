// A Local Mongo connection string after the host check: the string to connect with (the very one that was checked, with the
// driver held to the one server) and that server's host, or why the string may not be used.
export type LocalMongoTarget = { ok: true; connectionString: string; host: string } | { ok: false; message: string };
