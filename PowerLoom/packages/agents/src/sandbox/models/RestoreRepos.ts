// The repos of the cache a restore sends: the one restored and the siblings beside it.
export interface RestoreRepos {
  cacheRoot: string;
  repo: string;
  siblings: string[];
}
