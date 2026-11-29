// One measurement of a part of the sandbox's disk use. `unseen` says why the part could not be measured (the megabytes are then at least that), `hidden` why the sandbox
// itself keeps data out of the measurement; both null when it saw everything.
export interface DiskPart {
  megabytes: number;
  unseen: string | null;
  hidden: string | null;
}
