"use client";

import { openVaultsDialog } from "@powerloom/ui";

export function OpenVaultsButton() {
  return <button type="button" onClick={openVaultsDialog}>Add vault</button>;
}
