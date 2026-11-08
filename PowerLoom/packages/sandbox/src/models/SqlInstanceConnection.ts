// How to sign in to a Local SQL Server container; returned only to the caller of provision and of get, never logged.
export interface SqlInstanceConnection {
  vault: string;
  name: string;
  host: string;
  port: number;
  user: string;
  password: string;
  state: string;
}
