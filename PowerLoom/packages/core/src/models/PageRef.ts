export type PageRefKind = "task" | "run" | "execution" | "pbi" | "review";

export interface PageRef {
  kind: PageRefKind;
  key: string;
}
