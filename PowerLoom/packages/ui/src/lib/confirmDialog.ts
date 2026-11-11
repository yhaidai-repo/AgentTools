import type { ChoiceGroup } from "../models/ChoiceGroup";
import type { Chosen } from "../models/Chosen";
import type { ConfirmOptions } from "../models/ConfirmOptions";
import type { DialogRequest } from "../models/DialogRequest";
import { confirmInBrowser, noticeInBrowser } from "./browserDialogs";
import { initialChosen, isComplete } from "./choices";

type Listener = (request: DialogRequest) => void;

let listener: Listener | null = null;

// The mounted ConfirmHost registers itself here; without one (a page rendered without it) the browser's own boxes answer.
export function listenForDialogs(next: Listener | null): void {
  listener = next;
}

// PowerLoom's own confirm window instead of the browser's: resolves true when the person confirms.
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return ask({ options, isNotice: false });
}

// The confirm window with questions (which steps, continue or start over): what was chosen when the person confirmed, null
// when they cancelled. Without a host the browser's confirm is asked and the groups' initial choices stand, so a window whose
// choices must be made first (not complete at the start) can't go ahead there and answers null.
export async function chooseDialog(options: ConfirmOptions & { groups: ChoiceGroup[] }): Promise<Chosen | null> {
  if (listener === null && !isComplete(options.groups, initialChosen(options.groups))) {
    return null;
  }

  const answer = await askForChoices({ options, isNotice: false });

  return answer.accepted ? answer.chosen ?? initialChosen(options.groups) : null;
}

// A refusal or result to read, closed with OK.
export async function noticeDialog(message: string): Promise<void> {
  await ask({ options: { message, confirmLabel: "OK" }, isNotice: true });
}

function ask(request: Omit<DialogRequest, "resolve">): Promise<boolean> {
  const host = listener;

  if (!host) {
    return fallback(request);
  }

  return new Promise((resolve) => host({ ...request, resolve: (accepted) => resolve(accepted) }));
}

function askForChoices(request: Omit<DialogRequest, "resolve">): Promise<{ accepted: boolean; chosen?: Chosen }> {
  const host = listener;

  if (!host) {
    return fallback(request).then((accepted) => ({ accepted }));
  }

  return new Promise((resolve) => host({ ...request, resolve: (accepted, chosen) => resolve({ accepted, chosen }) }));
}

async function fallback({ options, isNotice }: Omit<DialogRequest, "resolve">): Promise<boolean> {
  if (isNotice) {
    await noticeInBrowser(options.message);

    return true;
  }

  return confirmInBrowser(options);
}
