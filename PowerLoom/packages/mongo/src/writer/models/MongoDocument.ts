// A document of an operation, as an agent writes it: plain JSON, with Extended JSON for what JSON cannot say ({ "$oid": "…" }, { "$date": "…" }).
export type MongoDocument = Record<string, unknown>;
