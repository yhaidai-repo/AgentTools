// Runs one read-only query and gives every row as an array of values: the planner's only way to reach a database.
export type SqlRunner = (text: string) => Promise<unknown[][]>;
