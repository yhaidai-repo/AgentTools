// What saving a repo's test-case folder key says: the folder the notes now go to, or that the repo's own name is used again.
export function savedFolderMessage(folder: string | null, repoName: string): string {
  return folder === null ? `Saved. Test cases are kept under ${repoName}.` : `Saved. Test cases are kept under ${folder}.`;
}
