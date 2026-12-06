/** What a read-only chip says on a call that closes a loop: the words on the chip and, when they are cut short, the whole text for its tooltip. */
export interface LoopChipNote {
  text: string;
  title: string | null;
}
