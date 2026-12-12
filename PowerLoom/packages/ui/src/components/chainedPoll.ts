export function isDocumentVisible(): boolean {
  return document.visibilityState === "visible";
}

// Runs `tick` now and then `delayMs` after each completion, so a slow answer never piles requests up. A hidden page skips its tick.
export function startChainedPoll(tick: () => Promise<void>, delayMs: number, isVisible: () => boolean = isDocumentVisible): () => void {
  let isStopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    if (isVisible()) {
      await tick();
    }

    if (!isStopped) {
      timer = setTimeout(run, delayMs);
    }
  };

  void run();

  return () => {
    isStopped = true;
    clearTimeout(timer);
  };
}
