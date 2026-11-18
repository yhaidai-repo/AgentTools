// An initialised submodule of a cached clone whose files go into a sandbox copy.
export interface SubmoduleCopy {
  /** The submodule's folder in the repo, with `/` separators. */
  path: string;
  /** The commit the clone's checkout pins for it. */
  commit: string;
  /** The submodule's git dir in the clone, where the commit's files are read from. */
  gitDir: string;
  /** Files of the commit that stay out of the copy: a secret by name or text, a link, or too big to scan. */
  leftOut: string[];
  /** What `git archive` writes: the commit, or a tree of it without the left-out files. */
  tree: string;
}
