import type { TimeZoneChoice } from "../models/TimeZoneChoice";

// The runtime lists the IANA zones it knows; UTC isn't always among them, but it is the work hours' default.
const ALWAYS_LISTED = ["UTC"];

// Runtimes and browsers name some zones by CLDR's old spelling; the tz database renamed them, and PowerLoom saves the
// current name (the server's time zone database knows both).
const CURRENT_NAMES: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

// Every zone by its current name, each with its UTC offset at `now`; a saved zone the runtime doesn't list stays
// choosable, or the select would show, and save, another one.
export function timeZoneChoices(now: Date, saved: string): TimeZoneChoice[] {
  const runtimeZones = [...ALWAYS_LISTED, ...Intl.supportedValuesOf("timeZone")];
  const choices = runtimeZones.map((zone) => ({ value: currentZoneName(zone), label: `${currentZoneName(zone)} (${offsetOf(zone, now)})` }));
  const savedZone = currentZoneName(saved);
  const listed = choices.some((choice) => choice.value === savedZone) ? choices : [...choices, { value: savedZone, label: `${savedZone} (${offsetOf(saved, now)})` }];

  return [...new Map(listed.map((choice) => [choice.value, choice])).values()].sort((a, b) => a.value.localeCompare(b.value));
}

export function currentZoneName(zone: string): string {
  return CURRENT_NAMES[zone] ?? zone;
}

// "UTC+02:00" from the runtime's "GMT+02:00"; plain "GMT" is UTC+00:00. A zone the runtime can't read shows no offset.
export function offsetOf(zone: string, now: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(now);
    const name = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT";

    return name === "GMT" ? "UTC+00:00" : name.replace("GMT", "UTC");
  } catch {
    return "offset unknown";
  }
}
