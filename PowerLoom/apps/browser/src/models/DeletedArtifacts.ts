// What a cleanup removed (or, in a dry run, would remove) of an owner's recordings.
export interface DeletedArtifacts {
  owner: string;
  files: number;
  bytes: number;
  dryRun: boolean;
}
