/** What a pipeline's header can do; the workspace answers each one for the pipeline it names. */
export interface PipelineActions {
  rename(id: string, name: string): void;
  save(id: string): void;
  run(id: string): void;
  openSchedules(id: string): void;
  toggleCollapsed(id: string): void;
  remove(id: string): void;
  focus(id: string): void;
}
