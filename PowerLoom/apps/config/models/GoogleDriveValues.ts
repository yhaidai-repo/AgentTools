// What the Google account card shows of the account and Drive: never the client's secret or the refresh token, only whether they are saved.
export interface GoogleDriveValues {
  enabled: boolean;
  clientId: string;
  hasClientSecret: boolean;
  account: string;
  folders: { id: string; name: string }[];
}
