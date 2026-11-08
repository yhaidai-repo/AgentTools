// One table after a snapshot load: the rows the snapshot says it has and the rows now in it.
export interface SqlTableLoad {
  table: string;
  expected: number;
  loaded: number;
}
