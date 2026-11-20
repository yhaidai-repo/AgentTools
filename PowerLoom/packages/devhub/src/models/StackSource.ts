// A commit of a repo that DevHub imported from a bundle: the stack builds the repo from it, not from a checkout of the PC.
export interface StackSource {
  repo: string;
  sha: string;
}
