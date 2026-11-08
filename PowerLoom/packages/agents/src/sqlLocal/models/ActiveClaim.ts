// A claim on a server that has not been released or run out: who holds it (the run or chat session owner), until when, and why.
export interface ActiveClaim {
  owner: string;
  until: Date;
  note: string;
}
