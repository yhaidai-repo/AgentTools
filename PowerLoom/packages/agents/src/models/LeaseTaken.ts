/** A lease taken, or who holds it and whether the wait ended because the waiting run was stopped. */
export type LeaseTaken = { ok: true } | { ok: false; holder: string; stopped: boolean };
