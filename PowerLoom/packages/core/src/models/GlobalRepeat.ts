// A repo rule that repeats a global one: the repo rule's id and title, the global rule's, and whether the wording is the same (not only close).
export interface GlobalRepeat {
  id: string;
  title: string;
  globalId: string;
  globalTitle: string;
  exact: boolean;
}
