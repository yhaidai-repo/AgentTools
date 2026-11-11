// What a Local SQL container is created with besides its names: read from the container itself when it is recreated, so
// the image (by id), memory limit and network it already had are kept.
export interface SqlContainerSpec {
  /** An image name, or the id of the build a container ran. */
  image: string;
  network: string;
  memoryMb: number;
  /** The loopback port on the PC that reaches SQL Server; null = none published. */
  hostPort: number | null;
  /** false = created and left stopped (the container was stopped before it was recreated). */
  running: boolean;
}
