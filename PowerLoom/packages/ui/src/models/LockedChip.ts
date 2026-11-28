// A chip shown in a chip field that can't be removed there, with where it comes from (e.g. ".env").
export interface LockedChip {
  value: string;
  note: string;
}
