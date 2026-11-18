import type { RestoreStep } from "./RestoreStep";

// A restore checked before its container starts: where the tar is extracted, where in the copy it runs, and the packages it adds first.
// `extractTo` is the repo's own folder, or the restore workspace when the tar holds the repo and its sibling repos side by side.
export interface PreparedRestore {
  repoRoot: string;
  extractTo: string;
  where: { folder: string; file: string | null };
  additions: RestoreStep[];
}
