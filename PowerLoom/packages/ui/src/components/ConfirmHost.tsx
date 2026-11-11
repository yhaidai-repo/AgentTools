"use client";

import { useEffect, useRef, useState } from "react";
import { listenForDialogs } from "../lib/confirmDialog";
import type { Chosen } from "../models/Chosen";
import type { DialogRequest } from "../models/DialogRequest";
import { ConfirmWindow } from "./ConfirmWindow";

interface Waiting {
  id: number;
  request: DialogRequest;
}

// PowerLoom's own confirm window (user request 2026-10-29: not the browser's): mounted once in the layout, it shows
// the questions and notices that confirmDialog / chooseDialog / noticeDialog ask for, one after the other.
export function ConfirmHost() {
  const [queue, setQueue] = useState<Waiting[]>([]);
  const lastId = useRef(0);

  useEffect(() => {
    listenForDialogs((request) => setQueue((waiting) => [...waiting, { id: ++lastId.current, request }]));

    return () => listenForDialogs(null);
  }, []);

  const current = queue[0];

  if (!current) {
    return null;
  }

  function answer(accepted: boolean, chosen?: Chosen): void {
    current.request.resolve(accepted, chosen);
    setQueue((waiting) => waiting.slice(1));
  }

  return <ConfirmWindow key={current.id} request={current.request} onAnswer={answer} />;
}
