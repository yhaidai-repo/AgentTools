/** The work tree's files over a snapshot's size limit: `skip` is every one of them (never added), `leftOut` the ones that are edits, for the reader to be told. */
export interface OversizedEdits {
  skip: string[];
  leftOut: string[];
}
