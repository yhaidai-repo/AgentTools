"use client";

import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type DropdownAlign, dropdownMenuClass, fittingAlign, fittingVertical, MENU_EDGE_GAP, type MenuHeightFit } from "../lib/dropdownAlign";

interface DropdownProps {
  /** What the button shows (the current choice). */
  trigger: ReactNode;
  /** The button's accessible name, when the trigger alone doesn't say what it picks. */
  label: string;
  align?: DropdownAlign;
  /** A framed pill button (a filter on a page) rather than the bare one of the top menu. */
  pill?: boolean;
  /** The chevron after the trigger; false for an icon-only menu (a card's ⋯). */
  chevron?: boolean;
  /** The menu is as tall as the room under it and scrolls inside itself, so its last row can always be reached (a menu with settings). */
  scrollsInside?: boolean;
  /** The items; a function gets `close` and keeps the menu open on clicks inside (a search box, a list). */
  children: ReactNode | ((close: () => void) => ReactNode);
}

// One dropdown look for every picker (user, 2026-10-18: no unstyled system lists): an opaque menu under its button;
// a click inside picks and closes it, a click outside or Escape closes it. The menu opens to the side that keeps it on screen.
export function Dropdown({ trigger, label, align = "left", pill = false, chevron = true, scrollsInside = false, children }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const shownAlign = useFittingAlign(open, align, root, menu);
  const fit = useFittingHeight(open && scrollsInside, root, menu);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  // Picking an item closes the menu and keeps the focus on its button, so what the pick opens (a window) gives the focus back to it.
  const closeOnPick = useCallback(() => {
    setOpen(false);
    triggerButton.current?.focus();
  }, []);

  useCloseOnOutside(open, root, close);

  return (
    <div className="dropdown" ref={root}>
      <button ref={triggerButton} type="button" className={`dropdown-trigger${pill ? " pill" : ""}${chevron ? "" : " icon-only"}`} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        {trigger}
        {chevron && <Chevron />}
      </button>
      {open && (
        <div ref={menu} className={dropdownMenuClass(shownAlign, scrollsInside, fit?.up === true)} style={fit === null ? undefined : { maxHeight: fit.maxHeight, overflowY: "auto" }} role="menu" onClick={typeof children === "function" ? undefined : closeOnPick}>
          {typeof children === "function" ? children(closeOnPick) : children}
        </div>
      )}
    </div>
  );
}

// The wanted side first; once the menu is drawn it is measured, and it moves to the other side when it would leave the screen.
function useFittingAlign(open: boolean, wanted: DropdownAlign, root: RefObject<HTMLDivElement | null>, menu: RefObject<HTMLDivElement | null>): DropdownAlign {
  const [fitted, setFitted] = useState<DropdownAlign>(wanted);

  useLayoutEffect(() => {
    if (open && root.current && menu.current) {
      setFitted(fittingAlign(wanted, root.current.getBoundingClientRect(), menu.current.offsetWidth * screenScale(root.current), document.documentElement.clientWidth, MENU_EDGE_GAP));
    }
  }, [open, wanted, root, menu]);

  return open ? fitted : wanted;
}

// Measured once the menu is drawn, and again when the window changes size (the menu stays open: a resize only moves it).
function useFittingHeight(isOn: boolean, root: RefObject<HTMLDivElement | null>, menu: RefObject<HTMLDivElement | null>): MenuHeightFit | null {
  const [fit, setFit] = useState<MenuHeightFit | null>(null);

  useLayoutEffect(() => {
    if (!isOn || !root.current || !menu.current) {
      return;
    }

    const refit = () => setFit(fittingVertical(root.current!.getBoundingClientRect(), menu.current!.scrollHeight, window.innerHeight, barBottom(), screenScale(root.current!)));

    refit();
    window.addEventListener("resize", refit);

    return () => window.removeEventListener("resize", refit);
  }, [isOn, root, menu]);

  return isOn ? fit : null;
}

// How much the page scales this dropdown on screen (a pipeline's header inside the zoomed canvas); 1 when it isn't.
function screenScale(root: HTMLElement): number {
  return root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
}

// Where the top bar ends (AppHeader sets it); a menu never opens up under it.
function barBottom(): number {
  return parseFloat(document.documentElement.style.getPropertyValue("--bar-bottom")) || 0;
}

function useCloseOnOutside(open: boolean, root: RefObject<HTMLDivElement | null>, close: () => void): void {
  useEffect(() => {
    if (!open) {
      return;
    }

    const onPointer = (event: MouseEvent) => closeWhenOutside(root.current, event.target, close);
    const onKey = (event: KeyboardEvent) => closeOnEscape(event, close);

    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, root, close]);
}

function closeWhenOutside(root: HTMLDivElement | null, target: EventTarget | null, close: () => void): void {
  if (root && !root.contains(target as Node)) {
    close();
  }
}

function closeOnEscape(event: KeyboardEvent, close: () => void): void {
  if (event.key === "Escape") {
    close();
  }
}

function Chevron() {
  return (
    <svg className="dropdown-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
