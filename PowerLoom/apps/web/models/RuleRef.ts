// A code rule a review added or cited, as the review page links it: its id, where it sits in the vault note (category
// is null when the note could not be read) and the note's path (null when the review names none).
export interface RuleRef {
  id: string;
  category: string | null;
  scope: "repo" | "global";
  path: string | null;
}
