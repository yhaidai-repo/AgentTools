// The reassurance a delete or close in PowerLoom ends with, as a sentence of its own: a vault without Azure DevOps has none to leave unchanged.
export function adoUnchangedNote(hasAdo: boolean): string {
  return hasAdo ? " Azure DevOps is not changed." : "";
}
