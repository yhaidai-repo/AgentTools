"use client";

import { confirmDialog } from "@powerloom/ui";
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

    let isLeaving = false;

    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (isLeaving) {
        return;
      }

      event.preventDefault();
      event.returnValue = "";
    };
    const leaveThrough = async (anchor: HTMLAnchorElement) => {
      if (!(await confirmDialog({ message: MESSAGE, confirmLabel: "Leave", isDanger: true }))) {
        return;
      }

      isLeaving = true;
      anchor.click();
    };
    const onClick = (event: MouseEvent) => {
      const anchor = isLeaving ? null : leavingAnchor(event);

      if (!anchor) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      void leaveThrough(anchor);
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);

    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}

function leavingAnchor(event: MouseEvent): HTMLAnchorElement | null {
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;

  if (!(anchor instanceof HTMLAnchorElement)) {
    return null;
  }

  const link = { href: anchor.href, target: anchor.target, download: anchor.hasAttribute("download") };

  return leavesPage(link, window.location.href) ? anchor : null;
}
