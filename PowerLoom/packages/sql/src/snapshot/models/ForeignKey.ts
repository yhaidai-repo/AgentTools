// One foreign key: `child` and `parent` are `schema.table`, `columns` pair the child's column with the parent's.
export interface ForeignKey {
  id: number;
  child: string;
  parent: string;
  columns: { child: string; parent: string }[];
}
