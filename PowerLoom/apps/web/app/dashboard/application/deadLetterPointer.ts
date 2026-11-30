// The System line only points at the Dead letters card of this page, which holds the count and the list.
export function deadLetterPointer(deadLetters: number): string {
  return `${deadLetters} dead ${deadLetters === 1 ? "letter" : "letters"} below`;
}
