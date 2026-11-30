const RUN_ID = /^[1-9]\d*$/;

/** Management's page of a run (the Agents area has it), for the id of a link made in Flow's form, `/runs/<id>`; null for an id that is no run number. */
export function runPagePath(id: string): string | null {
  return RUN_ID.test(id) ? `/agents/runs/${id}` : null;
}
