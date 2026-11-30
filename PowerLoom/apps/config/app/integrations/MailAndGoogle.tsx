import type { GoogleCalendarSettings, GoogleDriveSettings } from "@powerloom/core";
import { GoogleAccountPanel } from "@/app/settings/GoogleAccountPanel";
import { MailCard } from "@/app/settings/MailCard";
import { googleCalendarValues, googleDriveValues } from "@/lib/googleAccountValues";
import { loadMail } from "@/lib/mailSettings";

interface MailAndGoogleProps {
  vault: string;
  drive: GoogleDriveSettings;
  calendar: GoogleCalendarSettings;
  message: string | null;
}

// The two cards that need PowerLoom's API (the mailboxes), one after the other as that answers, so the cards that only read
// settings are on screen before it does.
export async function MailAndGoogle({ vault, drive, calendar, message }: MailAndGoogleProps) {
  const mail = await loadMail(vault);

  return (
    <>
      <MailCard key={`mail-${vault}`} values={mail} />
      <GoogleAccountPanel key={`google-${vault}`} drive={googleDriveValues(drive)} calendar={googleCalendarValues(drive, calendar)} mail={mail} message={message} />
    </>
  );
}
