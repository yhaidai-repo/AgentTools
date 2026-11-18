/** One warning or error a check printed, as the review reports it: `path` is relative to the repo's root, `line` 0 when the tool named none. */
export interface CheckFinding {
  path: string;
  line: number;
  severity: "warning" | "error";
  /** The tool's own code for the rule (`CS0168`, `TS2322`, `-Wunused`); empty when it printed none. */
  id: string;
  message: string;
}
