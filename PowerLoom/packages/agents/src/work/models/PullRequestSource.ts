// An active pull request of a PBI: its id, the repo it is in and the branch it comes from.
export interface PullRequestSource {
  id: number;
  repoName: string;
  branch: string;
}
