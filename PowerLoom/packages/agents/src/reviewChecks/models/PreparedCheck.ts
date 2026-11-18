/** A check command made ready to run: the shell line, and the folder its `cd` puts it in (paths it prints are relative to it). */
export interface PreparedCheck {
  line: string;
  cdFolder: string | null;
}
