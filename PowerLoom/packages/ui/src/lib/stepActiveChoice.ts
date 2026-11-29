/** The choice an arrow key moves to in a list of `count` choices, none (-1) before the first move; the other keys keep it. */
export function stepActiveChoice(key: string, active: number, count: number): number {
  if (count === 0) {
    return -1;
  }

  if (key === "ArrowDown") {
    return (active + 1) % count;
  }

  return key === "ArrowUp" ? (active <= 0 ? count - 1 : active - 1) : active;
}
