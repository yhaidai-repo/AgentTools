// How one sensitive data type is found on a page: values with a shape by `patterns`, values without one by the `labels`
// beside them.
export interface SensitiveRule {
  patterns: RegExp[];
  labels: string[];
}
