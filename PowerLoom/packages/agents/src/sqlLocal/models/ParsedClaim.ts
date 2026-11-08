// What a logged claim request says.
export interface ParsedClaim {
  name: string;
  minutes: number;
  until: Date;
  owner: string;
  note: string;
}
