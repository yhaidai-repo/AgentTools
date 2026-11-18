// The Local Mongo module's settings, from the service's environment.
export interface MongoLocalConfig {
  /** The key of every instance's password and replica-set key file: both are derived from it and never stored. */
  token: string;
  image: string;
  /** The Docker network the containers join; null = the network the service itself is on. */
  network: string | null;
  memoryMb: number;
  /** The stack's POWERLOOM_OWNER_PREFIX: leads every container, volume and label key, so stacks sharing a Docker daemon never see each other's instances. Empty on the live stack. */
  ownerPrefix: string;
  /** The loopback ports a new container may publish, first to last: the PC reaches Mongo at localhost:<port>. */
  hostPortFirst: number;
  hostPortLast: number;
}
