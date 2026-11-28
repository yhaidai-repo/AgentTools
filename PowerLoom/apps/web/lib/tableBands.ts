// A table grouped into sections (a skill folder, a code-rules note), each made of category bands: the section is named once,
// above its first band, so no band or row repeats it.

export function startsSection<T>(bands: T[], index: number, sectionOf: (band: T) => string): boolean {
  return index === 0 || sectionOf(bands[index - 1]) !== sectionOf(bands[index]);
}

export function sectionSize<T extends { rows: unknown[] }>(bands: T[], section: string, sectionOf: (band: T) => string): number {
  return bands.filter((band) => sectionOf(band) === section).reduce((sum, band) => sum + band.rows.length, 0);
}

export function countText(count: number, noun: string): string {
  return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}
