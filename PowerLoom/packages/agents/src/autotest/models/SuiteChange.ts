// What a run's save did to the repo's suite, for the report's Suite changes section.
export interface SuiteChange {
  kind: "added" | "changed" | "refused";
  /** `<repo folder>/CASE-nnn`; null for a refused case. */
  id: string | null;
  title: string;
  /** The change's reason, or why the case was refused. */
  reason: string | null;
}
