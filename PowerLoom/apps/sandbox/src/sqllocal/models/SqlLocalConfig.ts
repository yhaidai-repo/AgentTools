// The Local SQL module's settings, from the service's environment.
export interface SqlLocalConfig {
  /** The key of every instance's SA password: the password is derived from it and never stored. */
  token: string;
  image: string;
  /** The Docker network the containers join; null = the network the service itself is on. */
  network: string | null;
  memoryMb: number;
}
