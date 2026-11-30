/** How much room the one-row bar must have to spare before a wrapped bar goes back to one row, so a width at the edge doesn't flicker. */
export const BAR_UNWRAP_SLACK = 8;

/**
 * Whether the top bar wraps its page links onto a row of their own. It is measured on one row: `navOverflow` is how far the
 * links run past their box (scrollWidth - clientWidth) and `slack` the room the bar leaves in the window. A bar that wrapped
 * stays wrapped until it fits with BAR_UNWRAP_SLACK to spare.
 */
export function barNeedsWrap(wasWrapped: boolean, navOverflow: number, slack: number): boolean {
  const fitsOneRow = navOverflow <= 0 && (!wasWrapped || slack >= BAR_UNWRAP_SLACK);

  return !fitsOneRow;
}
