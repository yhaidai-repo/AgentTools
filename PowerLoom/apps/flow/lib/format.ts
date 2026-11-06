export function formatTime(iso: string | null): string {
  if (!iso) return "–";

  return new Date(iso).toLocaleString(undefined, { dateStyle: "short", timeStyle: "medium" });
}

/** The node's task title from its template: `{agent}`, `{kind}` and `{flow}` are filled in. */
export function fillTitle(template: string, values: { agent: string; kind: string; flow: string }): string {
  return template.replace(/\{(agent|kind|flow)\}/g, (_match, key: keyof typeof values) => values[key]);
}

/** A run's or a station's time: 45 s, 12 min, 1 h 5 min. */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);

  if (minutes < 1) {
    return `${Math.round(seconds)} s`;
  }

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
