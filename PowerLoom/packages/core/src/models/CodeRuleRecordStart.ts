// Where a `### <ID>` record starts in a code rules note, with its heading match and the category section it sits in.
export interface CodeRuleRecordStart {
  heading: RegExpExecArray;
  start: number;
  category: string;
}
