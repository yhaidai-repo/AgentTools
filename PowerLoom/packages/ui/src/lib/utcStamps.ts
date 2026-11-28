// The stamps PowerLoom writes into its own messages: "2026-11-10 15:00 UTC", .NET's "2026-10-16 12:19:13Z" and ISO "2026-10-16T12:19:13.000Z".
const UTC_STAMP = /\b(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?: UTC\b|Z\b|\+00:00)/g;

export function replaceUtcStamps(text: string, show: (moment: Date) => string): string {
  return text.replace(UTC_STAMP, (stamp: string, day: string, time: string) => {
    const moment = new Date(`${day}T${time}Z`);

    return Number.isNaN(moment.getTime()) ? stamp : show(moment);
  });
}
