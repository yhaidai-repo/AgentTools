import type { LogRetentionField } from "./LogRetentionField";

// One PowerLoom-wide log keep period in a cleanup area's row: the setting it saves and the sentence its select completes.
export interface LogRetentionPeriod {
  field: LogRetentionField;
  sentence: string;
}
