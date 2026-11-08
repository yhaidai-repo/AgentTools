// How much of one table a snapshot copies: `none` = schema only, `all` = every row that survives its foreign keys,
// `filtered` = the rows `where` keeps, then the same foreign-key pruning.
export interface TableRule {
  mode: "none" | "all" | "filtered";
  where?: string;
}
