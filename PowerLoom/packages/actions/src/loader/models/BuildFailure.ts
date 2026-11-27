export interface BuildFailure {
  ok: false;
  error: string;
  /** The same folder and toolchain would fail again, so the failure is cached. */
  lasting: boolean;
}
