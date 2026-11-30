/**
 * Whether the top bar wraps its page links onto a row of their own. It is measured on one row, with the bar's real room
 * (the window less its scrollbar): `navOverflow` is how far the links run past their box (scrollWidth - clientWidth). Wrapping
 * has no memory, so a window that gets wide enough returns to one row at once; measuring on one row each time keeps it from
 * flickering.
 */
export function barNeedsWrap(navOverflow: number): boolean {
  return navOverflow > 0;
}
