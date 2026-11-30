// An edit of the user's that a deploy replaced with a newer shipped version: what it was, where its old version is kept
// ("saved in history", "saved as a revision", "not kept"), the Management page that shows it (relative to that app) and when.
export interface ReplacedEdit {
  label: string;
  kept: string;
  href: string;
  at: string;
}
