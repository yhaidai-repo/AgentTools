// What one restore call names: the repo, the solution, project or folder of it to restore, and the sibling repos that come in the same tar next to it
// (the tar then holds the repo's folder and each sibling's, side by side, and is extracted into the restore workspace instead of the repo's folder).
export interface RestoreRequest {
  repo: string;
  target: string;
  siblings?: string[];
}
