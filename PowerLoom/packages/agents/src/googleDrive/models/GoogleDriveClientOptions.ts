// The vault's Google OAuth client and its signed-in account's refresh token (Configuration → Data → Google Drive).
export interface GoogleDriveClientOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}
