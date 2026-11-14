/** What the Drive save sends PowerLoom: the switch, the client ID (null when empty) and the secret (null keeps the saved one). */
export interface GoogleDriveSaveBody {
  enabled: boolean;
  clientId: string | null;
  clientSecret: string | null;
}
