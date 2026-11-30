import type { InstallChoice } from "@powerloom/core";
import type { UpdateNotice } from "../models/UpdateNotice";

// What the user ticked beside Update (user decision 2026-12-01). Nothing is ticked by default: an app or option is only
// installed on a yes.
export function toggleChoice(selected: string[], name: string): string[] {
  return selected.includes(name) ? selected.filter((chosen) => chosen !== name) : [...selected, name];
}

// The names sent with Update, in the order the release lists them and only the ones it still offers: a release that changed
// since the box was ticked never receives a name it did not offer.
export function chosenNames(choices: InstallChoice[], selected: string[]): string[] {
  return choices.filter((choice) => selected.includes(choice.name)).map((choice) => choice.name);
}

// The names that go with Update (or Try again, which lists the choices again): the ticked ones the notice's release offers. A
// notice that offers nothing sends nothing.
export function installFor(notice: UpdateNotice, selected: string[]): string[] {
  return notice.kind === "available" || notice.kind === "failed" ? chosenNames(notice.newChoices, selected) : [];
}
