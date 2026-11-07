"use client";

import { useEffect } from "react";
import { leavesPage } from "@/lib/leavePage";

const MESSAGE = "Some pipelines have unsaved changes. Leave this page and lose them?";

// While `active`, closing or reloading the tab asks first (the browser's own prompt), and so does a click on a link that
// leaves the page, the app's own links included (they navigate without a reload). The back button is not covered.
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) {
      return undefined;
    }

    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;

      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }

      const link = { href: anchor.href, target: anchor.target, download: anchor.hasAttribute("download") };

      if (leavesPage(link, window.location.href) && !window.confirm(MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);

    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}
