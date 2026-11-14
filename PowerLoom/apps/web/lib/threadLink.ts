const ADO_PULL_REQUEST = /\/pullrequest\/\d+/;

// Where one thread of an Azure DevOps pull request opens: the PR's url with the thread's discussion. Null for a review whose url
// is not an Azure DevOps pull request (a branch review, a local one, GitHub), where reviewers' threads don't come from.
export function adoThreadUrl(prUrl: string | null, threadId: number): string | null {
  if (!prUrl || !ADO_PULL_REQUEST.test(prUrl)) {
    return null;
  }

  return `${prUrl}${prUrl.includes("?") ? "&" : "?"}discussionId=${threadId}`;
}
