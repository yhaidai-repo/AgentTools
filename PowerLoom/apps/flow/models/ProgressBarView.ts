/** The bar under an execution card's header: the share of finished steps and how it is coloured. */
export interface ProgressBarView {
  percent: number;
  tone: "running" | "done" | "dim";
}
