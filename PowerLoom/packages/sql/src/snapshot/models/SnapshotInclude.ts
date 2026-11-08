// Tables a snapshot copies rows of. `tables` are `schema.table` patterns (`*` matches any text); `where` limits the rows
// of every table they match to a T-SQL predicate on that table's own columns. The last include that matches a table wins.
export interface SnapshotInclude {
  tables: string[];
  where?: string;
}
