export function traceCountLabel(shown: number, total: number): string {
  return shown < total ? `last ${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} events` : `${shown} events`;
}
