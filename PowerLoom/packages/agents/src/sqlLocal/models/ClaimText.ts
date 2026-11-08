// What a claim request is written from.
export interface ClaimText {
  name: string;
  minutes: number;
  until: Date;
  owner: string;
  note?: string;
}
