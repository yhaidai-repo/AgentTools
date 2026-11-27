"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { actionsInFlight, installActivityTracking, subscribeToActions } from "../lib/activityTracker";

const NAVIGATION_TIMEOUT_MS = 15000;
// The delay before the bar fades in (--motion-fast in activity.css): shorter work was never seen, so it gets no finish.
const APPEAR_MS = 200;
// Long enough for the bar to run to the end and fade out (see the "finishing" rules in activity.css).
const FINISH_MS = 600;

// A thin line at the top of the window while the server works: after a click on a link until the new page is there, and
// while a server action runs. The button that started an action shows its own spinner (see [data-busy] in activity.css).
export function ActivityBar() {
  return (
    <Suspense fallback={null}>
      <ActivityLine />
    </Suspense>
  );
}

function ActivityLine() {
  const isNavigating = useNavigationStarted();
  const isActing = useSyncExternalStore(subscribeToActions, () => actionsInFlight() > 0, () => false);

  const state = useBarState(isNavigating || isActing);

  useEffect(installActivityTracking, []);

  if (state === "idle") {
    return null;
  }

  return (
    <div className="activity-bar" data-state={state} role="progressbar" aria-label="Loading">
      <span className="activity-fill" />
    </div>
  );
}

// "working" while the server works, then "finishing" while the bar runs to the end. The state is derived while
// rendering, so the bar stays mounted between the two and its width continues from where it was.
function useBarState(isWorking: boolean): "idle" | "working" | "finishing" {
  const [wasSeen, setWasSeen] = useState(false);

  useEffect(() => {
    if (!isWorking) {
      return runAfter(FINISH_MS, () => setWasSeen(false));
    }

    setWasSeen(false);

    return runAfter(APPEAR_MS, () => setWasSeen(true));
  }, [isWorking]);

  if (isWorking) {
    return "working";
  }

  return wasSeen ? "finishing" : "idle";
}

// True from the click on an internal link until the address (path or query) has changed, or the wait ran out.
function useNavigationStarted(): boolean {
  const [isNavigating, setIsNavigating] = useState(false);
  const pathname = usePathname();
  const query = useSearchParams().toString();

  useEffect(() => setIsNavigating(false), [pathname, query]);
  useEffect(() => listenForLinkClicks(() => setIsNavigating(true)), []);
  useEffect(() => stopAfterTimeout(isNavigating, () => setIsNavigating(false)), [isNavigating]);

  return isNavigating;
}

function listenForLinkClicks(onNavigate: () => void): () => void {
  const onClick = (event: MouseEvent) => {
    if (opensAnotherPage(event)) {
      onNavigate();
    }
  };

  // Captured: the router's Link cancels the browser's own navigation before a listener on the way back up would see the click.
  document.addEventListener("click", onClick, true);

  return () => document.removeEventListener("click", onClick, true);
}

function stopAfterTimeout(isNavigating: boolean, stop: () => void): (() => void) | undefined {
  if (!isNavigating) {
    return undefined;
  }

  return runAfter(NAVIGATION_TIMEOUT_MS, stop);
}

// Returns the effect clean-up that cancels the action while it still waits.
function runAfter(milliseconds: number, action: () => void): () => void {
  const timer = setTimeout(action, milliseconds);

  return () => clearTimeout(timer);
}

function opensAnotherPage(event: MouseEvent): boolean {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;

  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }

  return isOtherPageOfThisSite(link as HTMLAnchorElement);
}

function isOtherPageOfThisSite(link: HTMLAnchorElement): boolean {
  const isSameTab = !link.target || link.target === "_self";
  const target = new URL(link.href, window.location.href);

  return isSameTab && !link.hasAttribute("download") && target.origin === window.location.origin && target.pathname + target.search !== window.location.pathname + window.location.search;
}
