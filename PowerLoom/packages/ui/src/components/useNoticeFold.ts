"use client";

import { useEffect, useState } from "react";

const FOLDED_KEY = "powerloom.update.folded";
const CLOSED_KEY = "powerloom.update.closed";

export interface NoticeFold {
  isFolded: boolean;
  isClosed: boolean;
  fold: () => void;
  unfold: () => void;
  close: () => void;
}

// Minimising or closing the update popup (user, 2026-11-29: neither was possible while an update ran) holds for the notice
// it was done on (`key`: lib/updateNotice.ts noticeKey), for the tab's session so a page change keeps it: a newer release,
// a new problem or the update's next stage shows open again.
export function useNoticeFold(key: string): NoticeFold {
  const [foldedKind, setFoldedKind] = useState<string | null>(null);
  const [closedKind, setClosedKind] = useState<string | null>(null);

  useEffect(() => {
    setFoldedKind(sessionStorage.getItem(FOLDED_KEY));
    setClosedKind(sessionStorage.getItem(CLOSED_KEY));
  }, []);

  return {
    isFolded: foldedKind === key,
    isClosed: closedKind === key,
    fold: () => setFoldedKind(remembered(FOLDED_KEY, key)),
    unfold: () => setFoldedKind(remembered(FOLDED_KEY, null)),
    close: () => setClosedKind(remembered(CLOSED_KEY, key)),
  };
}

function remembered(storageKey: string, noticeKey: string | null): string | null {
  if (noticeKey === null) {
    sessionStorage.removeItem(storageKey);
  } else {
    sessionStorage.setItem(storageKey, noticeKey);
  }

  return noticeKey;
}
