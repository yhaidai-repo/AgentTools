/** A repo DevHub builds from the checkout on the PC the task names, as it is (uncommitted edits included): the catalog repo name and the checkout's PC path. */
export interface PcCheckoutBuild {
  repo: string;
  hostPath: string;
}
