/** A commit the runner would not make because it carried a run's working files (agentFilesRefusal). The message says which
 *  and what to do; nothing was committed. */
export class CommitRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommitRefusedError";
  }
}
