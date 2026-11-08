// A foreign key that prunes a table's rows: a row stays only when its parent row (in table `parent`) stays.
export interface ParentLink {
  parent: string;
  pairs: { child: string; parent: string }[];
}
