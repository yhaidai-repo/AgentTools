import { SettingsHead } from "@powerloom/ui";
import type { MailValues } from "@/lib/mailSettings";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { GmailMailboxesSection } from "./GmailMailboxesSection";
import { GoogleCalendarStatus } from "./GoogleCalendarStatus";
import { GoogleCalendarSwitchForm } from "./GoogleCalendarSwitchForm";
import { GoogleDriveFolders } from "./GoogleDriveFolders";
import { GoogleDriveForm } from "./GoogleDriveForm";
import { GoogleDriveSwitchForm } from "./GoogleDriveSwitchForm";
import { GoogleSignInLine } from "./GoogleSignInLine";

// The vault's one Google block (user decisions 2026-10-25, 2026-11-28, 2026-11-29, 2026-11-30), in three parts: the OAuth client, set once; the
// Google account with one sign-in for Drive and Calendar, each with its own switch; and the Gmail mailboxes, which sign in with the same client.
// An agent reads Drive only with its own Google Drive switch on (its Config page).
export function GoogleAccountPanel({ drive, calendar, mail, message }: { drive: GoogleDriveValues; calendar: GoogleCalendarValues; mail: MailValues | null; message: string | null }) {
  return (
    <section id="google-account" className="panel settings-card sectioned-card">
      <SettingsHead title="Google" description="One Google OAuth client for this vault: its client, the account that signs in for Google Drive and Google Calendar, and the Gmail mailboxes." />
      <div className="card-section">
        <SettingsHead title="Client" description="Set once; the account and the Gmail mailboxes sign in with it." />
        <GoogleDriveForm values={drive} />
      </div>
      <div className="card-section">
        <SettingsHead title="Google account" description="One sign-in for Drive and Calendar." />
        <GoogleSignInLine values={drive} message={message} />
        <GoogleDriveSwitchForm values={drive} />
        <GoogleDriveFolders values={drive} />
        <GoogleCalendarSwitchForm enabled={calendar.enabled} />
        <GoogleCalendarStatus values={calendar} />
      </div>
      <GmailMailboxesSection mail={mail} />
    </section>
  );
}
