import { SettingsHead } from "@powerloom/ui";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { GoogleCalendarStatus } from "./GoogleCalendarStatus";
import { GoogleCalendarSwitchForm } from "./GoogleCalendarSwitchForm";
import { GoogleDriveFolders } from "./GoogleDriveFolders";
import { GoogleDriveForm } from "./GoogleDriveForm";
import { GoogleDriveSwitchForm } from "./GoogleDriveSwitchForm";
import { GoogleSignInLine } from "./GoogleSignInLine";

// The vault's Google account (user decisions 2026-10-25, 2026-11-28): the OAuth client and one sign-in, then Drive and
// Calendar, each with its own switch. An agent reads Drive only with its own Google Drive switch on (its Config page).
export function GoogleAccountPanel({ drive, calendar, message }: { drive: GoogleDriveValues; calendar: GoogleCalendarValues; message: string | null }) {
  return (
    <section className="panel settings-card sectioned-card">
      <SettingsHead title="Google account" description="One Google sign-in for this vault, used by Google Drive and Google Calendar." />
      <GoogleDriveForm values={drive} />
      <GoogleSignInLine values={drive} message={message} />
      <div className="card-section">
        <GoogleDriveSwitchForm values={drive} />
        <GoogleDriveFolders values={drive} />
      </div>
      <div className="card-section">
        <GoogleCalendarSwitchForm enabled={calendar.enabled} />
        <GoogleCalendarStatus values={calendar} />
      </div>
    </section>
  );
}
