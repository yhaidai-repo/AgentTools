// What a bundle holds: the repo it is of, the commit it ends at (`sha`) and the commit it starts after (`base`, which the PC's checkout of the repo must have).
export interface SourceBundle {
  repo: string;
  base: string;
  sha: string;
}
