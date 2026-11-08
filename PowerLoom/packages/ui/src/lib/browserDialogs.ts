import type { ConfirmOptions } from "../models/ConfirmOptions";

// The browser's own boxes, for an app without a confirm window of its own.
export async function confirmInBrowser(options: ConfirmOptions): Promise<boolean> {
  return window.confirm(options.title ? `${options.title} ${options.message}` : options.message);
}

export async function noticeInBrowser(message: string): Promise<void> {
  window.alert(message);
}
