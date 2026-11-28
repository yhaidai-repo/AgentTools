"use client";

import React from "react";
import { useLocalText } from "./useLocalText";

export function LocalText({ text }: { text: string }) {
  const shown = useLocalText(text);

  return <>{shown}</>;
}
