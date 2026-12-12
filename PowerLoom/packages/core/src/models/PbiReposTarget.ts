// A step that changes which repos a PBI uses: the rows of the repos form are the current ones, plus `add`, minus `remove`.
export interface PbiReposTarget {
  setting: "pbi.repos";
  adoId: number;
  add: string[];
  remove: string[];
}
