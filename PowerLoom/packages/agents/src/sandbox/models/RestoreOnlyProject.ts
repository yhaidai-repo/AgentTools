export interface RestoreOnlyProject {
  /** The stand-in project file. */
  text: string;
  /** The package references left out because their values could not be accepted. */
  droppedPackages: number;
  /** The ProjectReference paths left out, as the project wrote them. */
  refusedReferences: string[];
}
