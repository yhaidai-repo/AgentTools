export type DropdownAlign = "left" | "right";

/** The side of its button a menu opens to, so it stays inside the viewport: the wanted side, unless the menu does not fit there and fits on the other. */
export function fittingAlign(wanted: DropdownAlign, button: { left: number; right: number }, menuWidth: number, viewportWidth: number, edgeGap = 0): DropdownAlign {
  const other: DropdownAlign = wanted === "left" ? "right" : "left";
  const fits = (align: DropdownAlign) => (align === "right" ? button.right - menuWidth >= edgeGap : button.left + menuWidth <= viewportWidth - edgeGap);

  return fits(wanted) || !fits(other) ? wanted : other;
}

export const MENU_EDGE_GAP = 12;
const MENU_OFFSET = 10;
const MENU_LEAST_HEIGHT = 120;

export interface MenuHeightFit {
  /** The menu opens above its button instead of under it. */
  up: boolean;
  /** How tall it may be so it stays on screen; it scrolls inside itself beyond that. */
  maxHeight: number;
}

/**
 * Under the button when the whole menu fits there; otherwise on the side with more room, scrolling inside itself when even that is short.
 * `topLimit` is where the visible area starts (under a top bar), and `scale` how much the page scales the button and its menu
 * (a canvas zoom): sizes are compared on screen and maxHeight is returned in the menu's own pixels.
 */
export function fittingVertical(button: { top: number; bottom: number }, contentHeight: number, viewportHeight: number, topLimit = 0, scale = 1): MenuHeightFit {
  const below = Math.floor(viewportHeight - button.bottom - MENU_OFFSET - MENU_EDGE_GAP);
  const above = Math.floor(button.top - topLimit - MENU_OFFSET - MENU_EDGE_GAP);
  const up = contentHeight * scale > below && above > below;
  const room = up ? above : below;

  return { up, maxHeight: Math.max(MENU_LEAST_HEIGHT, Math.floor(room / scale)) };
}

/** A menu that scrolls inside itself keeps the wheel, drag and pan of a canvas behind it (React Flow's nowheel, nopan, nodrag) from reaching the canvas. */
export function dropdownMenuClass(align: DropdownAlign, scrollsInside: boolean, up: boolean): string {
  return ["dropdown-menu", `align-${align}`, scrollsInside ? "nowheel nopan nodrag" : "", up ? "opens-up" : ""].filter(Boolean).join(" ");
}
