export function deadLetterCountText(count: number): string {
  return count === 1 ? "1 dead letter" : `${count} dead letters`;
}
