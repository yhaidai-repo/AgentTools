// What a Local Mongo container is created with besides its names.
export interface MongoContainerSpec {
  image: string;
  network: string;
  memoryMb: number;
  /** The data volume to mount: an earlier instance's, or a new one. */
  volume: string;
  /** The loopback port on the PC that reaches Mongo; null = none published. */
  hostPort: number | null;
}
