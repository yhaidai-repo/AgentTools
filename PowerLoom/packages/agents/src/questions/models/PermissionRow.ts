export interface PermissionRow {
  status: string;
  /** Who the stored form answer names; null without one. */
  answeredBy: string | null;
  choice: string | null;
}
