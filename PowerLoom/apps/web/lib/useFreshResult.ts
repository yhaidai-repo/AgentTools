"use client";

import { useState } from "react";
import type { ActionResult } from "@/models/ActionResult";

// A form's last answer only while it still describes the fields (run 4528: a refusal stayed red after the bad line was
// removed): any edit after the answer hides it until the next save answers again.
export function useFreshResult(result: ActionResult | null): { shown: ActionResult | null; edited: () => void } {
  const [editedAfter, setEditedAfter] = useState<ActionResult | null>(null);

  return {
    shown: result !== null && editedAfter === result ? null : result,
    edited: () => setEditedAfter(result),
  };
}
