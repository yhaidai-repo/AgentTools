"use client";

import React from "react";
import { useLocalText } from "./useLocalText";

// A stored error read in the viewer's time zone. Its tooltip keeps it whole and as stored, UTC stamps included;
// `stored` is that whole text where `text` is only its beginning.
export function LocalNote({ text, stored = text, className }: { text: string; stored?: string; className?: string }) {
  const shown = useLocalText(text);

  return <span className={className} title={stored}>{shown}</span>;
}
