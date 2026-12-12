// A step that changes which skills a PBI's agents use: the rows of the skills form are the current ones, plus `add`, minus `remove`.
export interface PbiSkillsTarget {
  setting: "pbi.skills";
  adoId: number;
  add: { name: string; reason: string }[];
  remove: string[];
}
