// What typing into a chip field gave: the chips now, the text left in the entry (what could not be added) and why.
export interface ChipsAdded {
  chips: string[];
  rest: string;
  problem: string | null;
}
