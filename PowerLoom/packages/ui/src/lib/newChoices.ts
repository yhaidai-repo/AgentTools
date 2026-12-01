import type { InstallChoice } from "@powerloom/core";
import type { UpdateNotice } from "../models/UpdateNotice";

// What the user ticks beside Update (user decision 2026-12-01): an app that is installed starts ticked, a new one starts
// unticked, and the box is only a flip of that start. `toggled` holds the names the user flipped.
export function toggleChoice(toggled: string[], name: string): string[] {
  return toggled.includes(name) ? toggled.filter((flipped) => flipped !== name) : [...toggled, name];
}

// The names ticked now, in the order the release lists them and only the ones it still offers: a release that changed since
// the box was ticked never receives a name it did not offer.
export function chosenNames(choices: InstallChoice[], toggled: string[]): string[] {
  return choices.filter((choice) => Boolean(choice.installed) !== toggled.includes(choice.name)).map((choice) => choice.name);
}

export function choicesOf(notice: UpdateNotice): InstallChoice[] {
  return notice.kind === "available" || notice.kind === "failed" ? notice.newChoices : [];
}

// The names that go with Update (or Try again, which lists the choices again): the ticked ones the notice's release offers. A
// notice that offers nothing sends nothing. An installed one left unticked is not sent, and the updater removes it.
export function installFor(notice: UpdateNotice, toggled: string[]): string[] {
  return chosenNames(choicesOf(notice), toggled);
}
