"use client";

import { useEffect } from "react";
import type { ActionResult } from "../models/ActionResult";

// Tells the host once for each save that went through; a refused save and a form not yet saved tell nothing.
export function useOnSaved(result: ActionResult | null, onSaved: ((message: string) => void) | undefined): void {
  useEffect(() => {
    if (result?.ok) {
      onSaved?.(result.message);
    }
  }, [result]);
}
