const OWNER = /^[A-Za-z0-9_-]+$/;
// browser_open allows dots in a case name; without separators it stays one folder under the owner.
const CASE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PNG = /^[A-Za-z0-9][A-Za-z0-9_-]*[.]png$/;

export function isOwnerName(text: string): boolean {
  return OWNER.test(text);
}

export function isCaseName(text: string): boolean {
  return CASE.test(text) && text.length <= 100;
}

export function isPngName(text: string): boolean {
  return PNG.test(text);
}
