// One short hash per schema object of a database, keyed by what it is and its name (`table dbo.Account`, `indexes
// dbo.Account`, `procedure dbo.GetAccount`): two fingerprints differ exactly where the schema changed.
export type SchemaFingerprint = Record<string, string>;
