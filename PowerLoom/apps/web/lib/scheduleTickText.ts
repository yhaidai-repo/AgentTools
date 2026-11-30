const WAITING = /^(\S+) still waits; no new task$/;
const CREATED = /^(\S+) created$/;
const REFUSED = /^no task: /;

/** What a schedule's last tick did, in plain words: "waiting for VR-006", "created VR-007", or the reason none was made. */
export function tickResultText(result: string | null): string {
  if (!result) {
    return "";
  }

  return result.replace(WAITING, "waiting for $1").replace(CREATED, "created $1").replace(REFUSED, "");
}
