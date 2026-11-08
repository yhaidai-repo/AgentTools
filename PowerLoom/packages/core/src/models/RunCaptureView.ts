// A VaultCapture result of a run: a created or appended draft, or the module's reasons for rejecting it.
export interface RunCaptureView {
  id: number;
  name: string;
  status: string;
  filePath: string | null;
  errors: string[];
}
