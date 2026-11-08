import { useEffect, type RefObject } from "react";

/** While `open`, a press outside `root` or Escape calls `close`. */
export function useDismiss(open: boolean, root: RefObject<HTMLElement | null>, close: () => void): void {
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const onPress = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) {
        close();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };

    document.addEventListener("mousedown", onPress);
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("mousedown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, root, close]);
}
