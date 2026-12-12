// The address an app serves one recording file at: the run's page address plus /recordings/<case>/<file>.
export function recordingHref(runHref: string, recording: { caseName: string; file: string }): string {
  const fileParts = recording.file.split("/").map(encodeURIComponent);

  return `${runHref}/recordings/${encodeURIComponent(recording.caseName)}/${fileParts.join("/")}`;
}
