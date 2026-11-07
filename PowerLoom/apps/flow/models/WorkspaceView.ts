/** What the viewer has done to the canvas without changing a flow: which pipelines are collapsed, or dimmed by the search. */
export interface WorkspaceView {
  collapsed: ReadonlySet<string>;
  /** The pipelines to dim (the search's non-matches); empty when there is no search. */
  dimmed: ReadonlySet<string>;
}
