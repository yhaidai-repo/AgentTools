// A bit column arrives as a boolean, a number or text, depending on the driver.
export function flagOf(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}
